"use client";

import Link from "next/link";
import { EmptyState, ErrorPage, Spinner } from "@/components/ui";
import { fmtMoney, fmtQty } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { TradeDTO } from "@/types";

export default function HistoryPage() {
  const { data: trades, error, loading } = useApi<TradeDTO[]>("/api/trades");

  if (loading) return <Spinner label="Loading history…" />;
  if (error) return <ErrorPage message={error} />;

  return (
    <>
      <div className="page-head">
        <h1>History</h1>
      </div>

      <div className="card">
        {trades!.length === 0 ? (
          <EmptyState
            title="No history yet."
            hint="Trades, deposits and withdrawals will appear here."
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
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {trades!.map((t) => (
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
