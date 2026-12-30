import { handleError, ok, unauthorized } from "@/lib/api/response";
import { getSessionUser } from "@/lib/auth/session";
import { getLeaderboard } from "@/lib/trading/portfolio";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getSessionUser())) return unauthorized();

  try {
    return ok(await getLeaderboard());
  } catch (error) {
    return handleError(error, "leaderboard");
  }
}
