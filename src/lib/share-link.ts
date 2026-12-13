import { z } from "zod";
import { BuildItemsInput, type BuildItemInput } from "@/domain/build/build";
import { CATEGORY_CODES } from "@/domain/hardware/categories";

/**
 * Share-link codec for anonymous drafts: the build travels in the URL, nothing is stored server
 * side. Format: "v1." + base64url(JSON [[categoryIndex, productId, quantity], ...]).
 * The category is encoded by its index in CATEGORY_CODES, so new categories must be appended
 * (never reordered) to keep old links valid.
 */
const PREFIX = "v1.";
const Encoded = z
  .array(
    z.tuple([
      z
        .int()
        .min(0)
        .max(CATEGORY_CODES.length - 1),
      z.uuid(),
      z.int().min(1).max(16),
    ]),
  )
  .max(64);

function toBase64Url(text: string): string {
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const padded = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  return atob(padded);
}

export function encodeDraft(
  items: readonly Pick<BuildItemInput, "category" | "productId" | "quantity">[],
): string {
  const compact = items.map((item) => [
    CATEGORY_CODES.indexOf(item.category),
    item.productId,
    item.quantity,
  ]);
  return PREFIX + toBase64Url(JSON.stringify(compact));
}

/** Returns null for anything malformed; share links are untrusted input. */
export function decodeDraft(value: string): BuildItemInput[] | null {
  if (!value.startsWith(PREFIX) || value.length > 8192) return null;
  try {
    const parsed = Encoded.safeParse(JSON.parse(fromBase64Url(value.slice(PREFIX.length))));
    if (!parsed.success) return null;
    const items = BuildItemsInput.safeParse(
      parsed.data.map(([index, productId, quantity]) => ({
        category: CATEGORY_CODES[index],
        productId,
        quantity,
      })),
    );
    return items.success ? items.data : null;
  } catch {
    return null;
  }
}
