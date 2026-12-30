import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test.describe("account", () => {
  test("rename, change password, sign in again, then delete", async ({ page }) => {
    const user = await signUp(page);
    await page.goto("/settings");

    await page.getByLabel("Display name").fill("Renamed Trader");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Profile updated")).toBeVisible();

    const newPassword = "another-password-456";
    await page.getByLabel("Current password").fill(user.password);
    await page.getByLabel("New password", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirm new password").fill(newPassword);
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password changed")).toBeVisible();

    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard");

    await page.goto("/settings");
    await page.getByRole("button", { name: "Delete account" }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByLabel("Password").fill("wrong-password");
    await dialog.getByRole("button", { name: "Delete my account" }).click();
    await expect(page.getByText("Incorrect password.")).toBeVisible();

    await dialog.getByLabel("Password").fill(newPassword);
    await dialog.getByRole("button", { name: "Delete my account" }).click();
    await page.waitForURL((url) => url.pathname === "/");

    await page.goto("/portfolio");
    await page.waitForURL("**/login?next=%2Fportfolio");
  });

  test("the server rejects invalid names and cross-site orders", async ({ page }) => {
    await signUp(page);
    const rename = await page.request.post("/api/auth/update-user", {
      data: { name: "x".repeat(200) },
      headers: { origin: new URL(page.url()).origin },
    });
    expect(rename.status()).toBe(400);

    const order = await page.request.post("/api/orders", {
      data: { symbol: "AAPL", side: "BUY", quantity: 1 },
      headers: { origin: "https://evil.example" },
    });
    expect(order.status()).toBe(403);
  });
});

test.describe("pages", () => {
  test("load without script errors or CSP violations", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(`${page.url()} ${e.message}`));
    page.on("console", (m) => {
      if (/content security policy|hydrat/i.test(m.text())) problems.push(`${page.url()} ${m.text().slice(0, 1800)}`);
    });
    await signUp(page);
    for (const path of ["/dashboard", "/stocks/aapl", "/explore", "/portfolio", "/history", "/leaderboard", "/faq"]) {
      await page.goto(path);
      await expect(page.getByRole("heading").first()).toBeVisible();
    }
    await page.goto("/stocks/aapl");
    await expect(page.locator("iframe").first()).toBeAttached();
    expect(problems).toEqual([]);
  });

  test("fit a phone screen without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/");
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow(), "/").toBeLessThanOrEqual(0);
    await signUp(page);
    for (const path of ["/dashboard", "/stocks/aapl", "/explore", "/portfolio", "/watchlist", "/history", "/leaderboard", "/settings"]) {
      await page.goto(path);
      await expect(page.getByRole("heading").first()).toBeVisible();
      expect(await overflow(), path).toBeLessThanOrEqual(0);
    }
  });
});
