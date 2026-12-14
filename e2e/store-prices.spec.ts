import { expect, test } from "@playwright/test";
import { addPart, freshBuilder } from "./helpers";

// Uses the test-only shops from scripts/e2e-fixtures.ts (Test Shop Alpha and Beta, Bangladesh).
test.describe("prices by store", () => {
  test("a product page lists each shop's offer with stock, cheapest in-stock first", async ({
    page,
  }) => {
    await page.goto("/products/amd-ryzen-5-5600g");
    await expect(page.getByRole("heading", { name: "Prices in Bangladesh" })).toBeVisible();
    const offers = page.getByRole("list", { name: "Shop offers" }).getByRole("listitem");
    await expect(offers).toHaveCount(2);
    // Alpha has it in stock; Beta's lower price is out of stock and not counted in the range.
    await expect(offers.nth(0)).toContainText("Test Shop Alpha");
    await expect(offers.nth(0)).toContainText("In stock");
    await expect(offers.nth(0)).toContainText("৳18,900");
    await expect(offers.nth(1)).toContainText("Test Shop Beta");
    await expect(offers.nth(1)).toContainText("Out of stock");
    await expect(page.getByText("1 shop with a price · 1 in stock")).toBeVisible();
    await expect(offers.nth(0).getByRole("link", { name: /Visit shop/ })).toHaveAttribute(
      "rel",
      /nofollow/,
    );
  });

  test("a shop page that shows no price says so", async ({ page }) => {
    await page.goto("/products/kingston-nv2-1tb");
    const offer = page.getByRole("list", { name: "Shop offers" }).getByRole("listitem");
    await expect(offer).toContainText("No price shown");
    await expect(offer).toContainText("Out of stock");
  });

  test("catalog cards show the price range and shop count", async ({ page }) => {
    await page.goto("/components/motherboards?q=B550M%20DS3H");
    const card = page.getByRole("listitem").filter({ hasText: "B550M DS3H" }).first();
    await expect(card).toContainText("৳10,200 – ৳10,500");
    await expect(card).toContainText("2 shops · 2 in stock");
  });

  test("the builder totals the build per shop and finds the lowest mix", async ({ page }) => {
    await freshBuilder(page);
    await addPart(page, "CPU", "5600G", "Ryzen 5 5600G");
    await addPart(page, "Motherboard", "B550M DS3H", "B550M DS3H");
    const panel = page.locator("#price-by-store");
    await expect(panel.getByRole("region", { name: "Lowest total across shops" })).toContainText(
      "৳29,100",
    );
    const shops = panel.getByRole("list", { name: "Totals by shop" }).getByRole("listitem");
    await expect(shops.first()).toContainText("Test Shop Alpha");
    await expect(shops.first()).toContainText("৳29,400");
    await expect(shops.first()).toContainText("All 2 parts");
    await expect(shops.first()).toContainText("Best single shop");
    await expect(page.getByRole("region", { name: "Build status" })).toContainText("৳29,100");

    await panel.getByRole("button", { name: "In stock only" }).click();
    await expect(panel.getByRole("button", { name: "In stock only" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(panel.getByRole("region", { name: "Lowest total across shops" })).toContainText(
      "৳29,100",
    );
  });

  test("a product page shows the official photo and links the official page", async ({ page }) => {
    await page.goto("/products/amd-ryzen-5-5600g");
    await expect(page.getByRole("img", { name: "AMD Ryzen 5 5600G" })).toBeVisible();
    const official = page.getByRole("link", { name: /^Official product page/ }).first();
    await expect(official).toHaveAttribute(
      "href",
      "https://www.amd.example/en/products/ryzen-5-5600g",
    );
    await expect(official).toHaveAttribute("target", "_blank");
    await expect(page.getByText("Image:")).toBeVisible();
  });
});
