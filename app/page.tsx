import Link from "next/link";
import { VideoCard } from "@/components/VideoCard";
import { searchVideos } from "@/lib/db/videos";
import type { VideoDto } from "@/lib/types";

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    title: "Subida directa",
    description:
      "El navegador sube el binario directamente a RustFS S3 con URLs prefirmadas PUT y barra de progreso real XHR.",
  },
  {
    title: "Búsqueda inteligente",
    description:
      "Filtra al instante por texto libre, etiquetas normalizadas y pares clave-valor mediante consultas seguras en MongoDB.",
  },
  {
    title: "Metadatos ricos",
    description:
      "Asocia descripción, tags y pares clave-valor flexibles verificados con HeadObject sobre el tamaño real en S3.",
  },
  {
    title: "Dashboard",
    description:
      "Visualiza vídeos subidos, espacio total ocupado y etiquetas principales con pipelines de agregación $group.",
  },
];

async function loadRecentVideos(): Promise<{
  videos: VideoDto[];
  loadError: boolean;
}> {
  try {
    const result = await searchVideos({ page: 1, limit: 6 });
    return { videos: result.items, loadError: false };
  } catch {
    return { videos: [], loadError: true };
  }
}

export default async function HomePage() {
  const { videos, loadError } = await loadRecentVideos();

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-20 pt-12 sm:px-6 sm:pt-16">
      <section className="relative overflow-hidden rounded-3xl border border-[#22223d] bg-gradient-to-b from-[#111126] via-[#0b0b18] to-[#07070f] px-6 py-14 text-center sm:px-12 sm:py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-64 w-96 -translate-x-1/2 rounded-full bg-violet-600/20 blur-3xl"
        />

        <span className="relative inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3.5 py-1 text-xs font-medium text-violet-200">
          <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
          Almacenamiento de vídeo · RustFS + MongoDB
        </span>

        <h1 className="relative mx-auto mt-6 max-w-3xl bg-gradient-to-b from-white via-slate-100 to-violet-200 bg-clip-text text-4xl font-extrabold tracking-tight text-transparent sm:text-6xl">
          VideoVault
        </h1>

        <p className="relative mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg">
          Sube vídeos directamente desde tu navegador a almacenamiento S3 sin
          saturar el servidor, organízalos con etiquetas y metadatos clave-valor
          y reprodúcelos en HTML5 con enlaces prefirmados temporales.
        </p>

        <div className="relative mt-9 flex flex-wrap items-center justify-center gap-3.5">
          <Link
            href="/register"
            className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-950/60 transition hover:from-violet-500 hover:to-indigo-500"
          >
            Comenzar gratis
          </Link>
          <Link
            href="/buscar"
            className="rounded-xl border border-[#2a2a4a] bg-[#0d0d1a] px-6 py-3 text-sm font-semibold text-slate-200 transition hover:border-violet-500/45 hover:bg-[#141428]"
          >
            Explorar vídeos
          </Link>
        </div>
      </section>

      <section
        aria-label="Características principales"
        className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {FEATURES.map((feature) => (
          <div
            key={feature.title}
            className="rounded-2xl border border-[#1f1f38] bg-[#0d0d1a] p-5 transition hover:border-violet-500/35"
          >
            <h2 className="text-base font-semibold text-white">
              {feature.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              {feature.description}
            </p>
          </div>
        ))}
      </section>

      <section aria-labelledby="recent-videos-heading" className="mt-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              id="recent-videos-heading"
              className="text-2xl font-bold tracking-tight text-white"
            >
              Vídeos recientes
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Catálogo público ordenado por fecha de subida.
            </p>
          </div>
          <Link
            href="/buscar"
            className="text-sm font-medium text-violet-300 transition hover:text-violet-200"
          >
            Ver todo el catálogo →
          </Link>
        </div>

        {loadError ? (
          <div className="mt-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200">
            El catálogo no está disponible en este momento. Comprueba que
            MongoDB esté en ejecución y recarga la página.
          </div>
        ) : videos.length === 0 ? (
          <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#262645] bg-[#0d0d1a]/70 px-6 py-14 text-center">
            <p className="text-base font-medium text-slate-200">
              Todavía no hay vídeos publicados en VideoVault
            </p>
            <p className="mt-2 max-w-md text-sm text-slate-400">
              Crea una cuenta o inicia sesión para subir el primer vídeo
              directamente a RustFS S3 con metadatos y etiquetas.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/subir"
                className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:from-violet-500 hover:to-indigo-500"
              >
                Subir primer vídeo
              </Link>
              <Link
                href="/buscar"
                className="rounded-xl border border-[#262645] px-5 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/5"
              >
                Ir a búsqueda
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
