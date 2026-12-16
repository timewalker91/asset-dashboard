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
  const [filter, setFilter] = useState("");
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
      await api.patch(`/api/assets/${editing!.id}`, body);
      setSuccess(`${body.symbol.toUpperCase()} saved.`);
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
    const trades =
      a.tradeCount === 1 ? "1 trade" : `${a.tradeCount} trades`;
    if (
      !confirm(
        `Delete ${a.symbol} (${a.name})? Its ${trades} will be deleted too, and your balances will be recalculated.`,
      )
    )
      return;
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
      {formError && <Banner kind="error">{formError}</Banner>}

      {editing && (
        <div className="card">
          <h2>Edit {editing.symbol}</h2>
          <form className="inline-form" onSubmit={onSubmit}>
            <Field label="Symbol">
              <input
                name="symbol"
                required
                maxLength={15}
                defaultValue={editing.symbol}
              />
            </Field>
            <Field label="Name">
              <input
                name="name"
                required
                maxLength={120}
                defaultValue={editing.name}
              />
            </Field>
            <Field label="Current price ($) — optional">
              <input
                name="price"
                inputMode="decimal"
                placeholder="e.g. 123.45"
                defaultValue={editing.price ?? ""}
              />
            </Field>
            <button className="btn btn-primary" type="submit">
              Save
            </button>
            <button
              className="btn"
              type="button"
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
          </form>
        </div>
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
                    <div className="row-actions">
                      <button
                        className="btn btn-sm"
                        onClick={() => setEditing(a)}
                      >
                        Edit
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
