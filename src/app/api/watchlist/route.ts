import { fail, handleError, ok, unauthorized, validationFailed } from "@/lib/api/response";
import { checkRateLimit, clientKey, crossOrigin, isSameOrigin, rateLimited } from "@/lib/api/rate-limit";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { watchlistItems } from "@/lib/db/schema";
import { getWatchlist } from "@/lib/trading/portfolio";
import { addToWatchlistSchema } from "@/lib/validation/watchlist";

export const dynamic = "force-dynamic";

const WATCHLIST_LIMIT = { limit: 60, windowMs: 60_000 };

export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  try {
    return ok(await getWatchlist(user.id));
  } catch (error) {
    return handleError(error, "watchlist:get");
  }
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return crossOrigin();

  const user = await getSessionUser();
  if (!user) return unauthorized();

  const rl = checkRateLimit(clientKey(req, "watchlist", user.id), WATCHLIST_LIMIT);
  if (!rl.allowed) return rateLimited(rl.resetAt);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("INVALID_JSON", "Request body must be JSON.", 400);
  }

  const parsed = addToWatchlistSchema.safeParse(body);
  if (!parsed.success) return validationFailed(parsed.error);

  try {
    await db
      .insert(watchlistItems)
      .values({ userId: user.id, symbol: parsed.data.symbol })
      .onConflictDoNothing();
    return ok({ symbol: parsed.data.symbol }, { status: 201 });
  } catch (error) {
    return handleError(error, "watchlist:post");
  }
}
