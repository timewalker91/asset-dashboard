"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { Banner, EmptyState, ErrorPage, Field, Spinner } from "@/components/ui";
import { TradeForm } from "@/components/trade-form";
import { api, ApiError } from "@/lib/api";
import { fmtMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AccountDTO, AssetDTO } from "@/types";

export default function AccountsPage() {
  const { data: accounts, error, loading, refetch } = useApi<AccountDTO[]>(
    "/api/accounts",
  );
  const assets = useApi<AssetDTO[]>("/api/assets");
  const [showForm, setShowForm] = useState(false);
  const [recordFor, setRecordFor] = useState<AccountDTO | null>(null);
  const [recordLoop, setRecordLoop] = useState(false);
  const [formNonce, setFormNonce] = useState(0);
  const [cashMove, setCashMove] = useState<{
    account: AccountDTO;
    side: "DEPOSIT" | "WITHDRAW";
  } | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function onCashMove(
    e: FormEvent<HTMLFormElement>,
    account: AccountDTO,
    side: "DEPOSIT" | "WITHDRAW",
  ) {
    e.preventDefault();
    setFormError(null);
    const f = new FormData(e.currentTarget);
    const amount = String(f.get("amount")).trim();
    const note = String(f.get("note") ?? "").trim();
    const d = new Date();
    const tradeDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    try {
      await api.post("/api/trades", {
        accountId: account.id,
        side,
        quantity: amount,
        tradeDate,
        note: note || undefined,
      });
      setSuccess(
        `${side === "DEPOSIT" ? "Deposited" : "Withdrew"} $${amount} ${side === "DEPOSIT" ? "to" : "from"} ${account.name}.`,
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
        <button className="btn btn-primary" onClick={() => setShowForm(true)}>
          Add Account
        </button>
      </div>

      {success && <Banner kind="success" onClose={() => setSuccess(null)}>{success}</Banner>}
      {formError && <Banner kind="error" onClose={() => setFormError(null)}>{formError}</Banner>}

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
                cash: String(f.get("marketValue")).trim(),
              };
              try {
                const created = await api.post<AccountDTO>("/api/accounts", body);
                setSuccess(`Account "${created.name}" added.`);
                setShowForm(false);
                await refetch();
                if (confirm(`Record trades in "${created.name}" now?`)) {
                  setRecordLoop(true);
                  setRecordFor(created);
                }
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
            <Field label="Market Value ($)">
              <input
                name="marketValue"
                inputMode="decimal"
                placeholder="0.00"
              />
            </Field>
            <button className="btn btn-primary" type="submit">
              Add
            </button>
          </form>
        </div>
      )}

      {recordFor && assets.data && (
        <TradeForm
          key={formNonce}
          assets={assets.data}
          accounts={[recordFor]}
          initialAccountId={recordFor.id}
          lockAccount
          onSuccess={(msg) => {
            setSuccess(msg);
            refetch();
            if (
              recordLoop &&
              recordFor &&
              confirm(`Record another asset in "${recordFor.name}"?`)
            ) {
              setFormNonce((n) => n + 1);
            } else {
              setRecordFor(null);
              setRecordLoop(false);
            }
          }}
          onCancel={() => {
            setRecordFor(null);
            setRecordLoop(false);
          }}
        />
      )}

      {cashMove && (
        <div className="card">
          <h2>
            {cashMove.side === "DEPOSIT" ? "Deposit to" : "Withdraw from"}{" "}
            {`"${cashMove.account.name}"`}
          </h2>
          <form
            className="inline-form"
            onSubmit={(e) => onCashMove(e, cashMove.account, cashMove.side)}
          >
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
                          setRecordLoop(false);
                          setRecordFor(a);
                        }}
                      >
                        Record
                      </button>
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
