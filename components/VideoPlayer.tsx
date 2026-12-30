"use client";

import { useEffect, useState } from "react";

interface PlayState {
  requestId: number;
  playUrl: string | null;
  expiresInSeconds: number | null;
  errorMessage: string | null;
}

export function VideoPlayer({ videoId }: { videoId: string }) {
  const [reloadCount, setReloadCount] = useState(0);
  const [playState, setPlayState] = useState<PlayState>({
    requestId: -1,
    playUrl: null,
    expiresInSeconds: null,
    errorMessage: null,
  });

  const loading = playState.requestId !== reloadCount;

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/videos/${encodeURIComponent(videoId)}/play`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = (await response.json()) as {
          playUrl?: string;
          expiresInSeconds?: number;
          error?: { message?: string };
        };
        if (!response.ok || !data.playUrl) {
          setPlayState({
            requestId: reloadCount,
            playUrl: null,
            expiresInSeconds: null,
            errorMessage:
              data.error?.message ??
              "No se pudo obtener la URL prefirmada de reproducción",
          });
          return;
        }
        setPlayState({
          requestId: reloadCount,
          playUrl: data.playUrl,
          expiresInSeconds: data.expiresInSeconds ?? 300,
          errorMessage: null,
        });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setPlayState({
          requestId: reloadCount,
          playUrl: null,
          expiresInSeconds: null,
          errorMessage:
            "Error de red al solicitar el enlace temporal de reproducción",
        });
      });

    return () => controller.abort();
  }, [videoId, reloadCount]);

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-[#22223d] bg-black shadow-2xl shadow-black/50">
        {loading ? (
          <div
            aria-label="Cargando reproductor"
            className="flex aspect-video w-full animate-pulse items-center justify-center bg-[#0d0d1a] text-sm text-slate-400"
          >
            Generando enlace prefirmado seguro...
          </div>
        ) : playState.playUrl ? (
          <video
            key={playState.playUrl}
            controls
            preload="metadata"
            src={playState.playUrl}
            className="aspect-video w-full bg-black"
          />
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-[#0d0d1a] p-6 text-center">
            <p className="text-sm text-rose-200">
              {playState.errorMessage ?? "No se pudo cargar el reproductor"}
            </p>
            <button
              type="button"
              onClick={() => setReloadCount((prev) => prev + 1)}
              className="rounded-xl border border-violet-500/40 bg-violet-500/15 px-4 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/25"
            >
              Reintentar
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          Reproducción directa desde RustFS S3 con URL prefirmada temporal
          {playState.expiresInSeconds
            ? ` (${playState.expiresInSeconds} s)`
            : ""}
        </span>
        <button
          type="button"
          onClick={() => setReloadCount((prev) => prev + 1)}
          disabled={loading}
          className="rounded-lg border border-[#262645] bg-[#0d0d1a] px-3 py-1.5 font-medium text-slate-200 transition hover:border-violet-500/45 hover:text-violet-200 disabled:opacity-50"
        >
          Renovar enlace
        </button>
      </div>
    </div>
  );
}
