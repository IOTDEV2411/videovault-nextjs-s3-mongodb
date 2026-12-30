"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatBytes, formatIsoDateES } from "@/lib/format";
import type { DashboardStatsDto } from "@/lib/types";

export function DashboardClient() {
  const [reloadTick, setReloadTick] = useState(0);
  const [state, setState] = useState<{
    tick: number;
    stats: DashboardStatsDto | null;
    errorMessage: string | null;
  }>({
    tick: -1,
    stats: null,
    errorMessage: null,
  });

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loading = state.tick !== reloadTick;

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/dashboard", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = (await response.json()) as DashboardStatsDto & {
          error?: { message?: string };
        };
        if (!response.ok) {
          setState({
            tick: reloadTick,
            stats: null,
            errorMessage:
              data.error?.message ?? "No se pudo cargar el dashboard",
          });
          return;
        }
        setState({
          tick: reloadTick,
          stats: data,
          errorMessage: null,
        });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setState({
          tick: reloadTick,
          stats: null,
          errorMessage: "Error de red al cargar las estadísticas del panel",
        });
      });

    return () => controller.abort();
  }, [reloadTick]);

  async function handleConfirmDelete(videoId: string) {
    setActionError(null);
    setDeletingId(videoId);
    try {
      const response = await fetch(
        `/api/videos/${encodeURIComponent(videoId)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        },
      );
      const data = (await response.json()) as {
        ok?: boolean;
        error?: { message?: string };
      };
      if (!response.ok) {
        setActionError(
          data.error?.message ?? "No se pudo eliminar el vídeo",
        );
        return;
      }
      setPendingDeleteId(null);
      setReloadTick((prev) => prev + 1);
    } catch {
      setActionError("Error de red al eliminar el vídeo");
    } finally {
      setDeletingId(null);
    }
  }

  if (loading) {
    return (
      <div aria-label="Cargando dashboard" className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-32 animate-pulse rounded-2xl border border-[#22223d] bg-[#0d0d1a]"
            />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-2xl border border-[#22223d] bg-[#0d0d1a]" />
      </div>
    );
  }

  if (state.errorMessage || !state.stats) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200"
      >
        <span>{state.errorMessage ?? "Error inesperado en el dashboard"}</span>
        <button
          type="button"
          onClick={() => setReloadTick((prev) => prev + 1)}
          className="rounded-xl border border-rose-400/40 px-4 py-2 text-xs font-semibold hover:bg-rose-500/20"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const { stats } = state;

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Vídeos subidos
          </p>
          <p className="mt-3 text-3xl font-bold text-white">
            {stats.totalVideos}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {stats.latestUploadAt
              ? `Última subida: ${formatIsoDateES(stats.latestUploadAt)}`
              : "Aún no has subido vídeos"}
          </p>
        </div>

        <div className="rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Espacio ocupado
          </p>
          <p className="mt-3 text-3xl font-bold text-violet-200">
            {formatBytes(stats.totalBytes)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Media: {formatBytes(stats.avgBytes)} · Máx.:{" "}
            {formatBytes(stats.maxBytes)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Etiquetas principales
          </p>
          {stats.topTags.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {stats.topTags.slice(0, 6).map((item) => (
                <Link
                  key={item.tag}
                  href={`/buscar?tag=${encodeURIComponent(item.tag)}`}
                  className="rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 text-xs text-violet-200 hover:bg-violet-500/25"
                >
                  #{item.tag} ({item.count})
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">
              Sin etiquetas todavía
            </p>
          )}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {actionError}
        </div>
      )}

      <section className="rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">Tus vídeos</h2>
            <p className="text-xs text-slate-400">
              Gestiona tus publicaciones recientes, reprodúcelas o elimínalas de
              RustFS y MongoDB.
            </p>
          </div>
          <Link
            href="/subir"
            className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:from-violet-500 hover:to-indigo-500"
          >
            + Subir vídeo
          </Link>
        </div>

        {stats.recentVideos.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-[#262645] bg-[#07070f] px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-200">
              Todavía no tienes vídeos en tu biblioteca
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              Sube tu primer archivo directamente a RustFS S3 desde el asistente
              de 3 pasos.
            </p>
            <Link
              href="/subir"
              className="mt-4 inline-block rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-xs font-semibold text-white transition hover:from-violet-500 hover:to-indigo-500"
            >
              Subir primer vídeo
            </Link>
          </div>
        ) : (
          <div className="mt-5 divide-y divide-[#1d1d35] overflow-hidden rounded-xl border border-[#22223d] bg-[#07070f]">
            {stats.recentVideos.map((video) => {
              const isConfirming = pendingDeleteId === video.id;
              const isDeleting = deletingId === video.id;
              return (
                <div key={video.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/videos/${video.id}`}
                        className="block truncate text-sm font-semibold text-white transition hover:text-violet-300"
                      >
                        {video.title}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                        <span className="font-mono">
                          {formatBytes(video.sizeBytes)}
                        </span>
                        <span>{video.contentType}</span>
                        <time dateTime={video.createdAt}>
                          {formatIsoDateES(video.createdAt)}
                        </time>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        href={`/videos/${video.id}`}
                        className="rounded-lg border border-[#262645] bg-[#0d0d1a] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-violet-500/45 hover:text-violet-200"
                      >
                        Reproducir
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setPendingDeleteId(isConfirming ? null : video.id);
                        }}
                        className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-100">
                      <span>
                        ¿Confirmas borrar <strong>{video.title}</strong> de S3 y
                        MongoDB?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleConfirmDelete(video.id)}
                          className="rounded-md bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                        >
                          {isDeleting ? "Borrando..." : "Confirmar borrado"}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setPendingDeleteId(null)}
                          className="rounded-md border border-[#2a2a4a] px-3 py-1 text-slate-300 hover:bg-white/5"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
