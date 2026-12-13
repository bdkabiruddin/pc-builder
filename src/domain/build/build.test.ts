import { describe, expect, it } from "vitest";
import { build, reference } from "@tests/factories/components";
import { BuildItemsInput, computeCompletion, validateBuildItems } from "./build";

const id = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, "0")}`;

describe("validateBuildItems", () => {
  it("accepts a valid item list", () => {
    const items = BuildItemsInput.parse([
      { category: "cpu", productId: id(1) },
      { category: "memory", productId: id(2), quantity: 2 },
    ]);
    expect(validateBuildItems(items)).toEqual([]);
  });

  it("rejects a second CPU, quantities on single-quantity slots and duplicates", () => {
    const items = BuildItemsInput.parse([
      { category: "cpu", productId: id(1) },
      { category: "cpu", productId: id(2) },
      { category: "psu", productId: id(3), quantity: 2 },
      { category: "storage", productId: id(4) },
      { category: "storage", productId: id(4) },
    ]);
    expect(validateBuildItems(items).map((issue) => issue.code)).toEqual([
      "TOO_MANY_ITEMS",
      "QUANTITY_NOT_ALLOWED",
      "DUPLICATE_PRODUCT",
    ]);
  });

  it("rejects products placed in the wrong category", () => {
    const items = BuildItemsInput.parse([{ category: "gpu", productId: id(1) }]);
    expect(validateBuildItems(items, new Map([[id(1), "cpu"]]))[0]?.code).toBe("CATEGORY_MISMATCH");
  });

  it("rejects malformed input at the schema boundary", () => {
    expect(
      BuildItemsInput.safeParse([{ category: "flux-capacitor", productId: id(1) }]).success,
    ).toBe(false);
    expect(BuildItemsInput.safeParse([{ category: "cpu", productId: "not-a-uuid" }]).success).toBe(
      false,
    );
    expect(
      BuildItemsInput.safeParse([{ category: "cpu", productId: id(1), quantity: 0 }]).success,
    ).toBe(false);
  });
});

describe("computeCompletion", () => {
  it("is 0% for an empty build with all core slots missing", () => {
    const completion = computeCompletion({ components: [] });
    expect(completion.percent).toBe(0);
    expect(completion.missing).toEqual([
      "cpu",
      "cpu_cooler",
      "motherboard",
      "memory",
      "gpu",
      "storage",
      "case",
      "psu",
    ]);
  });

  it("does not require a cooler or GPU when the CPU includes them", () => {
    const cpu = reference.cpu({ "cpu.cooler_included": true, "cpu.integrated_graphics": true });
    const completion = computeCompletion(build(cpu));
    expect(completion.requirements.find((r) => r.category === "cpu_cooler")?.state).toBe(
      "not_required",
    );
    expect(completion.requirements.find((r) => r.category === "gpu")?.state).toBe("not_required");
    expect(completion.missing).not.toContain("gpu");
  });

  it("requires a cooler when it is unknown whether one is included", () => {
    const completion = computeCompletion(
      build(reference.cpu({ "cpu.cooler_included": undefined })),
    );
    const cooler = completion.requirements.find((r) => r.category === "cpu_cooler");
    expect(cooler?.state).toBe("missing");
    expect(cooler?.reason).toContain("unknown");
  });

  it("is 100% for a complete build", () => {
    const completion = computeCompletion(
      build(
        reference.cpu(),
        reference.cooler(),
        reference.board(),
        reference.memory(),
        reference.gpu(),
        reference.nvme(),
        reference.pcCase(),
        reference.psu(),
      ),
    );
    expect(completion.percent).toBe(100);
    expect(completion.isComplete).toBe(true);
  });
});
