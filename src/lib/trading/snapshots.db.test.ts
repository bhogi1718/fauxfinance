import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

const { db } = await import("@/lib/db");
const { portfolioSnapshots, user } = await import("@/lib/db/schema");
const { getPerformance } = await import("./snapshots");

const DAY = 24 * 60 * 60 * 1000;
const userId = `test-${crypto.randomUUID()}`;

afterAll(async () => {
  await db.delete(user).where(eq(user.id, userId));
});

describe("getPerformance", () => {
  it("starts a window from the last value before it, not the newest one", async () => {
    await db.insert(user).values({ id: userId, name: "Perf", email: `${userId}@test.local`, createdAt: new Date(Date.now() - 60 * DAY) });
    const snap = (daysAgo: number, value: number) => ({
      userId,
      totalValueCents: value,
      cashCents: value,
      createdAt: new Date(Date.now() - daysAgo * DAY),
    });
    await db.insert(portfolioSnapshots).values([snap(20, 9_000_000), snap(2, 12_000_000)]);

    const points = await getPerformance(userId, "1W", { totalValueCents: 12_500_000, cashCents: 12_500_000 });
    expect(points.map((p) => p.totalValueCents)).toEqual([9_000_000, 12_000_000, 12_500_000]);
  });
});
