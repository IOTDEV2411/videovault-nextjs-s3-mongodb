import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-6 py-20 text-center">
      <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 font-mono text-xs font-semibold text-violet-300">
        404 · Recurso no encontrado
      </span>
      <h1 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-4xl">
        No encontramos el vídeo o la página solicitada
      </h1>
      <p className="mt-3 text-sm text-slate-400 sm:text-base">
        Es posible que el enlace haya caducado, el vídeo haya sido eliminado o
        el identificador no sea válido.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/50 transition hover:from-violet-500 hover:to-indigo-500"
        >
          Volver al inicio
        </Link>
        <Link
          href="/buscar"
          className="rounded-xl border border-[#262645] bg-[#0d0d1a] px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-violet-500/40 hover:bg-[#141428]"
        >
          Explorar catálogo
        </Link>
      </div>
    </main>
  );
}
