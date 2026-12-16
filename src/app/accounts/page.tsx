"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Banner, EmptyState, ErrorPage, Field, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { fmtMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AccountDTO, TradeSide } from "@/types";

export default function AccountsPage() {
  const { data: accounts, error, loading, refetch } = useApi<AccountDTO[]>(
    "/api/accounts",
  );
  const [cashMove, setCashMove] = useState<{
    account: AccountDTO;
    side: Extract<TradeSide, "DEPOSIT" | "WITHDRAW">;
  } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (success) {
      const t = setTimeout(() => setSuccess(null), 4000);
      return () => clearTimeout(t);
    }
  }, [success]);

  async function onCashMove(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    if (!cashMove) return;
    const f = new FormData(e.currentTarget);
    const amount = String(f.get("amount")).trim();
    const note = String(f.get("note") ?? "").trim();
    const d = new Date();
    const tradeDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    try {
      await api.post("/api/trades", {
        accountId: cashMove.account.id,
        side: cashMove.side,
        quantity: amount,
        tradeDate,
        note: note || undefined,
      });
      setSuccess(
        `${cashMove.side === "DEPOSIT" ? "Deposited" : "Withdrew"} $${amount} ${cashMove.side === "DEPOSIT" ? "to" : "from"} "${cashMove.account.name}".`,
      );
      setCashMove(null);
      await refetch();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not reach the server.",
      );
    }
  }

  async function onDelete(a: AccountDTO) {
    setFormError(null);
    const trades = a.tradeCount === 1 ? "1 trade" : `${a.tradeCount} trades`;
    if (
      !confirm(
        `Delete account "${a.name}"? Its ${trades} will be deleted too, and your balances will be recalculated.`,
      )
    )
      return;
    try {
      await api.del(`/api/accounts/${a.id}`);
      setSuccess(`Account "${a.name}" deleted.`);
      await refetch();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not reach the server.",
      );
    }
  }

  if (loading) return <Spinner label="Loading accounts…" />;
  if (error) return <ErrorPage message={error} />;

  return (
    <>
      <div className="page-head">
        <h1>Accounts</h1>
        <button className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>
          {showForm ? "Close" : "Add account"}
        </button>
      </div>

      {success && <Banner kind="success">{success}</Banner>}
      {formError && <Banner kind="error">{formError}</Banner>}

      {showForm && (
        <div className="card">
          <h2>New account</h2>
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setFormError(null);
              const f = new FormData(e.currentTarget);
              const body = {
                name: String(f.get("name")).trim(),
                type: f.get("type"),
                cash: String(f.get("cash")).trim(),
              };
              try {
                await api.post("/api/accounts", body);
                setSuccess(`Account "${body.name}" created.`);
                setShowForm(false);
                await refetch();
              } catch (err) {
                setFormError(
                  err instanceof ApiError
                    ? err.message
                    : "Could not reach the server.",
                );
              }
            }}
          >
            <Field label="Name">
              <input name="name" required maxLength={80} />
            </Field>
            <Field label="Type">
              <select name="type" defaultValue="BROKERAGE">
                <option value="BROKERAGE">Brokerage</option>
                <option value="IRA">IRA</option>
              </select>
            </Field>
            <Field label="Cash balance ($)">
              <input name="cash" inputMode="decimal" placeholder="0.00" />
            </Field>
            <button className="btn btn-primary" type="submit">
              Create
            </button>
            <button
              className="btn"
              type="button"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </button>
          </form>
        </div>
      )}

      {cashMove && (
        <div className="card">
          <h2>
            {cashMove.side === "DEPOSIT" ? "Deposit to" : "Withdraw from"}{" "}
            {`"${cashMove.account.name}"`}
          </h2>
          <form className="inline-form" onSubmit={onCashMove}>
            <Field label="Amount ($)">
              <input
                name="amount"
                inputMode="decimal"
                placeholder="e.g. 500.00"
                required
                autoFocus
              />
            </Field>
            <Field label="Note (optional)">
              <input name="note" maxLength={500} placeholder="e.g. paycheck" />
            </Field>
            <button className="btn btn-primary" type="submit">
              {cashMove.side === "DEPOSIT" ? "Deposit" : "Withdraw"}
            </button>
            <button
              className="btn"
              type="button"
              onClick={() => setCashMove(null)}
            >
              Cancel
            </button>
          </form>
        </div>
      )}

      <div className="card">
        {accounts!.length === 0 ? (
          <EmptyState
            title="No accounts yet."
            hint="Add a brokerage or IRA account to start recording trades."
          />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th className="num">Cash</th>
                <th className="num">Position Value</th>
                <th className="num">Market Value</th>
                <th className="num">Trades</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {accounts!.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/accounts/${a.id}`}>{a.name}</Link>
                  </td>
                  <td>
                    <span className="badge badge-type">{a.type}</span>
                  </td>
                  <td className="num">{fmtMoney(a.cash)}</td>
                  <td className="num">{fmtMoney(a.positionsValue)}</td>
                  <td className="num">{fmtMoney(a.marketValue)}</td>
                  <td className="num">{a.tradeCount}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setCashMove({ account: a, side: "DEPOSIT" });
                          setFormError(null);
                        }}
                      >
                        Deposit
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setCashMove({ account: a, side: "WITHDRAW" });
                          setFormError(null);
                        }}
                      >
                        Withdraw
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() => onDelete(a)}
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
