"use client";

import Link from "next/link";
import { Suspense, FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Banner,
  EmptyState,
  ErrorPage,
  Field,
  Spinner,
} from "@/components/ui";
import { AssetPicker } from "@/components/asset-picker";
import { api, ApiError } from "@/lib/api";
import { fmtMoney, fmtQty } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AccountDTO, AssetDTO, TradeDTO } from "@/types";

function todayLocal(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function TradesPage() {
  return (
    <Suspense fallback={<Spinner label="Loading trades…" />}>
      <TradesInner />
    </Suspense>
  );
}

function TradesInner() {
  const params = useSearchParams();
  const trades = useApi<TradeDTO[]>("/api/trades");
  const accounts = useApi<AccountDTO[]>("/api/accounts");
  const assets = useApi<AssetDTO[]>("/api/assets");

  const [editing, setEditing] = useState<TradeDTO | null>(null);
  const [assetId, setAssetId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(params.get("record") === "1");
  const [success, setSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (success) {
      const t = setTimeout(() => setSuccess(null), 4000);
      return () => clearTimeout(t);
    }
  }, [success]);

  async function refreshAll() {
    await Promise.all([trades.refetch(), accounts.refetch(), assets.refetch()]);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    if (!assetId) {
      setFormError("Choose an asset to search for its symbol.");
      return;
    }
    const f = new FormData(e.currentTarget);
    const body: Record<string, string> = {
      accountId: String(f.get("accountId")),
      assetId,
      side: String(f.get("side")),
      quantity: String(f.get("quantity")).trim(),
      price: String(f.get("price")).trim(),
      tradeDate: String(f.get("tradeDate")),
    };
    const note = String(f.get("note") ?? "").trim();
    if (note !== "") body.note = note;
    try {
      if (editing) {
        await api.patch(`/api/trades/${editing.id}`, body);
        setSuccess("Trade saved.");
      } else {
        await api.post("/api/trades", body);
        setSuccess("Trade recorded.");
      }
      setShowForm(false);
      setEditing(null);
      await refreshAll();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not reach the server.",
      );
    }
  }

  async function onDelete(t: TradeDTO) {
    setFormError(null);
    if (
      !confirm(
        `Delete ${t.side} ${t.quantity} ${t.asset.symbol} on ${t.tradeDate}?`,
      )
    )
      return;
    try {
      await api.del(`/api/trades/${t.id}`);
      setSuccess("Trade deleted.");
      await refreshAll();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not reach the server.",
      );
    }
  }

  if (trades.loading || accounts.loading || assets.loading)
    return <Spinner label="Loading trades…" />;
  if (trades.error) return <ErrorPage message={trades.error} />;
  if (accounts.error) return <ErrorPage message={accounts.error} />;
  if (assets.error) return <ErrorPage message={assets.error} />;

  const form = (showForm || editing) && (
    <div className="card">
      <h2>{editing ? "Edit trade" : "New trade"}</h2>
      <form className="inline-form" onSubmit={onSubmit}>
        <Field label="Side">
          <select name="side" defaultValue={editing?.side ?? "BUY"}>
            <option value="BUY">Buy</option>
            <option value="SELL">Sell</option>
          </select>
        </Field>
        <Field label="Account">
          <select name="accountId" defaultValue={editing?.account.id ?? ""} required>
            <option value="" disabled>
              Choose…
            </option>
            {accounts.data!.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Asset">
          <AssetPicker assets={assets.data!} value={assetId} onChange={setAssetId} />
        </Field>
        <Field label="Quantity (fractional ok)">
          <input
            name="quantity"
            inputMode="decimal"
            placeholder="e.g. 10 or 0.5"
            defaultValue={editing?.quantity ?? ""}
            required
          />
        </Field>
        <Field label="Price per share ($)">
          <input
            name="price"
            inputMode="decimal"
            placeholder="e.g. 123.45"
            defaultValue={editing?.price ?? ""}
            required
          />
        </Field>
        <Field label="Trade date">
          <input
            name="tradeDate"
            type="date"
            defaultValue={editing?.tradeDate ?? todayLocal()}
            required
          />
        </Field>
        <Field label="Note (optional)">
          <input name="note" maxLength={500} defaultValue={editing?.note ?? ""} />
        </Field>
        <button className="btn btn-primary" type="submit">
          {editing ? "Save" : "Record"}
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            setShowForm(false);
            setEditing(null);
          }}
        >
          Cancel
        </button>
      </form>
    </div>
  );

  return (
    <>
      <div className="page-head">
        <h1>Trades</h1>
      </div>

      {success && <Banner kind="success">{success}</Banner>}
      {formError && <Banner kind="error">{formError}</Banner>}

      {form}

      <div className="card">
        {trades.data!.length === 0 ? (
          <EmptyState
            title="No trades yet."
            hint="Record a buy or sell to get started."
          />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Side</th>
                <th>Asset</th>
                <th>Account</th>
                <th className="num">Quantity</th>
                <th className="num">Price</th>
                <th>Note</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {trades.data!.map((t) => (
                <tr key={t.id}>
                  <td>{t.tradeDate}</td>
                  <td>
                    <span className={`badge badge-${t.side.toLowerCase()}`}>
                      {t.side}
                    </span>
                  </td>
                  <td>
                    <Link href={`/assets/${t.asset.id}`}>{t.asset.symbol}</Link>
                  </td>
                  <td>
                    <Link href={`/accounts/${t.account.id}`}>{t.account.name}</Link>
                  </td>
                  <td className="num">{fmtQty(t.quantity)}</td>
                  <td className="num">{fmtMoney(t.price)}</td>
                  <td className="muted">{t.note ?? ""}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setEditing(t);
                          setAssetId(t.asset.id);
                          setShowForm(true);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() => onDelete(t)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
