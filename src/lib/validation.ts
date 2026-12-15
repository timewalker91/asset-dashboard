import { z } from "zod";
import { Decimal } from "decimal.js";

function decimalField(min: Decimal.Value, maxDecimalPlaces: number) {
  return z
    .union([z.string().trim(), z.number()])
    .transform((value, ctx) => {
      let d: Decimal;
      try {
        d = new Decimal(value);
      } catch {
        ctx.addIssue({ code: "custom", message: "not a valid number" });
        return z.NEVER;
      }
      if (!d.isFinite()) {
        ctx.addIssue({ code: "custom", message: "must be finite" });
        return z.NEVER;
      }
      if (d.lt(min)) {
        ctx.addIssue({
          code: "custom",
          message: `must be at least ${min}`,
        });
        return z.NEVER;
      }
      if (d.decimalPlaces() > maxDecimalPlaces) {
        ctx.addIssue({
          code: "custom",
          message: `at most ${maxDecimalPlaces} decimal places`,
        });
        return z.NEVER;
      }
      return d.toFixed(maxDecimalPlaces);
    });
}

export const accountTypeSchema = z.enum(["BROKERAGE", "IRA"]);

export const accountCreateSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(80),
  type: accountTypeSchema,
  cash: decimalField(0, 2).optional(),
});

export const accountUpdateSchema = accountCreateSchema.partial();

export const assetCreateSchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1, "symbol is required")
    .max(15)
    .regex(/^[A-Za-z0-9.\-]+$/, "letters, digits, dot and dash only")
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1, "name is required").max(120),
  price: decimalField(0, 4).optional(),
});

export const assetUpdateSchema = z.object({
  symbol: assetCreateSchema.shape.symbol.optional(),
  name: assetCreateSchema.shape.name.optional(),
  price: decimalField(0, 4).optional(),
});

export type AccountCreateInput = z.output<typeof accountCreateSchema>;
export type AccountUpdateInput = z.output<typeof accountUpdateSchema>;
export type AssetCreateInput = z.output<typeof assetCreateSchema>;
export type AssetUpdateInput = z.output<typeof assetUpdateSchema>;
