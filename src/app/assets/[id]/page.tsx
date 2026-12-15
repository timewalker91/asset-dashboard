"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { Banner, EmptyState, ErrorPage, Field, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { fmtDateTime, fmtMoney, fmtQty, fmtSignedMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AssetDetailDTO } from "@/types";

function AssetDetailView() {
  const params = useParams<{ id: string }>();
  const {
    data,
    error,
    loading,
    refetch,
  } = useApi<AssetDetailDTO>(`/api/assets/${params.id}`);
  const [success, setSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (success) {
      const t = setTimeout(() => setSuccess(null), 4000);
      return () => clearTimeout(t);
    }
  }, [success]);

  async function onPriceSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const price = String(new FormData(e.currentTarget).get("price")).trim();
    try {
      await api.patch(`/api/assets/${params.id}`, { price });
      setSuccess("Price saved.");
      await refetch();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not reach the server.",
      );
    }
  }

  if (loading) return <Spinner label="Loading asset…" />;
  if (error) return <ErrorPage message={error} />;
  if (!data) return <EmptyState title="Nothing to show." />;

  const { asset, holdings, totals, trades } = data;

  return (
    <>
      <div className="page-head">
        <h1>
          {asset.symbol} <span className="muted" style={{ fontSize: 18 }}>{asset.name}</span>
        </h1>
        <Link href="/assets">← All assets</Link>
      </div>

      {success && <Banner kind="success">{success}</Banner>}
      {formError && <Banner kind="error">{formError}</Banner>}

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Current price</div>
          <div className="stat-value">{fmtMoney(asset.price)}</div>
          <div className="muted" style={{ fontSize: 12 }}>
            as of {fmtDateTime(asset.priceAsOf)}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Total quantity</div>
          <div className="stat-value">{fmtQty(totals.quantity)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Value</div>
          <div className="stat-value">{fmtMoney(totals.value)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Unrealized P/L</div>
          <div className={`stat-value ${(totals.unrealized ?? "0").startsWith("-") ? "neg" : "pos"}`}>
            {fmtSignedMoney(totals.unrealized)}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Realized P/L</div>
          <div className={`stat-value ${totals.realized.startsWith("-") ? "neg" : "pos"}`}>
            {fmtSignedMoney(totals.realized)}
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Set price by hand</h2>
        <form className="inline-form" onSubmit={onPriceSave}>
          <Field label="Price ($)">
            <input
              name="price"
              inputMode="decimal"
              defaultValue={asset.price ?? ""}
              placeholder="e.g. 123.45"
              required
            />
          </Field>
          <button className="btn btn-primary" type="submit">
            Save price
          </button>
          <span className="muted">
            Or use Refresh prices on the dashboard to fetch quotes.
          </span>
        </form>
      </div>

      <div className="card">
        <h2>Holdings by account</h2>
        {holdings.length === 0 ? (
          <EmptyState title="No trades in any account yet." />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th className="num">Quantity</th>
                <th className="num">Avg cost</th>
                <th className="num">Cost basis</th>
                <th className="num">Value</th>
                <th className="num">Unrealized P/L</th>
                <th className="num">Realized P/L</th>
              </tr>
            </thead>
            <tbody>
              {holdings.map((h) => (
                <tr key={h.accountId}>
                  <td>
                    <Link href={`/accounts/${h.accountId}`}>{h.accountName}</Link>
                  </td>
                  <td className="num">{fmtQty(h.quantity)}</td>
                  <td className="num">{fmtMoney(h.avgCost)}</td>
                  <td className="num">{fmtMoney(h.costBasis)}</td>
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
        <h2>Trade history ({trades.length})</h2>
        {trades.length === 0 ? (
          <EmptyState title="No trades for this asset yet." />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Side</th>
                <th>Account</th>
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
                    <Link href={`/accounts/${t.account.id}`}>{t.account.name}</Link>
                  </td>
                  <td className="num">{fmtQty(t.quantity)}</td>
                  <td className="num">{fmtMoney(t.price)}</td>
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

export default function AssetDetailPage() {
  return (
    <Suspense fallback=<Spinner label="Loading…" />>
      <AssetDetailView />
    </Suspense>
  );
}
