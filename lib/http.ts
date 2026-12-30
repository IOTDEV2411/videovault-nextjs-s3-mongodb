import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getAppEnv } from "@/lib/env";
import { DomainError, isDomainError } from "@/lib/types";
import { formatZodError } from "@/lib/validation";

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    fieldErrors?: Record<string, string[]>;
  };
}

export function jsonError(
  code: string,
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
): NextResponse<ApiErrorPayload> {
  const payload: ApiErrorPayload = {
    error: {
      code,
      message,
      ...(fieldErrors && Object.keys(fieldErrors).length > 0
        ? { fieldErrors }
        : {}),
    },
  };

  return NextResponse.json(payload, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function extractSafeFieldErrors(
  details: unknown,
): Record<string, string[]> | undefined {
  if (!details || typeof details !== "object") {
    return undefined;
  }

  const maybeFieldErrors = (details as { fieldErrors?: unknown }).fieldErrors;
  if (!maybeFieldErrors || typeof maybeFieldErrors !== "object") {
    return undefined;
  }

  const sanitized: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(maybeFieldErrors)) {
    if (
      Array.isArray(value) &&
      value.every((entry) => typeof entry === "string") &&
      value.length > 0
    ) {
      sanitized[key] = value;
    }
  }

  return Object.keys(sanitized).length > 0 ? sanitized : undefined;
}

export function handleRouteError(error: unknown): NextResponse<ApiErrorPayload> {
  if (error instanceof ZodError) {
    const formatted = formatZodError(error);
    return jsonError(
      "VALIDATION_ERROR",
      formatted.message,
      400,
      formatted.fieldErrors,
    );
  }

  if (isDomainError(error)) {
    if (error.status >= 500) {
      const safeMessage =
        error.code === "STORAGE_ERROR"
          ? "Error de comunicación con el almacenamiento de vídeos"
          : "Error de configuración o servicio interno";
      return jsonError(error.code, safeMessage, error.status);
    }

    const fieldErrors = extractSafeFieldErrors(error.details);
    return jsonError(error.code, error.message, error.status, fieldErrors);
  }

  return jsonError("INTERNAL_ERROR", "Error interno del servidor", 500);
}

export async function readJsonBody(request: Request): Promise<unknown> {
  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    throw new DomainError(
      "VALIDATION_ERROR",
      "No se pudo leer el cuerpo de la petición",
      { status: 400 },
    );
  }

  if (rawText.trim().length === 0) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "El cuerpo JSON de la petición no puede estar vacío",
      { status: 400 },
    );
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new DomainError(
      "VALIDATION_ERROR",
      "El cuerpo de la petición no contiene JSON válido",
      { status: 400 },
    );
  }
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost";
}

export function assertSameOriginIfPresent(
  request: Request,
  appUrl?: string,
): void {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    throw new DomainError("FORBIDDEN", "Cabecera Origin no válida", {
      status: 403,
    });
  }

  const expectedUrl = new URL(appUrl ?? getAppEnv().APP_URL);
  if (originUrl.origin === expectedUrl.origin) {
    return;
  }

  const sameLoopbackDev =
    originUrl.protocol === expectedUrl.protocol &&
    originUrl.port === expectedUrl.port &&
    isLoopbackHost(originUrl.hostname) &&
    isLoopbackHost(expectedUrl.hostname);

  if (sameLoopbackDev) {
    return;
  }

  throw new DomainError(
    "FORBIDDEN",
    "Origen de petición no autorizado (protección CSRF)",
    { status: 403 },
  );
}
