import { expect, test } from "@playwright/test";

const PRODUCT = "/products/amd-ryzen-5-5600g";

test.describe("suggesting a correction", () => {
  test("sends a value with its source and shows it waiting for review", async ({ page }) => {
    await page.goto(PRODUCT);
    await page.getByRole("link", { name: "Suggest a correction" }).click();
    await expect(page.getByRole("heading", { name: "Suggest a correction" })).toBeVisible();

    await page.getByLabel("What needs fixing?").selectOption("spec:cpu.l3_cache_mb");
    await expect(page.getByText("Shown now:")).toBeVisible();
    await page.getByLabel(/Correct value/).fill("17");
    await page.getByLabel(/Source link/).fill("https://www.amd.com/example/ryzen-5-5600g");
    await page.getByLabel(/Note for the reviewer/).fill("End-to-end test");
    await page.getByRole("button", { name: "Send suggestion" }).click();

    const result = page.getByRole("status");
    // "already waiting" when a reused local server still has the previous run's suggestion.
    await expect(result).toContainText(/Thank you — suggestion sent|already waiting/);
    await expect(result).toContainText(/C-\d+/);
    await expect(result).toBeFocused();

    await result.getByRole("link", { name: /Back to/ }).click();
    await expect(page.getByText(/suggestions? (is|are) waiting for review/)).toBeVisible();
    // Nothing on the site changed: the value is not 17 MB.
    await expect(page.getByRole("row", { name: /L3 cache/ })).not.toContainText("17 MB");
  });

  test("explains what is missing before sending", async ({ page }) => {
    await page.goto(`${PRODUCT}/suggest`);
    await page.getByRole("button", { name: "Send suggestion" }).click();
    await expect(page.getByText("Choose what needs fixing")).toBeVisible();

    await page.getByLabel("What needs fixing?").selectOption("spec:cpu.cores");
    await page.getByLabel(/Correct value/).fill("six");
    await page.getByRole("button", { name: "Send suggestion" }).click();
    await expect(page.getByText("Enter a number")).toBeVisible();
    await expect(page.getByText("Add a link to where this value is published")).toBeVisible();
    await expect(page.getByLabel(/Correct value/)).toHaveAttribute("aria-invalid", "true");
  });

  test("shows the server's reasons, e.g. a shop-style name", async ({ page }) => {
    await page.goto(`${PRODUCT}/suggest?field=product:name`);
    await expect(page.getByLabel("What needs fixing?")).toHaveValue("product:name");
    await page.getByLabel(/Correct value/).fill("Ryzen 5 5600G Best Price");
    await page.getByLabel(/Source link/).fill("https://shop.example/ryzen");
    await page.getByRole("button", { name: "Send suggestion" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "correct the highlighted field" }),
    ).toBeVisible();
    await expect(page.getByText(/looks like a shop listing phrase/)).toBeVisible();
  });
});

test.describe("open data", () => {
  test("offers the dataset under its license", async ({ page, request }) => {
    await page.goto("/");
    await page.getByRole("contentinfo").getByRole("link", { name: "Open data" }).click();
    await expect(page.getByRole("heading", { name: "Open data", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /Attribution-ShareAlike 4.0/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download JSON" })).toHaveAttribute(
      "href",
      "/api/v1/open-data?download",
    );

    const response = await request.get("/api/v1/open-data");
    expect(response.ok()).toBe(true);
    const dataset = (await response.json()) as {
      license: { id: string };
      products: { slug: string; specs: Record<string, { source: { kind: string } }> }[];
    };
    expect(dataset.license.id).toBe("CC-BY-SA-4.0");
    const ryzen = dataset.products.find((product) => product.slug === "amd-ryzen-5-5600g");
    expect(ryzen?.specs["cpu.socket"]?.source.kind).toBeTruthy();

    const csv = await request.get("/api/v1/open-data/cpu.csv");
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect(await csv.text()).toMatch(/^﻿?slug,manufacturer,name,part_number,official_page,cpu\./);
    expect((await request.get("/api/v1/open-data/nope.csv")).status()).toBe(404);
  });
});
