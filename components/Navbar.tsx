"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      router.push("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  function linkClasses(href: string): string {
    const active =
      href === "/" ? pathname === "/" : pathname.startsWith(href);
    return active
      ? "rounded-lg bg-violet-500/15 px-3 py-1.5 text-sm font-medium text-violet-200 ring-1 ring-inset ring-violet-500/30"
      : "rounded-lg px-3 py-1.5 text-sm font-medium text-slate-300 transition hover:bg-white/5 hover:text-white";
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#1e1e36] bg-[#07070f]/90 backdrop-blur-md">
      <nav
        aria-label="Navegación principal"
        className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6"
      >
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-base font-bold tracking-tight text-white transition hover:opacity-90"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-indigo-600 shadow-lg shadow-violet-950/60">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-4 w-4 fill-white"
              >
                <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11-6.86a1 1 0 0 0 0-1.7l-11-6.86A1 1 0 0 0 8 5.14Z" />
              </svg>
            </span>
            <span>VideoVault</span>
          </Link>

          <Link href="/buscar" className={linkClasses("/buscar")}>
            Buscar
          </Link>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {loading ? (
            <div
              aria-label="Cargando sesión"
              className="h-8 w-36 animate-pulse rounded-lg bg-[#141428]"
            />
          ) : user ? (
            <>
              <Link href="/dashboard" className={linkClasses("/dashboard")}>
                Dashboard
              </Link>
              <Link
                href="/subir"
                className="rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-md shadow-violet-950/50 transition hover:from-violet-500 hover:to-indigo-500"
              >
                + Subir
              </Link>
              <span
                title={user.email}
                className="hidden max-w-[140px] truncate rounded-lg border border-[#242442] bg-[#0d0d1a] px-2.5 py-1 text-xs font-medium text-slate-300 md:inline-block"
              >
                {user.name}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="rounded-lg border border-[#262645] px-3 py-1.5 text-sm font-medium text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-50"
              >
                {loggingOut ? "Saliendo..." : "Salir"}
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className={linkClasses("/login")}>
                Entrar
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-md shadow-violet-950/50 transition hover:from-violet-500 hover:to-indigo-500"
              >
                Registro
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
