import { expect, test } from "@playwright/test";

test.describe("Hardware catalog", () => {
  test("filters by specification facets and removes filters via chips", async ({ page }) => {
    await page.goto("/components/gpus");
    await page.getByRole("checkbox", { name: /^NVIDIA/ }).check();
    await expect(page).toHaveURL(/f\.gpu\.chip_vendor=NVIDIA/);
    const results = page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ has: page.getByRole("link", { name: "Add to build" }) });
    await expect(results.filter({ hasText: "Radeon" })).toHaveCount(0);

    const lengthMax = page.locator("#f-gpu_length_mm-max");
    await lengthMax.fill("250");
    await lengthMax.press("Enter");
    await expect(page).toHaveURL(/f\.gpu\.length_mm\.max=250/);
    await expect(results.filter({ hasText: "RTX 4090" })).toHaveCount(0);
    await expect(results.filter({ hasText: "RTX 4070 Founders Edition" })).toHaveCount(1);

    const chip = page.getByRole("link", { name: /Remove filter Length/ });
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(page).not.toHaveURL(/length_mm/);
    await expect(results.filter({ hasText: "RTX 4090" })).toHaveCount(1);
  });

  test("sorts by a specification", async ({ page }) => {
    await page.goto("/components/gpus?sort=gpu.vram_gb.desc");
    const first = page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ has: page.getByRole("link", { name: "Add to build" }) })
      .first();
    await expect(first).toContainText("RTX 5090");
  });

  test("compares products side by side", async ({ page }) => {
    await page.goto("/components/cpus?q=x3d");
    const row = (name: string) =>
      page
        .getByRole("main")
        .getByRole("listitem")
        .filter({ has: page.getByRole("link", { name: new RegExp(name) }) });
    await row("Ryzen 7 9800X3D").getByRole("button", { name: "Compare" }).click();
    await row("Ryzen 7 7800X3D").getByRole("button", { name: "Compare" }).click();
    const tray = page.getByRole("region", { name: "Comparison selection" });
    await expect(tray).toContainText("2/4");
    await tray.getByRole("link", { name: "Compare 2" }).click();

    await expect(page).toHaveURL(/\/compare\?p=/);
    const table = page.getByRole("table");
    await expect(table.getByRole("columnheader", { name: /Ryzen 7 9800X3D/ })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: /Ryzen 7 7800X3D/ })).toBeVisible();
    await expect(table.getByText("Best").first()).toBeVisible();
    await page.getByRole("link", { name: "Only differences" }).click();
    await expect(page).toHaveURL(/diff=1/);
    await expect(table.getByRole("rowheader", { name: /Socket/ })).toHaveCount(0);
  });

  test("offers comparisons from a product page", async ({ page }) => {
    await page.goto("/products/amd-ryzen-7-9800x3d");
    await page
      .getByRole("link", { name: /^Compare with / })
      .first()
      .click();
    await expect(page).toHaveURL(/\/compare\?p=amd-ryzen-7-9800x3d&p=/);
    await expect(page.getByRole("table")).toBeVisible();
  });

  test("searches a category and adds a result to the build", async ({ page }) => {
    await page.goto("/components/gpus");
    await page.getByRole("searchbox", { name: "Search" }).fill("4090");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/q=4090/);
    await expect(page.getByRole("link", { name: "Add to build" })).toHaveCount(1);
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
