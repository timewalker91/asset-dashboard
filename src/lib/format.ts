const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function fmtMoney(v: string | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return usd.format(parseFloat(v));
}

export function fmtQty(v: string | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return v.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

export function fmtSignedMoney(v: string | null | undefined): string {
  if (v === null || v === undefined) return "—";
  const n = parseFloat(v);
  return `${n >= 0 ? "+" : "−"}${usd.format(Math.abs(n))}`;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "never";
  const d = new Date(iso);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
