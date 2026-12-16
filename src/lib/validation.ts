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

const optionalDecimal = (min: Decimal.Value, maxDecimalPlaces: number) =>
  z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    decimalField(min, maxDecimalPlaces).optional(),
  );

export const accountTypeSchema = z.enum(["BROKERAGE", "IRA"]);

export const accountCreateSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(80),
  type: accountTypeSchema,
  cash: optionalDecimal(0, 2),
});

export const accountUpdateSchema = z.object({
  name: accountCreateSchema.shape.name.optional(),
  type: accountTypeSchema.optional(),
});

export type AccountCreateInput = z.output<typeof accountCreateSchema>;
export type AccountUpdateInput = z.output<typeof accountUpdateSchema>;

export const assetCreateSchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1, "symbol is required")
    .max(15)
    .regex(/^[A-Za-z0-9.\-]+$/, "letters, digits, dot and dash only")
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1, "name is required").max(120),
  price: optionalDecimal(0, 4),
});

export const assetUpdateSchema = z.object({
  symbol: assetCreateSchema.shape.symbol.optional(),
  name: assetCreateSchema.shape.name.optional(),
  price: optionalDecimal(0, 4),
});

export type AssetCreateInput = z.output<typeof assetCreateSchema>;
export type AssetUpdateInput = z.output<typeof assetUpdateSchema>;

const positiveDecimal = (maxDecimalPlaces: number) =>
  decimalField(0, maxDecimalPlaces).refine(
    (v) => new Decimal(v).gt(0),
    "must be greater than 0",
  );

export const tradeDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD")
  .transform((value, ctx) => {
    const d = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
      ctx.addIssue({ code: "custom", message: "not a real calendar date" });
      return z.NEVER;
    }
    if (d.getTime() > Date.now()) {
      ctx.addIssue({
        code: "custom",
        message: "can't be in the future",
      });
      return z.NEVER;
    }
    return d;
  });

const tradeBaseSchema = z.object({
  accountId: z.string().trim().min(1, "account is required"),
  assetId: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z.string().trim().optional(),
  ),
  side: z.enum(["BUY", "SELL", "DEPOSIT", "WITHDRAW"]),
  quantity: positiveDecimal(6),
  price: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    positiveDecimal(4).optional(),
  ),
  tradeDate: tradeDateSchema,
  note: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((n) => (n === "" ? null : n)),
});

export const tradeCreateSchema = tradeBaseSchema.superRefine((val, ctx) => {
  if (val.side === "DEPOSIT" || val.side === "WITHDRAW") {
    if (val.assetId !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["assetId"],
        message: "deposits and withdrawals don't reference an asset",
      });
    }
    if (val.price !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["price"],
        message: "deposits and withdrawals don't have a price",
      });
    }
  } else {
    if (val.assetId === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["assetId"],
        message: "asset is required",
      });
    }
    if (val.price === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["price"],
        message: "price is required",
      });
    }
  }
});

export const tradeUpdateSchema = tradeBaseSchema
  .partial()
  .refine((v) => v.side === undefined || v.side !== "WITHDRAW", {
    path: ["side"],
    message: "trades can't be changed into withdrawals",
  });

export type TradeCreateInput = z.output<typeof tradeCreateSchema>;
export type TradeUpdateInput = z.output<typeof tradeUpdateSchema>;
