import { z } from "zod";
import type { VideoKvEntry } from "@/lib/types";

export const ALLOWED_VIDEO_CONTENT_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
] as const;

export type AllowedVideoContentType =
  (typeof ALLOWED_VIDEO_CONTENT_TYPES)[number];

export const MAX_VIDEO_SIZE_BYTES = 500 * 1024 * 1024;
export const MAX_VIDEO_TAGS = 20;
export const MAX_VIDEO_KV_PAIRS = 20;

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const KV_KEY_REGEX = /^[a-zA-Z0-9_-]{1,40}$/;
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/;

const normalizedEmailSchema = z
  .string({ error: "El correo electrónico es obligatorio" })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Introduce un correo electrónico válido" }));

export const registerSchema = z.object({
  name: z
    .string({ error: "El nombre es obligatorio" })
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(80, "El nombre no puede superar 80 caracteres"),
  email: normalizedEmailSchema,
  password: z
    .string({ error: "La contraseña es obligatoria" })
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(128, "La contraseña no puede superar 128 caracteres"),
});

export const loginSchema = z.object({
  email: normalizedEmailSchema,
  password: z
    .string({ error: "La contraseña es obligatoria" })
    .min(1, "La contraseña es obligatoria")
    .max(128, "La contraseña no puede superar 128 caracteres"),
});

export const objectIdSchema = z
  .string({ error: "El identificador es obligatorio" })
  .trim()
  .regex(OBJECT_ID_REGEX, "Identificador ObjectId inválido");

export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (typeof raw !== "string") {
    return fallback;
  }

  if (CONTROL_CHARS_REGEX.test(raw)) {
    return fallback;
  }

  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\")
  ) {
    return fallback;
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("/http:") ||
    lower.startsWith("/https:") ||
    lower.includes("javascript:") ||
    lower.includes("data:")
  ) {
    return fallback;
  }

  try {
    const base = "https://videovault.local";
    const resolved = new URL(trimmed, base);
    if (resolved.origin !== base || !resolved.pathname.startsWith("/")) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

export function sanitizeFilename(name: string): string {
  const withoutControl = name.replace(/[\u0000-\u001F\u007F]/g, "");
  const segments = withoutControl.split(/[/\\]+/).filter(Boolean);
  const rawBase = segments.length > 0 ? segments[segments.length - 1] : "";

  const collapsedDots = rawBase.replace(/\.{2,}/g, ".");
  const safeChars = collapsedDots
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/-+\./g, ".")
    .replace(/\.-+/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "");

  if (safeChars.length === 0) {
    return "video";
  }

  if (safeChars.length <= 100) {
    return safeChars;
  }

  const lastDot = safeChars.lastIndexOf(".");
  if (lastDot > 0 && safeChars.length - lastDot <= 12) {
    const ext = safeChars.slice(lastDot);
    const stem = safeChars
      .slice(0, 100 - ext.length)
      .replace(/[._-]+$/g, "");
    return `${stem || "video"}${ext}`;
  }

  return safeChars.slice(0, 100).replace(/[._-]+$/g, "") || "video";
}

export const presignUploadSchema = z.object({
  filename: z
    .string({ error: "El nombre de archivo es obligatorio" })
    .trim()
    .min(1, "El nombre de archivo es obligatorio")
    .max(255, "El nombre de archivo es demasiado largo")
    .refine((value) => !CONTROL_CHARS_REGEX.test(value), {
      message: "El nombre de archivo contiene caracteres de control no válidos",
    }),
  contentType: z.enum(ALLOWED_VIDEO_CONTENT_TYPES, {
    error: `Tipo MIME no permitido. Formatos admitidos: ${ALLOWED_VIDEO_CONTENT_TYPES.join(", ")}`,
  }),
  sizeBytes: z
    .number({ error: "El tamaño del archivo debe ser numérico" })
    .int("El tamaño debe ser un número entero en bytes")
    .min(1, "El archivo no puede estar vacío")
    .max(
      MAX_VIDEO_SIZE_BYTES,
      `El tamaño máximo permitido es ${MAX_VIDEO_SIZE_BYTES} bytes (500 MB)`,
    ),
});

const singleTagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Cada tag debe tener al menos 1 carácter")
  .max(40, "Cada tag no puede superar 40 caracteres");

export const tagsArraySchema = z
  .array(singleTagSchema)
  .max(MAX_VIDEO_TAGS, `Máximo ${MAX_VIDEO_TAGS} tags permitidos`)
  .transform((tags) => Array.from(new Set(tags)));

export const kvEntrySchema = z.object({
  key: z
    .string({ error: "La clave de metadato es obligatoria" })
    .trim()
    .regex(
      KV_KEY_REGEX,
      "La clave debe tener 1-40 caracteres [a-zA-Z0-9_-] (sin '.' ni '$')",
    ),
  value: z
    .string({ error: "El valor de metadato es obligatorio" })
    .trim()
    .min(1, "El valor no puede estar vacío")
    .max(200, "El valor no puede superar 200 caracteres"),
});

export const kvArraySchema = z
  .array(kvEntrySchema)
  .max(MAX_VIDEO_KV_PAIRS, `Máximo ${MAX_VIDEO_KV_PAIRS} pares clave-valor`)
  .superRefine((entries: VideoKvEntry[], ctx) => {
    const seen = new Set<string>();
    entries.forEach((entry, index) => {
      const normalized = entry.key.toLowerCase();
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "key"],
          message: `Clave duplicada: "${entry.key}"`,
        });
      } else {
        seen.add(normalized);
      }
    });
  });

export const createVideoSchema = z.object({
  s3Key: z
    .string({ error: "s3Key es obligatorio" })
    .trim()
    .min(1, "s3Key es obligatorio")
    .max(512, "s3Key demasiado largo")
    .refine(
      (value) =>
        !CONTROL_CHARS_REGEX.test(value) &&
        !value.includes("..") &&
        !value.includes("\\"),
      { message: "s3Key contiene caracteres o secuencias no permitidas" },
    ),
  title: z
    .string({ error: "El título es obligatorio" })
    .trim()
    .min(1, "El título es obligatorio")
    .max(120, "El título no puede superar 120 caracteres"),
  description: z
    .string()
    .trim()
    .max(2000, "La descripción no puede superar 2000 caracteres")
    .default(""),
  tags: tagsArraySchema.default([]),
  kv: kvArraySchema.default([]),
});

export const updateVideoSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "El título no puede estar vacío")
      .max(120, "El título no puede superar 120 caracteres")
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, "La descripción no puede superar 2000 caracteres")
      .optional(),
    tags: tagsArraySchema.optional(),
    kv: kvArraySchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.tags !== undefined ||
      data.kv !== undefined,
    { message: "Debes proporcionar al menos un campo de metadatos a actualizar" },
  );

function optionalTrimmedString(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined));
}

export const videoSearchParamsSchema = z.object({
  q: optionalTrimmedString(120),
  tag: optionalTrimmedString(40).transform((value) => value?.toLowerCase()),
  kvKey: optionalTrimmedString(40).refine(
    (value) => value === undefined || KV_KEY_REGEX.test(value),
    { message: "kvKey debe cumplir ^[a-zA-Z0-9_-]{1,40}$" },
  ),
  kvValue: optionalTrimmedString(200),
  scope: z.enum(["public", "mine"]).default("public"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface FormattedZodError {
  message: string;
  formErrors: string[];
  fieldErrors: Record<string, string[]>;
}

export function formatZodError(error: z.ZodError): FormattedZodError {
  const flattened = z.flattenError(error);
  const fieldErrors: Record<string, string[]> = {};

  for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      fieldErrors[key] = messages;
    }
  }

  const firstFieldMessage = Object.values(fieldErrors)[0]?.[0];
  const firstFormMessage = flattened.formErrors[0];
  const message =
    firstFormMessage ?? firstFieldMessage ?? "Datos de entrada inválidos";

  return {
    message,
    formErrors: flattened.formErrors,
    fieldErrors,
  };
}

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type PresignUploadInput = z.infer<typeof presignUploadSchema>;
export type CreateVideoInput = z.infer<typeof createVideoSchema>;
export type UpdateVideoInput = z.infer<typeof updateVideoSchema>;
export type VideoSearchParams = z.infer<typeof videoSearchParamsSchema>;
