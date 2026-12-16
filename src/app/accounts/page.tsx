"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Banner, EmptyState, ErrorPage, Field, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { fmtMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AccountDTO } from "@/types";

export default function AccountsPage() {
  const { data: accounts, error, loading, refetch } = useApi<AccountDTO[]>(
    "/api/accounts",
  );
  const [editing, setEditing] = useState<AccountDTO | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (success) {
      const t = setTimeout(() => setSuccess(null), 4000);
      return () => clearTimeout(t);
    }
  }, [success]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const f = new FormData(e.currentTarget);
    const body = {
      name: String(f.get("name")).trim(),
      type: f.get("type"),
      cash: String(f.get("cash")).trim(),
    };
    try {
      if (editing) {
        await api.patch(`/api/accounts/${editing.id}`, body);
        setSuccess(`Account "${body.name}" saved.`);
      } else {
        await api.post("/api/accounts", body);
        setSuccess(`Account "${body.name}" created.`);
      }
      setShowForm(false);
      setEditing(null);
      await refetch();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not reach the server.",
      );
    }
  }

  async function onDelete(a: AccountDTO) {
    setFormError(null);
    if (!confirm(`Delete account "${a.name}"?`)) return;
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
        <button
          className="btn btn-primary"
          onClick={() => {
            setEditing(null);
            setShowForm((v) => !v);
          }}
        >
          {showForm && !editing ? "Close" : "Add account"}
        </button>
      </div>

      {success && <Banner kind="success">{success}</Banner>}
      {formError && <Banner kind="error">{formError}</Banner>}

      {(showForm || editing) && (
        <div className="card">
          <h2>{editing ? `Edit "${editing.name}"` : "New account"}</h2>
          <form className="inline-form" onSubmit={onSubmit}>
            <Field label="Name">
              <input
                name="name"
                required
                maxLength={80}
                defaultValue={editing?.name ?? ""}
              />
            </Field>
            <Field label="Type">
              <select name="type" defaultValue={editing?.type ?? "BROKERAGE"}>
                <option value="BROKERAGE">Brokerage</option>
                <option value="IRA">IRA</option>
              </select>
            </Field>
            <Field label="Cash balance ($)">
              <input
                name="cash"
                inputMode="decimal"
                placeholder="0.00"
                defaultValue={editing?.cash ?? ""}
              />
            </Field>
            <button className="btn btn-primary" type="submit">
              {editing ? "Save" : "Create"}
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
                          setEditing(a);
                          setShowForm(true);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() => onDelete(a)}
                        disabled={a.tradeCount > 0}
                        title={
                          a.tradeCount > 0
                            ? "This account has trades and can't be deleted."
                            : undefined
                        }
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
