"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Banner, EmptyState, ErrorPage, Spinner } from "@/components/ui";
import { TradeForm } from "@/components/trade-form";
import { fmtDateTime, fmtMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AccountDTO, AssetDTO } from "@/types";

export default function AssetsPage() {
  const {
    data: assets,
    error,
    loading,
    refetch,
  } = useApi<AssetDTO[]>("/api/assets");
  const accounts = useApi<AccountDTO[]>("/api/accounts");
  const [selling, setSelling] = useState<AssetDTO | null>(null);
  const [filter, setFilter] = useState("");
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (success) {
      const t = setTimeout(() => setSuccess(null), 4000);
      return () => clearTimeout(t);
    }
  }, [success]);

  if (loading) return <Spinner label="Loading assets…" />;
  if (error) return <ErrorPage message={error} />;

  const q = filter.trim().toLowerCase();
  const filtered = q
    ? assets!.filter(
        (a) =>
          a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q),
      )
    : assets!;

  return (
    <>
      <div className="page-head">
        <h1>Assets</h1>
      </div>

      {success && <Banner kind="success">{success}</Banner>}

      {selling && accounts.data && (
        <TradeForm
          assets={assets!}
          accounts={accounts.data}
          initialSide="SELL"
          initialAssetId={selling.id}
          onSuccess={(msg) => {
            setSuccess(msg);
            setSelling(null);
            refetch();
          }}
          onCancel={() => setSelling(null)}
        />
      )}

      <div className="card">
        <div style={{ marginBottom: 12 }}>
          <input
            type="search"
            placeholder="Search assets by symbol or name…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter assets"
            style={{ width: "100%", maxWidth: 360 }}
          />
          {q && (
            <p className="muted" style={{ margin: "6px 0 0", fontSize: 13 }}>
              Showing {filtered.length} of {assets!.length} assets.
            </p>
          )}
        </div>
        {filtered.length === 0 ? (
          <EmptyState
            title={q ? "No assets match your search." : "No assets yet."}
            hint={
              q
                ? "Try fewer letters — the list matches symbols and names containing them."
                : "Assets come from the built-in catalog."
            }
          />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Symbol</th>
                <th>Name</th>
                <th className="num">Price</th>
                <th className="num">Price as of</th>
                <th className="num">Trades</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/assets/${a.id}`}>{a.symbol}</Link>
                  </td>
                  <td>{a.name}</td>
                  <td className="num">{fmtMoney(a.price)}</td>
                  <td className="num muted">{fmtDateTime(a.priceAsOf)}</td>
                  <td className="num">{a.tradeCount}</td>
                  <td>
                    <button
                      className="btn btn-sm"
                      onClick={() => setSelling(a)}
                    >
                      Sell
                    </button>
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
