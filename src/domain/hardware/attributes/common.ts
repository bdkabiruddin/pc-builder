import { z } from "zod";

/** Reusable value schemas for attribute definitions. */
export const PositiveInt = z.int().positive();
export const NonNegativeInt = z.int().nonnegative();
export const PositiveNumber = z.number().positive().finite();
export const Millimetres = z.number().positive().max(2000);
export const Watts = z.int().positive().max(5000);
export const ShortText = z.string().trim().min(1).max(120);
export const StringList = z.array(ShortText).min(1);
