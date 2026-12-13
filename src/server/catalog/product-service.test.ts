import { describe, expect, it } from "vitest";
import { searchText, slugify } from "./product-service";

describe("searchText", () => {
  it("indexes letter/digit sub-tokens so mid-word searches work", () => {
    const text = searchText(["AMD", "Ryzen 7 9800X3D", null, "Ryzen 9000"]);
    expect(text.split(" ")).toEqual(
      expect.arrayContaining(["ryzen", "9800x3d", "x3d", "9800", "3d"]),
    );
    expect(searchText(["Intel", "Core i5-14600K"]).split(" ")).toEqual(
      expect.arrayContaining(["i5-14600k", "14600"]),
    );
    expect(searchText(["Corsair", "4000D AIRFLOW"]).split(" ")).toEqual(
      expect.arrayContaining(["4000d", "4000"]),
    );
  });

  it("leaves plain words alone and only appends variants", () => {
    expect(searchText(["Noctua", "Fan"])).toBe("noctua fan");
    expect(searchText(["Noctua", "NH-D15"])).toBe("noctua nh-d15 15");
  });
});

describe("slugify", () => {
  it("produces URL-safe slugs", () => {
    expect(slugify("be quiet! Pure Power 12 M 850W")).toBe("be-quiet-pure-power-12-m-850w");
    expect(slugify("Crucial DDR5-5600 32GB (2x16GB) CL46")).toBe(
      "crucial-ddr5-5600-32gb-2x16gb-cl46",
    );
  });
});
