import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { addPart, freshBuilder } from "./helpers";

// Phone-only behaviour: runs in the "mobile" project (Pixel 7, touch).
test.skip(({ isMobile }) => !isMobile, "phone layout only");

const PAGES = [
  "/",
  "/components/cpus",
  "/products/amd-ryzen-5-5600g",
  "/compare?p=amd-ryzen-7-9800x3d&p=amd-ryzen-7-7800x3d",
  "/builder",
  "/shops",
  "/methodology",
];

async function seriousViolations(page: Page): Promise<string[]> {
  // Measure settled colours: buttons fade between styles when a requirement changes.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(50);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`,
    );
}

test.describe("phone layout", () => {
  test("pages fit the screen and form fields do not trigger zoom @mobile", async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const report = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        smallFields: [...document.querySelectorAll("input, select, textarea")]
          .filter((element) => {
            const input = element as HTMLInputElement;
            if (["checkbox", "radio", "range", "hidden"].includes(input.type)) return false;
            return (
              element.getClientRects().length > 0 &&
              parseFloat(getComputedStyle(element).fontSize) < 16
            );
          })
          .map((element) => element.id || (element as HTMLInputElement).name),
      }));
      expect(report.overflow, path).toBeLessThanOrEqual(0);
      expect(report.smallFields, path).toEqual([]);
    }
  });

  test("navigates with the bottom tab bar @mobile", async ({ page }) => {
    await page.goto("/");
    const tabs = page.getByRole("navigation", { name: "Main" });
    await expect(tabs).toHaveCount(1); // the header row is hidden on phones
    await tabs.getByRole("link", { name: "Shops" }).click();
    await expect(page).toHaveURL(/\/shops$/);
    await expect(tabs.getByRole("link", { name: "Shops" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("combobox", { name: "Country for shops and prices" })).toHaveValue(
      "BD",
    );
  });

  test("opens filters as a full-screen sheet and returns to the results @mobile", async ({
    page,
  }) => {
    await page.goto("/components/cpus");
    await page.getByRole("button", { name: "Filters" }).click();
    const sheet = page.getByRole("complementary", { name: "Filters" });
    await expect(sheet).toBeVisible();
    const box = await sheet.boundingBox();
    const viewport = page.viewportSize()!;
    expect(box?.width).toBe(viewport.width);
    expect(box?.height).toBe(viewport.height);
    await expect(page.getByRole("button", { name: "Close filters" })).toBeFocused();
    expect(await seriousViolations(page)).toEqual([]);

    await sheet.getByRole("checkbox", { name: /^Intel/ }).check();
    await expect(page).toHaveURL(/f\.cpu\.vendor=Intel/);
    const show = sheet.getByRole("button", { name: /^Show \d+ results?$/ });
    await expect(show).toBeVisible(); // the sheet stays open while filters apply
    await show.click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: "Filters (1)" })).toBeFocused();
  });

  test("builder keeps the status in view and picks parts full-screen @mobile", async ({ page }) => {
    await freshBuilder(page);
    const bar = page.getByRole("link", { name: "Summary" });
    await expect(bar).toBeVisible();
    await expect(page.getByText("No parts yet").first()).toBeVisible();

    await page.getByRole("button", { name: "Add CPU", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const box = await dialog.boundingBox();
    expect(box?.width).toBe(page.viewportSize()!.width);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();

    await addPart(page, "CPU", "5600G", "Ryzen 5 5600G");
    await expect(page.getByText(/\d+% done/)).toBeVisible();
    await bar.click();
    await expect(page).toHaveURL(/#build-summary$/);
    await expect(page.getByRole("region", { name: "Build status" })).toBeInViewport();
    expect(await seriousViolations(page)).toEqual([]);
  });

  test("compares two products side by side on a phone @mobile", async ({ page }) => {
    await page.goto("/compare?p=amd-ryzen-7-9800x3d&p=amd-ryzen-7-7800x3d");
    const headers = page.getByRole("columnheader");
    const first = await headers.nth(1).boundingBox();
    const second = await headers.nth(2).boundingBox();
    const width = page.viewportSize()!.width;
    expect(first && second && second.x + second.width <= width).toBe(true);
    expect(await seriousViolations(page)).toEqual([]);
  });
});
