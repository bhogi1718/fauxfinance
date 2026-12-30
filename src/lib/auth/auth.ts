import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { env } from "@/lib/env";
import { STARTING_CASH_CENTS } from "@/lib/trading/constants";
import { nameSchema } from "@/lib/validation/auth";

function parseName(value: unknown) {
  const parsed = nameSchema.safeParse(value);
  if (!parsed.success) throw new APIError("BAD_REQUEST", { message: parsed.error.issues[0].message });
  return parsed.data;
}

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 8,
  },
  rateLimit: {
    enabled: env.AUTH_RATE_LIMIT,
    window: 60,
    max: 30,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
  user: {
    deleteUser: { enabled: true },
  },
  databaseHooks: {
    user: {
      update: {
        before: async (data) => {
          if (data.name === undefined) return;
          return { data: { ...data, name: parseName(data.name) } };
        },
      },
      create: {
        before: async (data) => ({ data: { ...data, name: parseName(data.name) } }),
        after: async (newUser) => {
          await db
            .insert(schema.wallets)
            .values({ userId: newUser.id, balanceCents: STARTING_CASH_CENTS })
            .onConflictDoNothing();
        },
      },
    },
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
