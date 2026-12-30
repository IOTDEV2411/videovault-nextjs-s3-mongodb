"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { formatBytes } from "@/lib/format";
import type { VideoDto, VideoKvEntry } from "@/lib/types";
import {
  ALLOWED_VIDEO_CONTENT_TYPES,
  MAX_VIDEO_KV_PAIRS,
  MAX_VIDEO_SIZE_BYTES,
  MAX_VIDEO_TAGS,
} from "@/lib/validation";

type Step = 1 | 2 | 3;

type UploadStage =
  | "idle"
  | "presigning"
  | "uploading"
  | "saving"
  | "done"
  | "error"
  | "cancelled";

interface KvDraftRow {
  id: number;
  key: string;
  value: string;
}

const KV_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,40}$/;

function parseTagsInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((part) => part.trim().toLowerCase())
        .filter((part) => part.length > 0),
    ),
  );
}

function defaultTitleFromFilename(name: string): string {
  const withoutExt = name.replace(/\.[^/.]+$/, "");
  return withoutExt.replace(/[_-]+/g, " ").trim().slice(0, 120);
}

function isAllowedMime(type: string): boolean {
  return (ALLOWED_VIDEO_CONTENT_TYPES as readonly string[]).includes(type);
}

export function UploadStepper() {
  const [step, setStep] = useState<Step>(1);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [kvRows, setKvRows] = useState<KvDraftRow[]>([
    { id: 1, key: "", value: "" },
  ]);
  const nextRowIdRef = useRef(2);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [stage, setStage] = useState<UploadStage>("idle");
  const [progressPercent, setProgressPercent] = useState(0);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [createdVideo, setCreatedVideo] = useState<VideoDto | null>(null);

  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const previewUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  );

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      xhrRef.current?.abort();
    };
  }, []);

  const parsedTags = useMemo(() => parseTagsInput(tagsRaw), [tagsRaw]);

  function handleSelectFile(candidate: File | null) {
    setFileError(null);
    if (!candidate) {
      return;
    }

    if (!isAllowedMime(candidate.type)) {
      setFileError(
        `Formato no admitido (${candidate.type || "desconocido"}). Usa MP4, WebM, MOV o OGG.`,
      );
      return;
    }

    if (candidate.size <= 0 || candidate.size > MAX_VIDEO_SIZE_BYTES) {
      setFileError(
        `El archivo debe ocupar entre 1 byte y ${formatBytes(MAX_VIDEO_SIZE_BYTES)}.`,
      );
      return;
    }

    setFile(candidate);
    if (title.trim().length === 0) {
      setTitle(defaultTitleFromFilename(candidate.name));
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    handleSelectFile(dropped);
  }

  function addKvRow() {
    if (kvRows.length >= MAX_VIDEO_KV_PAIRS) return;
    const id = nextRowIdRef.current++;
    setKvRows((prev) => [...prev, { id, key: "", value: "" }]);
  }

  function removeKvRow(id: number) {
    setKvRows((prev) =>
      prev.length <= 1
        ? [{ id: nextRowIdRef.current++, key: "", value: "" }]
        : prev.filter((row) => row.id !== id),
    );
  }

  function updateKvRow(id: number, field: "key" | "value", value: string) {
    setKvRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }

  function validateMetadata(): VideoKvEntry[] | null {
    setMetaError(null);
    if (title.trim().length === 0 || title.trim().length > 120) {
      setMetaError("El nombre del vídeo es obligatorio (1 a 120 caracteres).");
      return null;
    }
    if (description.trim().length > 2000) {
      setMetaError("La descripción no puede superar 2000 caracteres.");
      return null;
    }
    if (parsedTags.length > MAX_VIDEO_TAGS) {
      setMetaError(`Máximo ${MAX_VIDEO_TAGS} etiquetas permitidas.`);
      return null;
    }

    const kvEntries: VideoKvEntry[] = [];
    const seenKeys = new Set<string>();

    for (const row of kvRows) {
      const key = row.key.trim();
      const value = row.value.trim();
      if (!key && !value) continue;

      if (!key || !value) {
        setMetaError(
          "Completa tanto la clave como el valor en cada fila de metadatos.",
        );
        return null;
      }
      if (!KV_KEY_PATTERN.test(key)) {
        setMetaError(
          `Clave inválida "${key}". Usa solo 1-40 caracteres [a-zA-Z0-9_-] sin '.' ni '$'.`,
        );
        return null;
      }
      if (value.length > 200) {
        setMetaError(
          `El valor de "${key}" no puede superar los 200 caracteres.`,
        );
        return null;
      }
      const lowerKey = key.toLowerCase();
      if (seenKeys.has(lowerKey)) {
        setMetaError(`La clave de metadato "${key}" está duplicada.`);
        return null;
      }
      seenKeys.add(lowerKey);
      kvEntries.push({ key, value });
    }

    if (kvEntries.length > MAX_VIDEO_KV_PAIRS) {
      setMetaError(`Máximo ${MAX_VIDEO_KV_PAIRS} pares clave-valor.`);
      return null;
    }

    return kvEntries;
  }

  function putFileWithProgress(
    uploadUrl: string,
    targetFile: File,
    contentType: string,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const pct = Math.min(
            100,
            Math.round((event.loaded / event.total) * 100),
          );
          setProgressPercent(pct);
          setUploadedBytes(event.loaded);
        }
      };

      xhr.onload = () => {
        xhrRef.current = null;
        if (xhr.status >= 200 && xhr.status < 300) {
          setProgressPercent(100);
          setUploadedBytes(targetFile.size);
          resolve();
        } else {
          reject(
            new Error(
              `RustFS devolvió HTTP ${xhr.status} durante la subida directa.`,
            ),
          );
        }
      };

      xhr.onerror = () => {
        xhrRef.current = null;
        reject(
          new Error(
            "Error de red o CORS al subir directamente a RustFS S3. Comprueba que RustFS esté activo y que el bucket acepte PUT desde este origen.",
          ),
        );
      };

      xhr.onabort = () => {
        xhrRef.current = null;
        const abortError = new Error("Subida cancelada por el usuario.");
        abortError.name = "UploadCancelled";
        reject(abortError);
      };

      xhr.open("PUT", uploadUrl, true);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.send(targetFile);
    });
  }

  async function startUpload(event?: FormEvent) {
    event?.preventDefault();
    if (!file) {
      setStep(1);
      setFileError("Selecciona un archivo de vídeo antes de continuar.");
      return;
    }

    const kvEntries = validateMetadata();
    if (!kvEntries) {
      setStep(2);
      return;
    }

    setStep(3);
    setStage("presigning");
    setProgressPercent(0);
    setUploadedBytes(0);
    setUploadError(null);
    setCreatedVideo(null);

    try {
      const presignResponse = await fetch("/api/videos/presign-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type,
          sizeBytes: file.size,
        }),
      });

      const presignData = (await presignResponse.json()) as {
        uploadUrl?: string;
        s3Key?: string;
        contentType?: string;
        error?: { message?: string };
      };

      if (
        !presignResponse.ok ||
        !presignData.uploadUrl ||
        !presignData.s3Key
      ) {
        throw new Error(
          presignData.error?.message ??
            "No se pudo obtener la URL prefirmada de subida",
        );
      }

      setStage("uploading");
      await putFileWithProgress(
        presignData.uploadUrl,
        file,
        presignData.contentType ?? file.type,
      );

      setStage("saving");
      const createResponse = await fetch("/api/videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          s3Key: presignData.s3Key,
          title: title.trim(),
          description: description.trim(),
          tags: parsedTags,
          kv: kvEntries,
        }),
      });

      const createData = (await createResponse.json()) as {
        video?: VideoDto;
        error?: { message?: string };
      };

      if (!createResponse.ok || !createData.video) {
        throw new Error(
          createData.error?.message ??
            "El archivo se subió a S3 pero no se pudieron guardar los metadatos",
        );
      }

      setCreatedVideo(createData.video);
      setStage("done");
    } catch (error) {
      if (error instanceof Error && error.name === "UploadCancelled") {
        setStage("cancelled");
        setUploadError("Subida cancelada. Tus metadatos siguen intactos.");
        return;
      }

      setStage("error");
      setUploadError(
        error instanceof Error
          ? error.message
          : "Error inesperado durante la subida",
      );
    }
  }

  function handleCancelUpload() {
    xhrRef.current?.abort();
  }

  function handleResetForNewUpload() {
    setFile(null);
    setFileError(null);
    setTitle("");
    setDescription("");
    setTagsRaw("");
    setKvRows([{ id: nextRowIdRef.current++, key: "", value: "" }]);
    setMetaError(null);
    setStage("idle");
    setProgressPercent(0);
    setUploadedBytes(0);
    setUploadError(null);
    setCreatedVideo(null);
    setStep(1);
  }

  const stageLabel: Record<UploadStage, string> = {
    idle: "Listo para iniciar la subida",
    presigning: "Solicitando URL prefirmada...",
    uploading: "Subiendo directamente a RustFS...",
    saving: "Verificando objeto y guardando metadatos...",
    done: "¡Subida completada!",
    error: "Error durante la subida",
    cancelled: "Subida cancelada",
  };

  return (
    <div className="space-y-8">
      <ol
        aria-label="Pasos de subida"
        className="grid grid-cols-3 gap-3 rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-3"
      >
        {(
          [
            { number: 1, label: "Archivo" },
            { number: 2, label: "Metadatos" },
            { number: 3, label: "Subida" },
          ] as const
        ).map((item) => {
          const isCurrent = step === item.number;
          const isCompleted = step > item.number || stage === "done";
          return (
            <li
              key={item.number}
              className={
                isCurrent
                  ? "flex items-center justify-center gap-2 rounded-xl border border-violet-500/50 bg-violet-600/20 px-3 py-2.5 text-sm font-semibold text-violet-100"
                  : isCompleted
                    ? "flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-sm font-medium text-emerald-200"
                    : "flex items-center justify-center gap-2 rounded-xl border border-transparent px-3 py-2.5 text-sm font-medium text-slate-500"
              }
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/40 font-mono text-xs">
                {item.number}
              </span>
              <span>{item.label}</span>
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <section className="rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-6 sm:p-8">
          <h2 className="text-xl font-semibold text-white">
            1. Selecciona tu archivo de vídeo
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Formatos admitidos: MP4, WebM, QuickTime (.mov) y OGG · Tamaño
            máximo: {formatBytes(MAX_VIDEO_SIZE_BYTES)}.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={
              isDragging
                ? "mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-400 bg-violet-500/10 px-6 py-12 text-center transition"
                : "mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#2b2b4d] bg-[#07070f] px-6 py-12 text-center transition hover:border-violet-500/50"
            }
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ALLOWED_VIDEO_CONTENT_TYPES.join(",")}
              onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
              className="sr-only"
              id="video-file-input"
            />
            <p className="text-sm font-medium text-slate-200">
              Arrastra tu vídeo aquí o selecciónalo desde tu equipo
            </p>
            <p className="mt-1 text-xs text-slate-500">
              El binario se subirá directamente desde el navegador a RustFS S3.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 rounded-xl border border-violet-500/40 bg-violet-500/15 px-4 py-2 text-sm font-medium text-violet-200 transition hover:bg-violet-500/25"
            >
              Elegir archivo
            </button>
          </div>

          {fileError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
            >
              {fileError}
            </div>
          )}

          {file && (
            <div className="mt-6 space-y-4 rounded-xl border border-[#242442] bg-[#07070f] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <p className="font-medium text-white">{file.name}</p>
                  <p className="text-xs text-slate-400">
                    {file.type} · {formatBytes(file.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    setFileError(null);
                  }}
                  className="rounded-lg border border-[#262645] px-3 py-1 text-xs text-slate-300 hover:bg-white/5"
                >
                  Cambiar archivo
                </button>
              </div>
              {previewUrl && (
                <video
                  src={previewUrl}
                  controls
                  preload="metadata"
                  className="max-h-72 w-full rounded-xl bg-black"
                />
              )}
            </div>
          )}

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              disabled={!file}
              onClick={() => setStep(2)}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:from-violet-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Siguiente: Metadatos →
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <form
          onSubmit={startUpload}
          noValidate
          className="rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-6 sm:p-8"
        >
          <h2 className="text-xl font-semibold text-white">
            2. Completa los metadatos del vídeo
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Archivo seleccionado:{" "}
            <span className="font-medium text-slate-200">{file?.name}</span> (
            {file ? formatBytes(file.size) : "—"})
          </p>

          {metaError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
            >
              {metaError}
            </div>
          )}

          <div className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="video-title"
                className="block text-sm font-medium text-slate-200"
              >
                Nombre *
              </label>
              <input
                id="video-title"
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Demo de subida directa a RustFS"
                className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label
                htmlFor="video-description"
                className="block text-sm font-medium text-slate-200"
              >
                Descripción
              </label>
              <textarea
                id="video-description"
                rows={3}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contexto, contenido o notas técnicas del vídeo..."
                className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label
                htmlFor="video-tags"
                className="block text-sm font-medium text-slate-200"
              >
                Etiquetas (separadas por comas, máx. {MAX_VIDEO_TAGS})
              </label>
              <input
                id="video-tags"
                type="text"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="nextjs, rustfs, s3, mongodb"
                className="mt-1.5 w-full rounded-xl border border-[#262645] bg-[#07070f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-violet-500"
              />
              {parsedTags.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {parsedTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 text-xs text-violet-200"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-sm font-medium text-slate-200">
                    Metadatos clave-valor (opcional)
                  </span>
                  <span className="text-xs text-slate-500">
                    Formato de clave válido:{" "}
                    <code className="font-mono text-violet-300">
                      ^[a-zA-Z0-9_-]&#123;1,40&#125;$
                    </code>{" "}
                    (sin puntos ni $)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={addKvRow}
                  disabled={kvRows.length >= MAX_VIDEO_KV_PAIRS}
                  className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-40"
                >
                  + Añadir
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                {kvRows.map((row) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]"
                  >
                    <input
                      type="text"
                      value={row.key}
                      onChange={(e) =>
                        updateKvRow(row.id, "key", e.target.value)
                      }
                      placeholder="clave (ej. proyecto)"
                      aria-label="Clave de metadato"
                      className="rounded-xl border border-[#262645] bg-[#07070f] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-violet-500"
                    />
                    <input
                      type="text"
                      value={row.value}
                      onChange={(e) =>
                        updateKvRow(row.id, "value", e.target.value)
                      }
                      placeholder="valor (ej. videovault)"
                      aria-label="Valor de metadato"
                      className="rounded-xl border border-[#262645] bg-[#07070f] px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-violet-500"
                    />
                    <button
                      type="button"
                      onClick={() => removeKvRow(row.id)}
                      className="rounded-xl border border-[#262645] px-3 py-2 text-xs text-slate-400 transition hover:border-rose-500/40 hover:text-rose-200"
                    >
                      Quitar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-xl border border-[#262645] px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/5"
            >
              ← Volver al archivo
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/60 transition hover:from-violet-500 hover:to-indigo-500"
            >
              Subir a RustFS S3 →
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <section className="rounded-2xl border border-[#22223d] bg-[#0d0d1a] p-6 sm:p-8">
          <h2 className="text-xl font-semibold text-white">
            3. {stageLabel[stage]}
          </h2>

          <div className="mt-6 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{stageLabel[stage]}</span>
              <span className="font-mono text-slate-200">
                {progressPercent}%{" "}
                {file
                  ? `(${formatBytes(uploadedBytes)} / ${formatBytes(file.size)})`
                  : ""}
              </span>
            </div>

            <div className="h-3 w-full overflow-hidden rounded-full bg-[#17172e]">
              <div
                role="progressbar"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                style={{ width: `${progressPercent}%` }}
                className={
                  stage === "done"
                    ? "h-full rounded-full bg-emerald-500 transition-all duration-200"
                    : stage === "error" || stage === "cancelled"
                      ? "h-full rounded-full bg-rose-500 transition-all duration-200"
                      : "h-full rounded-full bg-gradient-to-r from-violet-600 to-indigo-500 transition-all duration-200"
                }
              />
            </div>
          </div>

          {uploadError && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
            >
              {uploadError}
            </div>
          )}

          {stage === "uploading" && (
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={handleCancelUpload}
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm font-medium text-rose-200 transition hover:bg-rose-500/20"
              >
                Cancelar subida
              </button>
            </div>
          )}

          {(stage === "error" || stage === "cancelled") && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-xl border border-[#262645] px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/5"
              >
                ← Volver a metadatos
              </button>
              <button
                type="button"
                onClick={() => void startUpload()}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:from-violet-500 hover:to-indigo-500"
              >
                Reintentar subida
              </button>
            </div>
          )}

          {stage === "done" && createdVideo && (
            <div className="mt-6 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-5">
              <p className="text-sm font-medium text-emerald-200">
                El vídeo <strong>{createdVideo.title}</strong> se ha verificado
                con HeadObject en RustFS ({formatBytes(createdVideo.sizeBytes)})
                y se ha guardado en MongoDB.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link
                  href={`/videos/${createdVideo.id}`}
                  className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:from-violet-500 hover:to-indigo-500"
                >
                  Reproducir vídeo →
                </Link>
                <Link
                  href="/dashboard"
                  className="rounded-xl border border-[#262645] bg-[#0d0d1a] px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-[#141428]"
                >
                  Ir al dashboard
                </Link>
                <button
                  type="button"
                  onClick={handleResetForNewUpload}
                  className="rounded-xl border border-[#262645] px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/5"
                >
                  Subir otro vídeo
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
