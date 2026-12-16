"use client";

import Link from "next/link";
import { useState } from "react";
import { Banner, EmptyState, ErrorPage, Spinner } from "@/components/ui";
import { TradeForm } from "@/components/trade-form";
import { api, ApiError } from "@/lib/api";
import { fmtMoney, fmtQty, fmtSignedMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AccountDTO, AssetDTO, DashboardDTO, PriceRefreshResult } from "@/types";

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

type StatKey = "total" | "cash" | "positions" | "unrealized" | "realized";

const STAT_LABELS: Record<StatKey, string> = {
  total: "Total value",
  cash: "Cash",
  positions: "Positions",
  unrealized: "Unrealized P/L",
  realized: "Realized P/L",
};

export default function DashboardPage() {
  const { data, error, loading, refetch } = useApi<DashboardDTO>(
    "/api/dashboard",
  );
  const accounts = useApi<AccountDTO[]>("/api/accounts");
  const assets = useApi<AssetDTO[]>("/api/assets");

  const [refreshing, setRefreshing] = useState(false);
  const [refreshResult, setRefreshResult] = useState<
    { ok: boolean; message: string } | null
  >(null);
  const [openStat, setOpenStat] = useState<StatKey | null>(null);
  const [showTradeForm, setShowTradeForm] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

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

  const statValues: Record<StatKey, { value: string | null; cls?: string }> = {
    total: { value: totals.totalValue },
    cash: { value: totals.cash },
    positions: { value: totals.positionsValue },
    unrealized: {
      value: totals.unrealized,
      cls: (totals.unrealized ?? "0").startsWith("-") ? "neg" : "pos",
    },
    realized: {
      value: totals.realized,
      cls: totals.realized.startsWith("-") ? "neg" : "pos",
    },
  };
  const accountValue = (a: AccountDTO, stat: StatKey): string | null => {
    switch (stat) {
      case "total":
        return a.marketValue;
      case "cash":
        return a.cash;
      case "positions":
        return a.positionsValue;
      case "unrealized":
        return a.unrealized;
      case "realized":
        return a.realized;
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>Dashboard</h1>
        <div className="row-actions">
          <button
            className="btn btn-primary"
            onClick={() => {
              setShowTradeForm(true);
              setOpenStat(null);
            }}
            disabled={accounts.loading || assets.loading}
          >
            Record Trade
          </button>
          <button
            className="btn btn-primary"
            onClick={refreshPrices}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing…" : "Refresh Prices"}
          </button>
        </div>
      </div>

      {success && <Banner kind="success" onClose={() => setSuccess(null)}>{success}</Banner>}
      {refreshResult && (
        <Banner
          kind={refreshResult.ok ? "success" : "error"}
          onClose={() => setRefreshResult(null)}
        >
          {refreshResult.message}
        </Banner>
      )}
      {totals.unknownPriceCount > 0 && (
        <Banner kind="info">
          {totals.unknownPriceCount} asset
          {totals.unknownPriceCount === 1 ? " has" : "s have"} no price yet —
          set one by hand on the asset&apos;s page or use Refresh Prices. These
          holdings are not counted in the totals below.
        </Banner>
      )}

      {showTradeForm && accounts.data && assets.data && (
        <TradeForm
          accounts={accounts.data}
          assets={assets.data}
          onSuccess={(msg) => {
            setSuccess(msg);
            setShowTradeForm(false);
            refetch();
            accounts.refetch();
            assets.refetch();
          }}
          onCancel={() => setShowTradeForm(false)}
        />
      )}

      <div className="stat-grid">
        {(Object.keys(STAT_LABELS) as StatKey[]).map((k) => (
          <button
            key={k}
            type="button"
            className={`stat stat-clickable${openStat === k ? " stat-open" : ""}`}
            onClick={() => setOpenStat(openStat === k ? null : k)}
            title={`Show ${STAT_LABELS[k].toLowerCase()} by account`}
          >
            <div className="stat-label">{STAT_LABELS[k]}</div>
            <div className={`stat-value ${statValues[k].cls ?? ""}`}>
              {k === "unrealized" || k === "realized"
                ? fmtSignedMoney(statValues[k].value)
                : fmtMoney(statValues[k].value)}
            </div>
          </button>
        ))}
      </div>

      {openStat && accounts.data && accounts.data.length > 0 && (
        <div className="card">
          <h2>
            {STAT_LABELS[openStat]} by account
            <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>
              {" "}
              — click the card again to hide
            </span>
          </h2>
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th>Type</th>
                <th className="num">{STAT_LABELS[openStat]}</th>
              </tr>
            </thead>
            <tbody>
              {accounts.data.map((a) => {
                const v = accountValue(a, openStat);
                return (
                  <tr key={a.id}>
                    <td>
                      <Link href={`/accounts/${a.id}`}>{a.name}</Link>
                    </td>
                    <td>
                      <span className="badge badge-type">{a.type}</span>
                    </td>
                    <td className="num">
                      {v === null ? (
                        <span className="muted">no price yet</span>
                      ) : openStat === "unrealized" || openStat === "realized" ? (
                        <span
                          className={v.startsWith("-") ? "neg" : "pos"}
                        >
                          {fmtSignedMoney(v)}
                        </span>
                      ) : (
                        fmtMoney(v)
                      )}
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td colSpan={2}>
                  <strong>All accounts</strong>
                </td>
                <td className="num">
                  <strong>
                    {openStat === "unrealized" || openStat === "realized"
                      ? fmtSignedMoney(statValues[openStat].value)
                      : fmtMoney(statValues[openStat].value)}
                  </strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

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
        <h2>Recent history</h2>
        {recentTrades.length === 0 ? (
          <EmptyState
            title="No history yet."
            hint="Press Add Trade to record your first buy, or deposit cash on the Accounts page."
          />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Side</th>
                <th>Asset</th>
                <th>Account</th>
                <th className="num">Quantity / Amount</th>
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
                    {t.asset ? (
                      <Link href={`/assets/${t.asset.id}`}>{t.asset.symbol}</Link>
                    ) : (
                      <span className="muted">Cash</span>
                    )}
                  </td>
                  <td>
                    <Link href={`/accounts/${t.account.id}`}>{t.account.name}</Link>
                  </td>
                  <td className="num">
                    {t.asset ? fmtQty(t.quantity) : fmtMoney(t.quantity)}
                  </td>
                  <td className="num">
                    {t.asset ? fmtMoney(t.price) : <span className="muted">—</span>}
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
