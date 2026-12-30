import { describe, expect, it } from "vitest";
import { safeRedirect } from "./redirect";

describe("safeRedirect", () => {
  it("keeps same-site paths", () => {
    expect(safeRedirect("/portfolio")).toBe("/portfolio");
    expect(safeRedirect("/stocks/aapl?x=1")).toBe("/stocks/aapl?x=1");
  });
  it.each([null, "", "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "javascript:alert(1)"])(
    "rejects %j",
    (value) => expect(safeRedirect(value)).toBe("/dashboard"),
  );
});
