"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AssetDTO } from "@/types";

interface AssetPickerProps {
  assets: AssetDTO[];
  value: string | null;
  onChange: (id: string | null) => void;
}

export function AssetPicker({ assets, value, onChange }: AssetPickerProps) {
  const selected = assets.find((a) => a.id === value) ?? null;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (q === "") return [];
    const starts: AssetDTO[] = [];
    const contains: AssetDTO[] = [];
    const nameHit: AssetDTO[] = [];
    for (const a of assets) {
      const s = a.symbol.toLowerCase();
      if (s.startsWith(q)) starts.push(a);
      else if (s.includes(q)) contains.push(a);
      else if (a.name.toLowerCase().includes(q)) nameHit.push(a);
    }
    return [...starts, ...contains, ...nameHit].slice(0, 30);
  }, [assets, q]);

  return (
    <div ref={boxRef} style={{ position: "relative", minWidth: 220 }}>
      <input
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls="asset-picker-list"
        aria-label="Asset search"
        placeholder={selected ? selected.symbol : "Search symbol…"}
        value={open ? query : (selected?.symbol ?? "")}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        style={{ width: "100%" }}
      />
      <input type="hidden" name="assetId" value={value ?? ""} required />
      {open && (
        <ul
          id="asset-picker-list"
          className="asset-picker-list"
          style={{
            position: "absolute",
            zIndex: 10,
            top: "100%",
            left: 0,
            right: 0,
            margin: "2px 0 0",
            padding: "4px 0",
            listStyle: "none",
            background: "var(--bg, #fff)",
            border: "1px solid #ccc",
            borderRadius: 6,
            maxHeight: 280,
            overflowY: "auto",
            boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
          }}
        >
          {q === "" ? (
            <li style={{ padding: "6px 12px", color: "#667" }}>
              Type to search {assets.length} assets…
            </li>
          ) : matches.length === 0 ? (
            <li style={{ padding: "6px 12px", color: "#667" }}>
              No assets match “{query.trim()}”.
            </li>
          ) : (
            matches.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(a.id);
                    setOpen(false);
                    setQuery("");
                  }}
                  style={{
                    display: "flex",
                    width: "100%",
                    gap: 8,
                    padding: "6px 12px",
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  <strong>{a.symbol}</strong>
                  <span style={{ color: "#667", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {a.name}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
