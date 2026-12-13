import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { addPart, freshBuilder } from "./helpers";

test.describe("Saved builds (no account)", () => {
  test("saves a build, shares it by link and edits it with the private key", async ({
    page,
    browser,
  }) => {
    await freshBuilder(page);
    await page.getByRole("textbox", { name: "Build name" }).fill("Test rig");
    await addPart(page, "CPU", "9600X", "Ryzen 5 9600X");

    const save = page.getByRole("region", { name: "Save and share" });
    await save.getByRole("button", { name: "Save & share" }).click();
    await expect(save.getByText(/Saved · revision 1/)).toBeVisible();
    const shareLink = await save.getByRole("textbox", { name: "Share link" }).inputValue();
    expect(shareLink).toMatch(/\/b\/[A-Za-z0-9]{10}$/);

    // A visitor sees the build read-only, with checks, but cannot edit it.
    const visitorContext = await browser.newContext();
    const visitor = await visitorContext.newPage();
    await visitor.goto(shareLink);
    await expect(visitor.getByRole("heading", { name: "Test rig" })).toBeVisible();
    await expect(visitor.getByRole("link", { name: /Ryzen 5 9600X/ })).toBeVisible();
    await expect(visitor.getByRole("region", { name: "Build status" })).toBeVisible();
    await expect(visitor.getByRole("link", { name: "Edit this build" })).toHaveCount(0);
    await expect(visitor.getByRole("link", { name: "Open a copy in the builder" })).toBeVisible();
    const axe = await new AxeBuilder({ page: visitor })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      axe.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id),
    ).toEqual([]);

    // The creator changes the build and saves a new revision.
    await addPart(page, "Graphics Card", "B580", "Arc B580 Limited Edition");
    await expect(save.getByText("Unsaved changes")).toBeVisible();
    await save.getByRole("button", { name: "Save changes" }).click();
    await expect(save.getByText(/Saved · revision 2/)).toBeVisible();

    await visitor.reload();
    await expect(visitor.getByText(/Revision 2 of 2/)).toBeVisible();
    await expect(visitor.getByRole("link", { name: /Arc B580 Limited Edition/ })).toBeVisible();
    await expect(visitor.getByRole("link", { name: /Revision 1: Test rig/ })).toBeVisible();

    // The private edit link lets another device continue editing.
    // The share panel opened with the first save and is still open.
    await expect(save.getByRole("button", { name: "Share", exact: true })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await save.getByText("Private edit link (to edit from another device)").click();
    const editLink = await save.getByRole("textbox", { name: "Private edit link" }).inputValue();
    expect(editLink).toContain("#key=");
    await visitor.goto(editLink);
    await expect(visitor.getByRole("textbox", { name: "Build name" })).toHaveValue("Test rig");
    await expect(visitor).not.toHaveURL(/key=/);
    const visitorSave = visitor.getByRole("region", { name: "Save and share" });
    await expect(visitorSave.getByText(/Saved · revision 2/)).toBeVisible();
    await visitor.getByRole("textbox", { name: "Build name" }).fill("Test rig v3");
    await visitorSave.getByRole("button", { name: "Save changes" }).click();
    await expect(visitorSave.getByText(/Saved · revision 3/)).toBeVisible();
    await visitorContext.close();
  });

  test("opens a shared build as a copy without the key", async ({ page, browser }) => {
    await freshBuilder(page);
    await addPart(page, "CPU", "7600X", "Ryzen 5 7600X");
    const save = page.getByRole("region", { name: "Save and share" });
    await save.getByRole("button", { name: "Save & share" }).click();
    const shareLink = await save.getByRole("textbox", { name: "Share link" }).inputValue();

    const other = await browser.newContext();
    const visitor = await other.newPage();
    await visitor.goto(shareLink);
    await visitor.getByRole("link", { name: "Open a copy in the builder" }).click();
    await expect(visitor.getByRole("link", { name: /Ryzen 5 7600X/ })).toBeVisible();
    await expect(
      visitor.getByRole("region", { name: "Save and share" }).getByText("Not saved yet"),
    ).toBeVisible();
    await other.close();
  });

  test("shows a not-found page for unknown build links", async ({ page }) => {
    await page.goto("/b/AAAAAAAAAA");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});
