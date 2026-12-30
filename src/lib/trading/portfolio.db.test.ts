import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

const { db } = await import("@/lib/db");
const { holdings, transactions, user, wallets } = await import("@/lib/db/schema");
const { getLeaderboard, getTransactionHistory } = await import("./portfolio");

const ids: string[] = [];
async function createUser(cash: number) {
  const id = `test-${crypto.randomUUID()}`;
  ids.push(id);
  await db.insert(user).values({ id, name: "Ranked", email: `${id}@test.local` });
  await db.insert(wallets).values({ userId: id, balanceCents: cash });
  return id;
}

afterAll(async () => {
  await db.delete(user).where(inArray(user.id, ids));
});

describe("getTransactionHistory", () => {
  it("pages through trades that share a timestamp without skipping any", async () => {
    const userId = await createUser(1);
    const createdAt = new Date();
    const trade = { userId, symbol: "AAPL", side: "BUY" as const, quantity: 1, priceCents: 1, totalCents: 1, cashBalanceAfterCents: 0, createdAt };
    await db.insert(transactions).values(Array.from({ length: 5 }, () => trade));

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await getTransactionHistory(userId, 2, cursor);
      seen.push(...page.items.map((t) => t.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);

    expect(new Set(seen).size).toBe(5);
    expect(seen).toHaveLength(5);
  });
});

describe("getLeaderboard", () => {
  it("ranks by cash plus holdings at market", async () => {
    // Values far above anything else in the test database keep these two on top.
    const richer = await createUser(9_000_000_000_000);
    const holder = await createUser(8_999_999_999_999);
    await db.insert(holdings).values({ userId: holder, symbol: "AAPL", quantity: 10, avgCostCents: 1 });

    const board = await getLeaderboard(2);
    expect(board.map((e) => e.userId)).toEqual([holder, richer]);
    expect(board[0]).toMatchObject({ rank: 1, holdingsCount: 1 });
    expect(board[0].totalValueCents).toBeGreaterThan(9_000_000_000_000);
    await db.delete(holdings).where(eq(holdings.userId, holder));
  });
});
