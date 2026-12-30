"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useSyncExternalStore } from "react";
import type { Quote } from "@/lib/market/quotes";
import type { PlaceOrderResult } from "@/lib/trading/engine";
import type { LeaderboardEntry, PortfolioView } from "@/lib/trading/portfolio";
import type { OrderSide, STOCKS, StockSymbol } from "@/lib/trading/constants";
import type { Transaction } from "@/lib/db/schema";

export const QUOTE_POLL_MS = 15_000;

export type StockListing = { symbol: StockSymbol; quote: Quote | null } & (typeof STOCKS)[StockSymbol];

export const keys = {
  stocks: ["stocks"] as const,
  quotes: (symbols: StockSymbol[]) => ["quotes", [...symbols].sort().join(",")] as const,
  portfolio: ["portfolio"] as const,
  watchlist: ["watchlist"] as const,
  history: ["history"] as const,
  leaderboard: ["leaderboard"] as const,
};

const subscribeNever = () => () => {};

// The header may fill the query cache before a streamed page hydrates, so render what the
// server rendered during hydration and switch to live cache data straight after.
function useServerFirst<R extends { data: unknown }>(result: R, serverData: R["data"]): R {
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false);
  return hydrated ? result : { ...result, data: serverData, isPending: serverData === undefined, isError: false };
}

export function useStocks(initialData?: StockListing[]) {
  const result = useQuery({
    queryKey: keys.stocks,
    queryFn: () => api<StockListing[]>("/api/stocks"),
    refetchInterval: QUOTE_POLL_MS,
    initialData,
  });
  return useServerFirst(result, initialData);
}

export function useQuotes(symbols: StockSymbol[], opts?: { pollMs?: number; initialData?: Record<StockSymbol, Quote | null> }) {
  const result = useQuery({
    queryKey: keys.quotes(symbols),
    queryFn: () => api<Record<StockSymbol, Quote | null>>(`/api/quotes?symbols=${symbols.join(",")}`),
    refetchInterval: opts?.pollMs ?? QUOTE_POLL_MS,
    enabled: symbols.length > 0,
    initialData: opts?.initialData,
  });
  return useServerFirst(result, opts?.initialData);
}

export function usePortfolio(initialData?: PortfolioView) {
  const result = useQuery({
    queryKey: keys.portfolio,
    queryFn: () => api<PortfolioView>("/api/portfolio"),
    refetchInterval: QUOTE_POLL_MS,
    initialData,
  });
  return useServerFirst(result, initialData);
}

export interface WatchlistEntry {
  symbol: StockSymbol;
  addedAt: string;
  quote: Quote | null;
}

export function useWatchlist(initialData?: WatchlistEntry[]) {
  const result = useQuery({
    queryKey: keys.watchlist,
    queryFn: () => api<WatchlistEntry[]>("/api/watchlist"),
    refetchInterval: QUOTE_POLL_MS,
    initialData,
  });
  return useServerFirst(result, initialData);
}

export type HistoryPage = { items: Transaction[]; nextCursor: string | null };

export function useHistory(initialPage?: HistoryPage) {
  const serverData = initialPage ? { pages: [initialPage], pageParams: [null] } : undefined;
  const result = useInfiniteQuery({
    queryKey: keys.history,
    queryFn: ({ pageParam }) =>
      api<HistoryPage>(`/api/orders?limit=50${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    initialData: serverData,
  });
  return useServerFirst(result, serverData);
}

export function useLeaderboard(initialData?: LeaderboardEntry[]) {
  const result = useQuery({
    queryKey: keys.leaderboard,
    queryFn: () => api<LeaderboardEntry[]>("/api/leaderboard"),
    refetchInterval: 30_000,
    initialData,
  });
  return useServerFirst(result, initialData);
}

export function usePlaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { symbol: StockSymbol; side: OrderSide; quantity: number }) =>
      api<PlaceOrderResult>("/api/orders", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.portfolio });
      void qc.invalidateQueries({ queryKey: keys.history });
      void qc.invalidateQueries({ queryKey: keys.leaderboard });
    },
  });
}

export function useToggleWatchlist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ symbol, watched }: { symbol: StockSymbol; watched: boolean }) =>
      watched
        ? api<{ symbol: StockSymbol }>(`/api/watchlist/${symbol}`, { method: "DELETE" })
        : api<{ symbol: StockSymbol }>("/api/watchlist", { method: "POST", body: JSON.stringify({ symbol }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.watchlist }),
  });
}
