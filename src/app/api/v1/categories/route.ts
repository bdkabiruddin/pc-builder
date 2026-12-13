import { attributesForCategory } from "@/domain/hardware/attributes";
import { CATEGORY_LIST } from "@/domain/hardware/categories";
import { countProductsByCategory } from "@/server/catalog/queries";
import { getDb } from "@/server/db";
import { apiHandler, json } from "@/server/http/api";

/** Category registry with attribute metadata (labels, units, filter kinds) and product counts. */
export const GET = apiHandler("categories.list", async () => {
  const counts = await countProductsByCategory(await getDb());
  return json({
    items: CATEGORY_LIST.map((category) => ({
      ...category,
      productCount: counts[category.code],
      attributes: attributesForCategory(category.code).map(
        ({ key, label, unit, filter, critical, description }) => ({
          key,
          label,
          unit: unit ?? null,
          filter,
          critical,
          description: description ?? null,
        }),
      ),
    })),
  });
});
