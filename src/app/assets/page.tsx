"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Banner, EmptyState, ErrorPage, Field, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { fmtDateTime, fmtMoney } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import type { AssetDTO } from "@/types";

export default function AssetsPage() {
  const {
    data: assets,
    error,
    loading,
    refetch,
  } = useApi<AssetDTO[]>("/api/assets");
  const [editing, setEditing] = useState<AssetDTO | null>(null);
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
    const body: Record<string, string> = {
      symbol: String(f.get("symbol")).trim(),
      name: String(f.get("name")).trim(),
    };
    const price = String(f.get("price")).trim();
    if (price !== "") body.price = price;
    try {
      if (editing) {
        await api.patch(`/api/assets/${editing.id}`, body);
        setSuccess(`${body.symbol.toUpperCase()} saved.`);
      } else {
        await api.post("/api/assets", body);
        setSuccess(`${body.symbol.toUpperCase()} created.`);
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

  async function onDelete(a: AssetDTO) {
    setFormError(null);
    if (!confirm(`Delete ${a.symbol} (${a.name})?`)) return;
    try {
      await api.del(`/api/assets/${a.id}`);
      setSuccess(`${a.symbol} deleted.`);
      await refetch();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not reach the server.",
      );
    }
  }

  if (loading) return <Spinner label="Loading assets…" />;
  if (error) return <ErrorPage message={error} />;

  return (
    <>
      <div className="page-head">
        <h1>Assets</h1>
        <button
          className="btn btn-primary"
          onClick={() => {
            setEditing(null);
            setShowForm((v) => !v);
          }}
        >
          {showForm && !editing ? "Close" : "Add asset"}
        </button>
      </div>

      {success && <Banner kind="success">{success}</Banner>}
      {formError && <Banner kind="error">{formError}</Banner>}

      {(showForm || editing) && (
        <div className="card">
          <h2>{editing ? `Edit ${editing.symbol}` : "New asset"}</h2>
          <form className="inline-form" onSubmit={onSubmit}>
            <Field label="Symbol">
              <input
                name="symbol"
                required
                maxLength={15}
                placeholder="VTI"
                defaultValue={editing?.symbol ?? ""}
              />
            </Field>
            <Field label="Name">
              <input
                name="name"
                required
                maxLength={120}
                placeholder="Vanguard Total Stock Market ETF"
                defaultValue={editing?.name ?? ""}
              />
            </Field>
            <Field label="Current price ($) — optional">
              <input
                name="price"
                inputMode="decimal"
                placeholder="e.g. 123.45"
                defaultValue={editing?.price ?? ""}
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
        {assets!.length === 0 ? (
          <EmptyState
            title="No assets yet."
            hint="Add the stocks and ETFs you trade."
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
              {assets!.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/assets/${a.id}`}>{a.symbol}</Link>
                  </td>
                  <td>{a.name}</td>
                  <td className="num">{fmtMoney(a.price)}</td>
                  <td className="num muted">{fmtDateTime(a.priceAsOf)}</td>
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
                            ? "This asset has trades and can't be deleted."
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
