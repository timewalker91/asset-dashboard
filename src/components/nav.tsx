"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "Dashboard" },
  { href: "/accounts", label: "Accounts" },
  { href: "/assets", label: "Assets" },
  { href: "/trades", label: "History" },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav className="site-nav">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          className={
            pathname === it.href ||
            (it.href !== "/" && pathname.startsWith(it.href))
              ? "active"
              : ""
          }
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
