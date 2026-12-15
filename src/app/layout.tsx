import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NavLinks } from "@/components/nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Asset Dashboard",
  description: "Personal portfolio: record trades, review holdings and P/L",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <span className="site-title">
            <Link href="/">Asset Dashboard</Link>
          </span>
          <Suspense fallback={null}>
            <NavLinks />
          </Suspense>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
