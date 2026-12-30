import { describe, expect, it } from "vitest";
import { checkRateLimit, isSameOrigin } from "./rate-limit";

const req = (headers: Record<string, string>) => new Request("http://0.0.0.0:3000/api/orders", { headers });

describe("isSameOrigin", () => {
  it("compares against the Host header, not the internal bind address", () => {
    expect(isSameOrigin(req({ origin: "http://app.test:3200", host: "app.test:3200" }))).toBe(true);
  });
  it("honours x-forwarded-host from a reverse proxy", () => {
    expect(isSameOrigin(req({ origin: "https://app.test", host: "web:3000", "x-forwarded-host": "app.test" }))).toBe(true);
  });
  it("rejects other sites and malformed origins", () => {
    expect(isSameOrigin(req({ origin: "https://evil.test", host: "app.test" }))).toBe(false);
    expect(isSameOrigin(req({ origin: "null", host: "app.test" }))).toBe(false);
  });
});

describe("checkRateLimit", () => {
  it("blocks once the window is full", () => {
    const opts = { limit: 2, windowMs: 60_000 };
    const results = [1, 2, 3].map(() => checkRateLimit("test:window", opts).allowed);
    expect(results).toEqual([true, true, false]);
  });
});
