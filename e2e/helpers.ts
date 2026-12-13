import { expect, type Page } from "@playwright/test";

/** Adds a part through the builder's picker dialog. */
export async function addPart(
  page: Page,
  slotLabel: string,
  search: string,
  resultName: string | RegExp,
): Promise<void> {
  await page.getByRole("button", { name: `Add ${slotLabel}`, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("searchbox").fill(search);
  const row = dialog.getByRole("listitem").filter({ hasText: resultName });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "Select" }).click();
  await expect(dialog).toBeHidden();
}

export async function freshBuilder(page: Page): Promise<void> {
  await page.goto("/builder");
  await page.evaluate(() => localStorage.removeItem("pcb:draft:v1"));
  await page.goto("/builder");
  await expect(page.getByRole("heading", { name: "Build your PC" })).toBeVisible();
}

/** The build status card (verdict, completion, power, price). */
export function status(page: Page) {
  return page.getByRole("region", { name: "Build status" });
}
