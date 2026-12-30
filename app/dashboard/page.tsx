import { DashboardClient } from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default function DashboardPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-200">
          Panel personal · Agregación $group
        </span>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-white">
          Dashboard de uso
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          Resumen de tus vídeos, espacio ocupado en RustFS S3 y etiquetas más
          frecuentes.
        </p>
      </div>

      <DashboardClient />
    </main>
  );
}
