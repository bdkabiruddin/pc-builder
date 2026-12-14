import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PAGES = [
  "/",
  "/builder",
  "/components",
  "/components/cpus",
  "/products/amd-ryzen-7-9800x3d",
  "/methodology",
  "/components/gpus?f.gpu.chip_vendor=NVIDIA",
  "/compare?p=amd-ryzen-7-9800x3d&p=amd-ryzen-7-7800x3d",
  "/shops",
  "/open-data",
  "/products/amd-ryzen-7-9800x3d/suggest?field=spec:cpu.tdp_w",
];

for (const path of PAGES) {
  for (const theme of ["light", "dark"] as const) {
    test(`${path} has no serious accessibility violations (${theme})`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("pcb:theme", value), theme);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      const serious = results.violations.filter(
        (violation) => violation.impact === "serious" || violation.impact === "critical",
      );
      expect(
        serious.map(
          (violation) =>
            `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`,
        ),
      ).toEqual([]);
    });
  }
}
