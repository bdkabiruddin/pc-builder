import { expect, type Page, test } from "@playwright/test";
import { freshBuilder } from "./helpers";

function countrySelect(page: Page) {
  return page.getByRole("combobox", { name: "Country for shops and prices" });
}

test.describe("country, shops and prices", () => {
  test("shows Bangladeshi shops by default and switches country from the header", async ({
    page,
  }) => {
    await page.goto("/shops");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where to buy in Bangladesh");
    await expect(countrySelect(page)).toHaveValue("BD");
    await expect(page.getByRole("heading", { name: "Star Tech", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Distributors/ })).toBeVisible();

    await countrySelect(page).selectOption("US");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Where to buy in United States",
    );
    await expect(page.getByRole("heading", { name: "Newegg", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Star Tech", exact: true })).toHaveCount(0);

    // The choice is remembered across pages.
    await page.goto("/products/amd-ryzen-7-9800x3d");
    await expect(countrySelect(page)).toHaveValue("US");
    await expect(page.getByRole("heading", { name: "Prices in United States" })).toBeVisible();
  });

  test("a product without shop prices says so and links to the country's shops", async ({
    page,
  }) => {
    await page.goto("/products/amd-ryzen-7-5700g");
    await expect(page.getByRole("heading", { name: "Prices in Bangladesh" })).toBeVisible();
    await expect(
      page.getByText("No shop in Bangladesh lists this product with us yet."),
    ).toBeVisible();
    await page.getByRole("link", { name: "See shops in Bangladesh" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where to buy in Bangladesh");
  });

  test("the builder prices in the chosen country's currency", async ({ page }) => {
    await freshBuilder(page);
    const currency = page.getByRole("combobox", { name: "Price", exact: true });
    await expect(countrySelect(page)).toHaveValue("BD");
    await expect(currency).toHaveValue("BDT");
    // A currency picked by hand applies until the country changes.
    await currency.selectOption("USD");
    await expect(currency).toHaveValue("USD");
    await countrySelect(page).selectOption("GB");
    await expect(currency).toHaveValue("GBP");
    await page.goto("/builder");
    await expect(countrySelect(page)).toHaveValue("GB");
    await expect(currency).toHaveValue("GBP");
  });
});
