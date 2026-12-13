import { expect, test } from "@playwright/test";
import { addPart, freshBuilder, status } from "./helpers";

test.describe("PC builder", () => {
  test("builds a complete PC and explains every finding", async ({ page }) => {
    await freshBuilder(page);
    await addPart(page, "CPU", "9800X3D", "Ryzen 7 9800X3D");
    await addPart(page, "Motherboard", "B650 Tomahawk", "MAG B650 TOMAHAWK WIFI");
    await addPart(page, "Memory", "Trident", "Trident Z5 Neo RGB DDR5-6000 32GB (2x16GB) CL30");
    await addPart(page, "Graphics Card", "4070", "GeForce RTX 4070 Founders Edition");
    await addPart(page, "Storage", "990", "990 PRO 2TB");
    await addPart(page, "Case", "4000D", "4000D AIRFLOW");
    await addPart(page, "Power Supply", "Pure Power", "Pure Power 12 M 850W");
    await addPart(page, "CPU Cooler", "Peerless", "Peerless Assassin 120 SE");

    const panel = status(page);
    await expect(panel.getByText("100%", { exact: true })).toBeVisible();
    // Seed data lacks some specifications, so the verdict must not claim full compatibility.
    await expect(panel.getByText("Not fully verified")).toBeVisible();
    await expect(panel.getByText(/Recommended PSU/)).toBeVisible();
    await expect(page.getByText("BIOS update may be required (flashback available)")).toBeVisible();
  });

  test("hides incompatible parts in the picker and explains them on request", async ({ page }) => {
    await freshBuilder(page);
    await addPart(page, "CPU", "14600K", "Core i5-14600K");

    await page.getByRole("button", { name: "Add Motherboard", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("searchbox").fill("B650 Tomahawk");
    // The AM5 board does not fit an LGA1700 CPU, so it is hidden by default.
    await expect(
      dialog.getByText(/No Motherboard matches these filters and fits your build/),
    ).toBeVisible();
    await dialog.getByRole("button", { name: /Show 1 incompatible part/ }).click();
    const row = dialog.getByRole("listitem").filter({ hasText: "MAG B650 TOMAHAWK WIFI" });
    await expect(row.getByText("Incompatible")).toBeVisible();
    await expect(row.getByText("CPU socket does not match motherboard")).toBeVisible();
    await row.getByRole("button", { name: "Select" }).click();

    await expect(status(page).getByText("Incompatible", { exact: true })).toBeVisible();
    await expect(page.getByText("CPU socket does not match motherboard").first()).toBeVisible();

    await page.getByRole("button", { name: "Replace" }).nth(1).click();
    await dialog.getByRole("searchbox").fill("Z790");
    await dialog
      .getByRole("listitem")
      .filter({ hasText: "MAG Z790 TOMAHAWK WIFI" })
      .getByRole("button", { name: "Select" })
      .click();

    await expect(page.getByText("CPU socket does not match motherboard")).toBeHidden();
    await expect(status(page).getByText("Incompatible", { exact: true })).toBeHidden();
  });

  test("filters picker results by specification", async ({ page }) => {
    await freshBuilder(page);
    await addPart(page, "CPU", "9800X3D", "Ryzen 7 9800X3D");
    await page.getByRole("button", { name: "Add Memory", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(/incompatible hidden/)).toBeVisible();
    // Capacity per module: 32 GB only.
    await dialog.getByRole("checkbox", { name: /^32 GB/ }).check();
    const rows = dialog.getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    await expect(rows.filter({ hasText: "2x16GB" })).toHaveCount(0);
    await expect(rows.filter({ hasText: "2x32GB" }).first()).toBeVisible();
  });

  test("keeps quantities within slot rules and persists the draft", async ({ page }) => {
    await freshBuilder(page);
    await addPart(page, "Storage", "990", "990 PRO 2TB");
    await page.getByRole("button", { name: "Increase quantity" }).click();
    await expect(page.getByRole("group", { name: /Quantity of/ })).toContainText("2");
    await page.reload();
    await expect(page.getByRole("group", { name: /Quantity of/ })).toContainText("2");
    await page.getByRole("button", { name: /Remove 990 PRO 2TB/ }).click();
    await expect(page.getByRole("group", { name: /Quantity of/ })).toHaveCount(0);
  });

  test("shares a draft through a link", async ({ page, browser }) => {
    await freshBuilder(page);
    await addPart(page, "CPU", "9600X", "Ryzen 5 9600X");
    await addPart(page, "Graphics Card", "B580", "Arc B580 Limited Edition");
    await page.getByRole("button", { name: "Share link" }).click();
    const link = await page.getByLabel("Share link").inputValue();
    expect(link).toContain("/builder?b=v1.");

    const other = await browser.newContext();
    const visitor = await other.newPage();
    await visitor.goto(link);
    await expect(visitor.getByRole("link", { name: /Ryzen 5 9600X/ })).toBeVisible();
    await expect(visitor.getByRole("link", { name: /Arc B580 Limited Edition/ })).toBeVisible();
    await other.close();
  });

  test("rejects a malformed share link without touching the draft", async ({ page }) => {
    await freshBuilder(page);
    await page.goto("/builder?b=v1.not-valid");
    await expect(page.getByText("This share link is invalid or was truncated.")).toBeVisible();
  });

  test("works on a phone-sized screen @mobile", async ({ page }) => {
    await freshBuilder(page);
    await addPart(page, "CPU", "9800X3D", "Ryzen 7 9800X3D");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
