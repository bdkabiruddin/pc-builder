import { expect, test } from "@playwright/test";

test.describe("Hardware catalog", () => {
  test("searches a category and adds a result to the build", async ({ page }) => {
    await page.goto("/components/gpus");
    await page.getByRole("searchbox", { name: "Search" }).fill("4090");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText("1 product matching")).toBeVisible();
    await page.getByRole("link", { name: "Add to build" }).click();
    await expect(page).toHaveURL(/\/builder$/);
    await expect(
      page.getByRole("link", { name: /GeForce RTX 4090 Founders Edition/ }),
    ).toBeVisible();
  });

  test("shows specification provenance and unknown data on product pages", async ({ page }) => {
    await page.goto("/products/nvidia-geforce-rtx-5070-founders-edition");
    await expect(
      page.getByRole("heading", { name: "GeForce RTX 5070 Founders Edition" }),
    ).toBeVisible();
    await expect(page.getByText("All values:")).toBeVisible();
    await expect(page.getByText("Unverified").first()).toBeVisible();
    await expect(page.getByText("Missing for compatibility checks")).toBeVisible();
    await expect(page.getByText("Length", { exact: true })).toBeVisible();
  });

  test("returns not-found UI for unknown products", async ({ page }) => {
    await page.goto("/products/does-not-exist");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});
