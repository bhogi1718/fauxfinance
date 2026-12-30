import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { holdings, transactions, user, wallets, watchlistItems } from "@/lib/db/schema";
import { getQuotes, type Quote } from "@/lib/market/quotes";
import { STARTING_CASH_CENTS, SUPPORTED_SYMBOLS, type StockSymbol, isSupportedSymbol } from "./constants";
import { ensureWallet } from "./engine";
import { maybeRecordSnapshot } from "./snapshots";
import {
  computeHoldingsValueCents,
  computeReturnPercent,
  computeTotalPortfolioValueCents,
  computeUnrealizedPnlCents,
} from "./math";

export interface HoldingView {
  symbol: StockSymbol;
  name: string;
  quantity: number;
  avgCostCents: number;
  investedCents: number;
  currentPriceCents: number | null;
  marketValueCents: number | null;
  unrealizedPnlCents: number | null;
  unrealizedPnlPercent: number | null;
  dayChangePercent: number | null;
}

export interface PortfolioView {
  cashCents: number;
  investedCents: number;
  holdingsValueCents: number;
  totalValueCents: number;
  unrealizedPnlCents: number;
  realizedPnlCents: number;
  totalReturnCents: number;
  totalReturnPercent: number;
  startingCashCents: number;
  holdings: HoldingView[];
  quotesStale: boolean;
}

export async function getPortfolio(userId: string): Promise<PortfolioView> {
  await ensureWallet(userId);

  const [[wallet], rows, [pnl]] = await Promise.all([
    db.select().from(wallets).where(eq(wallets.userId, userId)),
    db.select().from(holdings).where(eq(holdings.userId, userId)).orderBy(holdings.symbol),
    db
      .select({ realized: sql<string>`coalesce(sum(${transactions.realizedPnlCents}), 0)` })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.side, "SELL"))),
  ]);

  const symbols = rows.map((r) => r.symbol).filter(isSupportedSymbol);
  const quotes = symbols.length ? await getQuotes(symbols) : ({} as Record<StockSymbol, Quote | null>);

  let quotesStale = false;
  const views: HoldingView[] = rows.map((row) => {
    const symbol = row.symbol as StockSymbol;
    const quote = quotes[symbol] ?? null;
    if (!quote) quotesStale = true;
    const investedCents = row.quantity * row.avgCostCents;
    const unrealized = quote ? computeUnrealizedPnlCents(row.quantity, quote.priceCents, row.avgCostCents) : null;
    return {
      symbol,
      name: quote?.name ?? symbol,
      quantity: row.quantity,
      avgCostCents: row.avgCostCents,
      investedCents,
      currentPriceCents: quote?.priceCents ?? null,
      marketValueCents: quote ? row.quantity * quote.priceCents : null,
      unrealizedPnlCents: unrealized,
      unrealizedPnlPercent: unrealized !== null && investedCents > 0 ? (unrealized / investedCents) * 100 : null,
      dayChangePercent: quote?.changePercent ?? null,
    };
  });

  // Holdings without a live quote are valued at cost so totals degrade to "no change"
  // rather than silently dropping to zero; `quotesStale` tells the UI to say so.
  const valued = views.map((v) => ({
    quantity: v.quantity,
    currentPriceCents: v.currentPriceCents ?? v.avgCostCents,
  }));

  const holdingsValueCents = computeHoldingsValueCents(valued);
  const totalValueCents = computeTotalPortfolioValueCents(wallet.balanceCents, valued);
  const investedCents = views.reduce((s, v) => s + v.investedCents, 0);
  const realizedPnlCents = Number(pnl?.realized ?? 0);

  if (!quotesStale) {
    await maybeRecordSnapshot(userId, totalValueCents, wallet.balanceCents);
  }

  return {
    cashCents: wallet.balanceCents,
    investedCents,
    holdingsValueCents,
    totalValueCents,
    unrealizedPnlCents: holdingsValueCents - investedCents,
    realizedPnlCents,
    totalReturnCents: totalValueCents - STARTING_CASH_CENTS,
    totalReturnPercent: computeReturnPercent(totalValueCents, STARTING_CASH_CENTS),
    startingCashCents: STARTING_CASH_CENTS,
    holdings: views,
    quotesStale,
  };
}

export async function getTransactionHistory(userId: string, limit = 50, cursor?: string) {
  // JS dates carry milliseconds, Postgres microseconds: compare at millisecond precision.
  const createdMs = sql`date_trunc('milliseconds', ${transactions.createdAt})`;
  let where = eq(transactions.userId, userId);
  if (cursor) {
    const [at, id] = cursor.split("_");
    where = and(where, sql`(${createdMs}, ${transactions.id}) < (${at}::timestamp, ${id}::uuid)`)!;
  }

  const rows = await db
    .select()
    .from(transactions)
    .where(where)
    .orderBy(sql`${createdMs} desc`, desc(transactions.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return { items, nextCursor: hasMore ? `${last.createdAt.toISOString()}_${last.id}` : null };
}

export async function getWatchlist(userId: string) {
  const rows = await db
    .select()
    .from(watchlistItems)
    .where(eq(watchlistItems.userId, userId))
    .orderBy(desc(watchlistItems.createdAt));

  const symbols = rows.map((r) => r.symbol).filter(isSupportedSymbol);
  const quotes = symbols.length ? await getQuotes(symbols) : ({} as Record<StockSymbol, Quote | null>);

  return rows.map((row) => ({
    symbol: row.symbol as StockSymbol,
    addedAt: row.createdAt,
    quote: quotes[row.symbol as StockSymbol] ?? null,
  }));
}

export async function getWatchlistSymbols(userId: string): Promise<StockSymbol[]> {
  const rows = await db
    .select({ symbol: watchlistItems.symbol })
    .from(watchlistItems)
    .where(eq(watchlistItems.userId, userId));
  return rows.map((r) => r.symbol).filter(isSupportedSymbol);
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  totalValueCents: number;
  totalReturnPercent: number;
  holdingsCount: number;
}

// Ranked in the database so the cost doesn't grow with a full table load per request.
export async function getLeaderboard(limit = 25): Promise<LeaderboardEntry[]> {
  const quotes = await getQuotes(SUPPORTED_SYMBOLS);
  const prices = sql.join(
    SUPPORTED_SYMBOLS.map((s) => sql`(${s}::text, ${quotes[s]?.priceCents ?? null}::bigint)`),
    sql`, `,
  );
  // A holding with no live quote is valued at cost, matching getPortfolio.
  const totalValue = sql<string>`${wallets.balanceCents} + coalesce(sum(${holdings.quantity} * coalesce(p.price, ${holdings.avgCostCents})), 0)`;

  const rows = await db
    .select({
      userId: user.id,
      name: user.name,
      totalValueCents: totalValue,
      holdingsCount: sql<string>`count(${holdings.id})`,
    })
    .from(user)
    .innerJoin(wallets, eq(wallets.userId, user.id))
    .leftJoin(holdings, eq(holdings.userId, user.id))
    .leftJoin(sql`(values ${prices}) as p(symbol, price)`, sql`p.symbol = ${holdings.symbol}`)
    .groupBy(user.id, user.name, wallets.balanceCents)
    .orderBy(sql`${totalValue} desc`, user.createdAt)
    .limit(limit);

  return rows.map((row, i) => ({
    rank: i + 1,
    userId: row.userId,
    name: row.name,
    totalValueCents: Number(row.totalValueCents),
    totalReturnPercent: computeReturnPercent(Number(row.totalValueCents), STARTING_CASH_CENTS),
    holdingsCount: Number(row.holdingsCount),
  }));
}
