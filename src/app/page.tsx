"use client";

import Link from "next/link";
import { useState } from "react";
import { Banner, EmptyState, ErrorPage, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { fmtMoney, fmtQty, fmtSignedMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { DashboardDTO, PriceRefreshResult } from "@/types";

const COLORS = [
  "#2456d6",
  "#0e7a3d",
  "#b3541e",
  "#7a3dd6",
  "#1e9db3",
  "#d6b324",
  "#d61e7a",
  "#6b7684",
];

export default function DashboardPage() {
  const { data, error, loading, refetch } = useApi<DashboardDTO>(
    "/api/dashboard",
  );
  const [refreshing, setRefreshing] = useState(false);
  const [refreshResult, setRefreshResult] = useState<
    { ok: boolean; message: string } | null
  >(null);

  async function refreshPrices() {
    setRefreshing(true);
    setRefreshResult(null);
    try {
      const r = await api.post<PriceRefreshResult>("/api/prices/refresh", {});
      const fails =
        r.failed.length > 5
          ? `${r.failed.slice(0, 5).map((f) => `${f.symbol}: ${f.reason}`).join("; ")}, and ${r.failed.length - 5} more…`
          : r.failed.map((f) => `${f.symbol}: ${f.reason}`).join("; ");
      setRefreshResult({
        ok: r.failed.length === 0,
        message: r.message + (fails ? ` (${fails})` : ""),
      });
      await refetch();
    } catch (e) {
      setRefreshResult({
        ok: false,
        message:
          e instanceof ApiError ? e.message : "Could not reach the server.",
      });
    } finally {
      setRefreshing(false);
    }
  }

  if (loading) return <Spinner label="Loading dashboard…" />;
  if (error) return <ErrorPage message={error} />;
  if (!data) return <EmptyState title="Nothing to show yet." />;

  const { totals, allocation, recentTrades } = data;
  const known = allocation.filter((a) => a.pct !== null);
  const unknown = allocation.filter((a) => a.pct === null);

  return (
    <>
      <div className="page-head">
        <h1>Dashboard</h1>
        <div className="row-actions">
          <Link href="/trades?record=1" className="btn btn-primary">
            Record trade
          </Link>
          <button
            className="btn btn-primary"
            onClick={refreshPrices}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing…" : "Refresh prices"}
          </button>
        </div>
      </div>

      {refreshResult && (
        <Banner kind={refreshResult.ok ? "success" : "error"}>
          {refreshResult.message}
        </Banner>
      )}
      {totals.unknownPriceCount > 0 && (
        <Banner kind="info">
          {totals.unknownPriceCount} asset
          {totals.unknownPriceCount === 1 ? " has" : "s have"} no price yet —
          set one by hand on the Assets page or use Refresh prices. These
          holdings are not counted in the totals below.
        </Banner>
      )}

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Total value</div>
          <div className="stat-value">{fmtMoney(totals.totalValue)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Cash</div>
          <div className="stat-value">{fmtMoney(totals.cash)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Positions</div>
          <div className="stat-value">{fmtMoney(totals.positionsValue)}</div>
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
        <h2>Allocation</h2>
        <div className="alloc-bar">
          {known.map((a, i) => (
            <div
              key={a.key}
              className="alloc-seg"
              style={{
                width: `${a.pct}%`,
                background: a.kind === "cash" ? "#9aa6b5" : COLORS[i % COLORS.length],
              }}
              title={`${a.label} ${a.pct}%`}
            />
          ))}
        </div>
        <div className="alloc-legend">
          {allocation.map((a, i) => (
            <div className="alloc-row" key={a.key}>
              <span
                className="alloc-dot"
                style={{
                  background: a.kind === "cash" ? "#9aa6b5" : COLORS[i % COLORS.length],
                }}
              />
              <span>{a.label}</span>
              <span className="alloc-pct">
                {a.pct !== null ? `${a.pct}%` : "no price yet"}
              </span>
            </div>
          ))}
        </div>
        {unknown.length > 0 && (
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
            Not in the bar (no price yet): {unknown.map((u) => u.label).join(", ")}
          </p>
        )}
      </div>

      <div className="card">
        <h2>Recent trades</h2>
        {recentTrades.length === 0 ? (
          <EmptyState
            title="No trades yet."
            hint="Record your first trade on the Trades page."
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
              </tr>
            </thead>
            <tbody>
              {recentTrades.map((t) => (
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
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
