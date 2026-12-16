"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { Banner, EmptyState, ErrorPage, Field, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { fmtMoney, fmtQty, fmtSignedMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AccountDetailDTO } from "@/types";

function AccountDetailView() {
  const params = useParams<{ id: string }>();
  const {
    data,
    error,
    loading,
    refetch,
  } = useApi<AccountDetailDTO>(`/api/accounts/${params.id}`);
  const [success, setSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [editingCash, setEditingCash] = useState(false);

  useEffect(() => {
    if (success) {
      const t = setTimeout(() => setSuccess(null), 4000);
      return () => clearTimeout(t);
    }
  }, [success]);

  async function onCashSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const cash = new FormData(e.currentTarget).get("cash");
    try {
      await api.patch(`/api/accounts/${params.id}`, { cash: String(cash) });
      setSuccess("Cash balance saved.");
      setEditingCash(false);
      await refetch();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not reach the server.",
      );
    }
  }

  if (loading) return <Spinner label="Loading account…" />;
  if (error) return <ErrorPage message={error} />;
  if (!data) return <EmptyState title="Nothing to show." />;

  const { account, holdings, trades } = data;

  return (
    <>
      <div className="page-head">
        <h1>
          {account.name} <span className="badge badge-type">{account.type}</span>
        </h1>
        <Link href="/accounts">← All accounts</Link>
      </div>

      {success && <Banner kind="success">{success}</Banner>}
      {formError && <Banner kind="error">{formError}</Banner>}

      <div className="card">
        <h2>Cash balance</h2>
        {editingCash ? (
          <form className="inline-form" onSubmit={onCashSave}>
            <Field label="Cash ($)">
              <input
                name="cash"
                inputMode="decimal"
                defaultValue={account.cash}
                required
              />
            </Field>
            <button className="btn btn-primary" type="submit">
              Save
            </button>
            <button className="btn" type="button" onClick={() => setEditingCash(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <p style={{ margin: 0, display: "flex", gap: 12, alignItems: "center" }}>
            <strong style={{ fontSize: 20 }}>{fmtMoney(account.cash)}</strong>
            <button className="btn btn-sm" onClick={() => setEditingCash(true)}>
              Edit
            </button>
            <span className="muted">Entered by hand — trades don&apos;t change it.</span>
          </p>
        )}
      </div>

      <div className="card">
        <h2>Holdings</h2>
        {holdings.length === 0 ? (
          <EmptyState title="No holdings yet." hint="Record trades on the Trades page." />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Symbol</th>
                <th className="num">Quantity</th>
                <th className="num">Avg cost</th>
                <th className="num">Price</th>
                <th className="num">Value</th>
                <th className="num">Unrealized P/L</th>
                <th className="num">Realized P/L</th>
              </tr>
            </thead>
            <tbody>
              {holdings.map((h) => (
                <tr key={h.assetId}>
                  <td>
                    <Link href={`/assets/${h.assetId}`}>{h.symbol}</Link>
                    <span className="muted"> · {h.assetName}</span>
                  </td>
                  <td className="num">{fmtQty(h.quantity)}</td>
                  <td className="num">{fmtMoney(h.avgCost)}</td>
                  <td className="num">{fmtMoney(h.price)}</td>
                  <td className="num">{fmtMoney(h.value)}</td>
                  <td className={`num ${(h.unrealized ?? "0").startsWith("-") ? "neg" : "pos"}`}>
                    {fmtSignedMoney(h.unrealized)}
                  </td>
                  <td className={`num ${h.realized.startsWith("-") ? "neg" : "pos"}`}>
                    {fmtSignedMoney(h.realized)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2>Trades ({trades.length})</h2>
        {trades.length === 0 ? (
          <EmptyState title="No trades in this account yet." />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Side</th>
                <th>Asset</th>
                <th className="num">Quantity</th>
                <th className="num">Price</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.id}>
                  <td>{t.tradeDate}</td>
                  <td>
                    <span className={`badge badge-${t.side.toLowerCase()}`}>
                      {t.side}
                    </span>
                  </td>
                  <td>
                    {t.asset ? (
                      <Link href={`/assets/${t.asset.id}`}>{t.asset.symbol}</Link>
                    ) : (
                      <span className="muted">Cash</span>
                    )}
                  </td>
                  <td className="num">
                    {t.asset ? fmtQty(t.quantity) : fmtMoney(t.quantity)}
                  </td>
                  <td className="num">
                    {t.asset ? (
                      fmtMoney(t.price)
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="muted">{t.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

export default function AccountDetailPage() {
  return (
    <Suspense fallback=<Spinner label="Loading…" />>
      <AccountDetailView />
    </Suspense>
  );
}
