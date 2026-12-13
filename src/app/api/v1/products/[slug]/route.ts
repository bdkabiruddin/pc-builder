import { getProductBySlug } from "@/server/catalog/queries";
import { getDb } from "@/server/db";
import { ValidationError } from "@/server/errors/app-error";
import { apiHandler, json } from "@/server/http/api";

export const GET = apiHandler(
  "products.get",
  async (_request, _context, { params }: { params: Promise<{ slug: string }> }) => {
    const { slug } = await params;
    if (!/^[a-z0-9-]{1,128}$/.test(slug)) throw new ValidationError("Invalid product slug");
    return json(await getProductBySlug(await getDb(), slug));
  },
);
