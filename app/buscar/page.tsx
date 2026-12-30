import { Suspense } from "react";
import { SearchCatalog } from "@/components/SearchCatalog";

function CatalogSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-36 animate-pulse rounded-2xl border border-[#22223d] bg-[#0d0d1a]" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="h-72 animate-pulse rounded-2xl border border-[#1f1f38] bg-[#0d0d1a]"
          />
        ))}
      </div>
    </div>
  );
}

export default function BuscarPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-white">
          Explorar y buscar vídeos
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          Busca por texto en nombre, descripción, etiquetas o pares clave-valor
          de metadatos.
        </p>
      </div>

      <Suspense fallback={<CatalogSkeleton />}>
        <SearchCatalog />
      </Suspense>
    </main>
  );
}
