"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { VideoCard } from "@/components/VideoCard";
import type { VideoSearchResultDto } from "@/lib/types";

interface FilterState {
  q: string;
  tag: string;
  kvKey: string;
  kvValue: string;
  page: number;
}

function readFiltersFromParams(params: URLSearchParams): FilterState {
  const rawPage = Number(params.get("page") ?? "1");
  return {
    q: params.get("q") ?? "",
    tag: params.get("tag") ?? "",
    kvKey: params.get("kvKey") ?? "",
    kvValue: params.get("kvValue") ?? "",
    page: Number.isFinite(rawPage) && rawPage >= 1 ? Math.trunc(rawPage) : 1,
  };
}

export function SearchCatalog() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();
  const applied = readFiltersFromParams(new URLSearchParams(queryString));

  const [lastSyncedQuery, setLastSyncedQuery] = useState(queryString);
  const [qInput, setQInput] = useState(applied.q);
  const [tagInput, setTagInput] = useState(applied.tag);
  const [kvKeyInput, setKvKeyInput] = useState(applied.kvKey);
  const [kvValueInput, setKvValueInput] = useState(applied.kvValue);
  const [reloadTick, setReloadTick] = useState(0);

  if (lastSyncedQuery !== queryString) {
    setLastSyncedQuery(queryString);
    setQInput(applied.q);
    setTagInput(applied.tag);
    setKvKeyInput(applied.kvKey);
    setKvValueInput(applied.kvValue);
  }

  const [fetchState, setFetchState] = useState<{
    queryKey: string;
    result: VideoSearchResultDto | null;
    errorMessage: string | null;
  }>({
    queryKey: "",
    result: null,
    errorMessage: null,
  });

  const activeRequestKey = `${queryString}#${reloadTick}`;
  const loading = fetchState.queryKey !== activeRequestKey;

  useEffect(() => {
    const controller = new AbortController();
    const endpoint = queryString ? `/api/videos?${queryString}` : "/api/videos";

    fetch(endpoint, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = (await response.json()) as VideoSearchResultDto & {
          error?: { message?: string };
        };
        if (!response.ok) {
          setFetchState({
            queryKey: activeRequestKey,
            result: null,
            errorMessage:
              data.error?.message ?? "No se pudieron cargar los vídeos",
          });
          return;
        }
        setFetchState({
          queryKey: activeRequestKey,
          result: data,
          errorMessage: null,
        });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setFetchState({
          queryKey: activeRequestKey,
          result: null,
          errorMessage:
            "Error de conexión al consultar el catálogo de vídeos",
        });
      });

    return () => controller.abort();
  }, [queryString, activeRequestKey]);

  function pushFilters(next: FilterState) {
    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.tag.trim()) params.set("tag", next.tag.trim().toLowerCase());
    if (next.kvKey.trim()) params.set("kvKey", next.kvKey.trim());
    if (next.kvValue.trim()) params.set("kvValue", next.kvValue.trim());
    if (next.page > 1) params.set("page", String(next.page));

    const qs = params.toString();
    router.replace(qs ? `/buscar?${qs}` : "/buscar");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    pushFilters({
      q: qInput,
      tag: tagInput,
      kvKey: kvKeyInput,
      kvValue: kvValueInput,
      page: 1,
    });
  }

  function handleReset() {
    setQInput("");
    setTagInput("");
    setKvKeyInput("");
    setKvValueInput("");
    router.replace("/buscar");
  }

  const hasActiveFilters = Boolean(
    applied.q || applied.tag || applied.kvKey || applied.kvValue,
  );
  const { result, errorMessage } = fetchState;

  const uniqueTags = Array.from(
    new Set((result?.items ?? []).flatMap((video) => video.tags)),
  ).slice(0, 12);

  return (
    <div className="space-y-8">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-5 sm:p-6"
      >
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="search-q"
              className="block text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Búsqueda libre
            </label>
            <input
              id="search-q"
              type="text"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Título, descripción, tag o valor..."
              className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label
              htmlFor="search-tag"
              className="block text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Etiqueta exacta
            </label>
            <input
              id="search-tag"
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="ej. nextjs"
              className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label
              htmlFor="search-kv-key"
              className="block text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Metadato · Clave
            </label>
            <input
              id="search-kv-key"
              type="text"
              value={kvKeyInput}
              onChange={(e) => setKvKeyInput(e.target.value)}
              placeholder="ej. proyecto"
              className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label
              htmlFor="search-kv-value"
              className="block text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Metadato · Valor
            </label>
            <input
              id="search-kv-value"
              type="text"
              value={kvValueInput}
              onChange={(e) => setKvValueInput(e.target.value)}
              placeholder="ej. demo"
              className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {uniqueTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  pushFilters({
                    ...applied,
                    tag: applied.tag === tag ? "" : tag,
                    page: 1,
                  })
                }
                className={
                  applied.tag === tag
                    ? "rounded-full border border-violet-400 bg-violet-600/30 px-2.5 py-1 text-xs font-medium text-violet-100"
                    : "rounded-full border border-[#262645] bg-[#121226] px-2.5 py-1 text-xs text-slate-300 transition hover:border-violet-500/40 hover:text-violet-200"
                }
              >
                #{tag}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleReset}
                className="rounded-xl border border-[#262645] px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/5"
              >
                Limpiar filtros
              </button>
            )}
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:from-violet-500 hover:to-indigo-500"
            >
              Buscar
            </button>
          </div>
        </div>
      </form>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setReloadTick((prev) => prev + 1)}
            className="rounded-lg border border-rose-400/40 px-3 py-1 text-xs font-medium hover:bg-rose-500/20"
          >
            Reintentar
          </button>
        </div>
      )}

      {loading ? (
        <div
          aria-label="Cargando resultados"
          className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-72 animate-pulse rounded-2xl border border-[#1f1f38] bg-[#0d0d1a]"
            />
          ))}
        </div>
      ) : result && result.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#262645] bg-[#0d0d1a]/70 px-6 py-14 text-center">
          <p className="text-base font-medium text-slate-200">
            No se encontraron vídeos con esos criterios
          </p>
          <p className="mt-2 text-sm text-slate-400">
            Prueba con otros términos de búsqueda, otra etiqueta o limpia los
            filtros activos.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleReset}
              className="mt-5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-4 py-2 text-sm font-medium text-violet-200 hover:bg-violet-500/25"
            >
              Mostrar todos los vídeos
            </button>
          )}
        </div>
      ) : result ? (
        <>
          <div className="flex items-center justify-between text-sm text-slate-400">
            <span>
              Mostrando{" "}
              <strong className="text-slate-200">{result.items.length}</strong>{" "}
              de <strong className="text-slate-200">{result.total}</strong>{" "}
              {result.total === 1 ? "vídeo" : "vídeos"}
            </span>
            {result.totalPages > 1 && (
              <span>
                Página {result.page} de {result.totalPages}
              </span>
            )}
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {result.items.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </div>

          {result.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={result.page <= 1}
                onClick={() =>
                  pushFilters({ ...applied, page: result.page - 1 })
                }
                className="rounded-xl border border-[#262645] bg-[#0d0d1a] px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-violet-500/40 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ← Anterior
              </button>
              <span className="text-sm text-slate-400">
                {result.page} / {result.totalPages}
              </span>
              <button
                type="button"
                disabled={result.page >= result.totalPages}
                onClick={() =>
                  pushFilters({ ...applied, page: result.page + 1 })
                }
                className="rounded-xl border border-[#262645] bg-[#0d0d1a] px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-violet-500/40 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Siguiente →
              </button>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
