"use client";

import { FormEvent, useState } from "react";
import { Banner, Field } from "@/components/ui";
import { AssetPicker } from "@/components/asset-picker";
import { api, ApiError } from "@/lib/api";
import type { AccountDTO, AssetDTO } from "@/types";

function todayLocal(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

interface TradeFormProps {
  accounts: AccountDTO[];
  assets: AssetDTO[];
  initialSide?: "BUY" | "SELL";
  initialAssetId?: string | null;
  initialAccountId?: string | null;
  lockAccount?: boolean;
  onSuccess: (message: string) => void;
  onCancel: () => void;
}

export function TradeForm({
  accounts,
  assets,
  initialSide = "BUY",
  initialAssetId = null,
  initialAccountId = null,
  lockAccount = false,
  onSuccess,
  onCancel,
}: TradeFormProps) {
  const [side, setSide] = useState<"BUY" | "SELL">(initialSide);
  const [assetId, setAssetId] = useState<string | null>(initialAssetId);
  const [formError, setFormError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    if (!assetId) {
      setFormError("Choose an asset to search for its symbol.");
      return;
    }
    const f = new FormData(e.currentTarget);
    const quantity = String(f.get("quantity")).trim();
    const body = {
      accountId: String(f.get("accountId")),
      assetId,
      side,
      quantity,
      price: String(f.get("price")).trim(),
      tradeDate: String(f.get("tradeDate")),
      note: String(f.get("note") ?? "").trim(),
    };
    const asset = assets.find((a) => a.id === assetId);
    try {
      await api.post("/api/trades", body);
      onSuccess(
        `${side === "BUY" ? "Bought" : "Sold"} ${quantity} ${asset?.symbol ?? ""} recorded.`,
      );
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not reach the server.",
      );
    }
  }

  return (
    <div className="card">
      <h2>{side === "BUY" ? "Buy asset" : "Sell asset"}</h2>
      <form className="inline-form" onSubmit={onSubmit}>
        <Field label="Side">
          <select
            value={side}
            onChange={(e) => setSide(e.target.value as "BUY" | "SELL")}
          >
            <option value="BUY">Buy</option>
            <option value="SELL">Sell</option>
          </select>
        </Field>
        {lockAccount && initialAccountId ? (
          <input type="hidden" name="accountId" value={initialAccountId} />
        ) : (
          <Field label="Account">
            <select
              name="accountId"
              required
              defaultValue={initialAccountId ?? ""}
            >
              <option value="" disabled>
                Choose…
              </option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Asset" className="field-top">
          <AssetPicker
            assets={assets}
            value={assetId}
            onChange={setAssetId}
          />
        </Field>
        <Field label="Quantity (fractional ok)">
          <input
            name="quantity"
            inputMode="decimal"
            placeholder="e.g. 10 or 0.5"
            required
          />
        </Field>
        <Field label="Price per share ($)">
          <input
            name="price"
            inputMode="decimal"
            placeholder="e.g. 123.45"
            required
          />
        </Field>
        <Field label="Trade date">
          <input name="tradeDate" type="date" defaultValue={todayLocal()} required />
        </Field>
        <Field label="Note (optional)">
          <input name="note" maxLength={500} />
        </Field>
        <button className="btn btn-primary" type="submit">
          {side === "BUY" ? "Record buy" : "Record sell"}
        </button>
        <button className="btn" type="button" onClick={onCancel}>
          Cancel
        </button>
      </form>
      {formError && <Banner kind="error" onClose={() => setFormError(null)}>{formError}</Banner>}
    </div>
  );
}
