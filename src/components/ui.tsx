"use client";

import { useEffect, type ReactNode } from "react";

export function Banner({
  kind,
  children,
  onClose,
}: {
  kind: "success" | "error" | "info";
  children: ReactNode;
  onClose?: () => void;
}) {
  useEffect(() => {
    if (!onClose) return;
    const t = setTimeout(onClose, 3000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div className={`banner banner-${kind}`} role="status">
      <span className="banner-text">{children}</span>
      {onClose && (
        <button
          type="button"
          className="banner-close"
          aria-label="Dismiss"
          onClick={onClose}
        >
          ×
        </button>
      )}
    </div>
  );
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="spinner-wrap" role="status">
      <span className="spinner" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {hint ? <p className="empty-hint">{hint}</p> : null}
      {children}
    </div>
  );
}

export function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={className ? `field ${className}` : "field"}>
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

export function ErrorPage({ message }: { message: string }) {
  return (
    <div className="error-page">
      <Banner kind="error">{message}</Banner>
      <button className="btn" onClick={() => location.reload()}>
        Try again
      </button>
    </div>
  );
}
