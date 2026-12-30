import { afterEach, describe, expect, it, vi } from "vitest";
import { MarketDataError } from "../types";
import { createFinnhubProvider } from "./finnhub";

function respond(body: unknown, status = 200) {
  const fetchMock = vi.fn<(url: URL) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("finnhub provider", () => {
  const provider = createFinnhubProvider("test-key");

  it("maps a quote response and sends the symbol and token", async () => {
    const fetchMock = respond({ c: 201.5, h: 203, l: 199, pc: 200, t: 1_700_000_000 });
    await expect(provider.fetchQuote("AAPL")).resolves.toEqual({
      price: 201.5,
      previousClose: 200,
      dayHigh: 203,
      dayLow: 199,
      lastTradeAt: 1_700_000_000_000,
    });
    const url = fetchMock.mock.calls[0][0];
    expect(url.searchParams.get("symbol")).toBe("AAPL");
    expect(url.searchParams.get("token")).toBe("test-key");
  });

  it.each([
    ["rate limited", {}, 429],
    ["server error", {}, 500],
    ["all-zero unknown symbol", { c: 0, h: 0, l: 0, pc: 0, t: 0 }, 200],
  ])("throws MarketDataError when %s", async (_label, body, status) => {
    respond(body, status);
    await expect(provider.fetchQuote("AAPL")).rejects.toBeInstanceOf(MarketDataError);
  });
});
