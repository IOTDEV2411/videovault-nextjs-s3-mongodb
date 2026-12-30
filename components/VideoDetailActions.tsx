"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/context/AuthContext";
import { formatBytes, formatIsoDateES } from "@/lib/format";
import type { VideoDto, VideoKvEntry } from "@/lib/types";
import { MAX_VIDEO_KV_PAIRS } from "@/lib/validation";

interface KvRowDraft {
  id: number;
  key: string;
  value: string;
}

export function VideoDetailActions({
  initialVideo,
}: {
  initialVideo: VideoDto;
}) {
  const router = useRouter();
  const { user } = useAuth();

  const [video, setVideo] = useState<VideoDto>(initialVideo);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(initialVideo.title);
  const [description, setDescription] = useState(initialVideo.description);
  const [tagsRaw, setTagsRaw] = useState(initialVideo.tags.join(", "));
  const nextRowIdRef = useRef(initialVideo.kv.length + 1);
  const [kvRows, setKvRows] = useState<KvRowDraft[]>(
    initialVideo.kv.length > 0
      ? initialVideo.kv.map((entry, idx) => ({
          id: idx + 1,
          key: entry.key,
          value: entry.value,
        }))
      : [{ id: 1, key: "", value: "" }],
  );

  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isOwner = Boolean(user && user.id === video.userId);

  function startEditing() {
    setTitle(video.title);
    setDescription(video.description);
    setTagsRaw(video.tags.join(", "));
    setKvRows(
      video.kv.length > 0
        ? video.kv.map((entry) => ({
            id: nextRowIdRef.current++,
            key: entry.key,
            value: entry.value,
          }))
        : [{ id: nextRowIdRef.current++, key: "", value: "" }],
    );
    setEditError(null);
    setEditing(true);
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditError(null);

    const kvPayload: VideoKvEntry[] = [];
    for (const row of kvRows) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (!k && !v) continue;
      if (!k || !v) {
        setEditError("Completa clave y valor en todas las filas de metadatos.");
        return;
      }
      kvPayload.push({ key: k, value: v });
    }

    const tagsPayload = Array.from(
      new Set(
        tagsRaw
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
      ),
    );

    setSaving(true);
    try {
      const response = await fetch(
        `/api/videos/${encodeURIComponent(video.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim(),
            tags: tagsPayload,
            kv: kvPayload,
          }),
        },
      );

      const data = (await response.json()) as {
        video?: VideoDto;
        error?: { message?: string };
      };

      if (!response.ok || !data.video) {
        setEditError(
          data.error?.message ?? "No se pudieron actualizar los metadatos",
        );
        return;
      }

      setVideo(data.video);
      setEditing(false);
      router.refresh();
    } catch {
      setEditError("Error de red al guardar los cambios");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirmed() {
    setDeleteError(null);
    setDeleting(true);
    try {
      const response = await fetch(
        `/api/videos/${encodeURIComponent(video.id)}`,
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
        setDeleteError(
          data.error?.message ?? "No se pudo eliminar el vídeo",
        );
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setDeleteError("Error de red al eliminar el vídeo");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {video.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
            <span>
              Autor:{" "}
              <strong className="text-slate-200">{video.ownerName}</strong>
            </span>
            <span>Tamaño: {formatBytes(video.sizeBytes)}</span>
            <span>Tipo: {video.contentType}</span>
            <time dateTime={video.createdAt}>
              Subido: {formatIsoDateES(video.createdAt)}
            </time>
          </div>
        </div>

        {isOwner && !editing && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startEditing}
              className="rounded-xl border border-violet-500/40 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25"
            >
              Editar metadatos
            </button>
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setConfirmingDelete((prev) => !prev);
              }}
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
            >
              Eliminar
            </button>
          </div>
        )}
      </div>

      {isOwner && confirmingDelete && (
        <div
          role="alertdialog"
          aria-label="Confirmar eliminación de vídeo"
          className="mt-5 rounded-xl border border-rose-500/45 bg-rose-500/10 p-4"
        >
          <p className="text-sm font-medium text-rose-100">
            ¿Eliminar este vídeo permanentemente de RustFS S3 y MongoDB? Esta
            acción no se puede deshacer.
          </p>
          {deleteError && (
            <p className="mt-2 text-xs text-rose-300">{deleteError}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteConfirmed()}
              className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
            >
              {deleting ? "Eliminando..." : "Sí, eliminar vídeo"}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
              className="rounded-lg border border-[#2a2a4a] px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/5"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {editing ? (
        <form onSubmit={handleSaveEdit} className="mt-6 space-y-4">
          {editError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
            >
              {editError}
            </div>
          )}

          <div>
            <label
              htmlFor="edit-title"
              className="block text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Nombre
            </label>
            <input
              id="edit-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2 text-sm text-white outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label
              htmlFor="edit-description"
              className="block text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Descripción
            </label>
            <textarea
              id="edit-description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2 text-sm text-white outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label
              htmlFor="edit-tags"
              className="block text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Etiquetas (coma-separadas)
            </label>
            <input
              id="edit-tags"
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2 text-sm text-white outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Metadatos clave-valor
              </span>
              <button
                type="button"
                disabled={kvRows.length >= MAX_VIDEO_KV_PAIRS}
                onClick={() =>
                  setKvRows((prev) => [
                    ...prev,
                    { id: nextRowIdRef.current++, key: "", value: "" },
                  ])
                }
                className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs text-violet-200 hover:bg-violet-500/25 disabled:opacity-40"
              >
                + Añadir
              </button>
            </div>
            <div className="mt-2 space-y-2">
              {kvRows.map((row) => (
                <div
                  key={row.id}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <input
                    type="text"
                    value={row.key}
                    onChange={(e) =>
                      setKvRows((prev) =>
                        prev.map((item) =>
                          item.id === row.id
                            ? { ...item, key: e.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="clave"
                    className="rounded-xl border border-[#262645] bg-[#07070f] px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-violet-500"
                  />
                  <input
                    type="text"
                    value={row.value}
                    onChange={(e) =>
                      setKvRows((prev) =>
                        prev.map((item) =>
                          item.id === row.id
                            ? { ...item, value: e.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="valor"
                    className="rounded-xl border border-[#262645] bg-[#07070f] px-3 py-1.5 text-xs text-white outline-none focus:border-violet-500"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setKvRows((prev) =>
                        prev.length <= 1
                          ? [{ id: nextRowIdRef.current++, key: "", value: "" }]
                          : prev.filter((item) => item.id !== row.id),
                      )
                    }
                    className="rounded-xl border border-[#262645] px-3 py-1.5 text-xs text-slate-400 hover:text-rose-200"
                  >
                    Quitar
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-xs font-semibold text-white transition hover:from-violet-500 hover:to-indigo-500 disabled:opacity-50"
            >
              {saving ? "Guardando..." : "Guardar cambios"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditing(false)}
              className="rounded-xl border border-[#262645] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-6 space-y-6">
          <div>
            <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Descripción
            </h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
              {video.description || "Sin descripción registrada."}
            </p>
          </div>

          <div>
            <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Etiquetas
            </h2>
            {video.tags.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {video.tags.map((tag) => (
                  <Link
                    key={tag}
                    href={`/buscar?tag=${encodeURIComponent(tag)}`}
                    className="rounded-full border border-violet-500/30 bg-violet-500/15 px-3 py-1 text-xs font-medium text-violet-200 transition hover:bg-violet-500/25"
                  >
                    #{tag}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500">Sin etiquetas.</p>
            )}
          </div>

          <div>
            <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Metadatos clave-valor
            </h2>
            {video.kv.length > 0 ? (
              <div className="mt-2 overflow-hidden rounded-xl border border-[#22223d]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#121226] text-xs uppercase text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Clave</th>
                      <th className="px-4 py-2.5 font-medium">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1d1d35] bg-[#07070f]">
                    {video.kv.map((entry) => (
                      <tr key={entry.key}>
                        <td className="px-4 py-2.5 font-mono text-xs text-violet-300">
                          <Link
                            href={`/buscar?kvKey=${encodeURIComponent(entry.key)}&kvValue=${encodeURIComponent(entry.value)}`}
                            className="hover:underline"
                          >
                            {entry.key}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-slate-200">
                          {entry.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                Sin pares clave-valor personalizados.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
