const BYTE_UNITS = ["B", "KB", "MB", "GB"] as const;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) {
    return "0 B";
  }

  const normalized = bytes <= 0 ? 0 : bytes;
  if (normalized === 0) {
    return "0 B";
  }

  if (normalized < 1024) {
    return `${Math.round(normalized)} B`;
  }

  const exponent = Math.min(
    Math.floor(Math.log(normalized) / Math.log(1024)),
    BYTE_UNITS.length - 1,
  );
  const value = normalized / 1024 ** exponent;
  const formatted = Number.isInteger(value)
    ? value.toFixed(0)
    : value.toFixed(2).replace(/\.?0+$/, "");

  return `${formatted} ${BYTE_UNITS[exponent]}`;
}

const ES_MADRID_DATE_FORMATTER = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Europe/Madrid",
});

export function formatIsoDateES(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "Fecha inválida";
  }
  return ES_MADRID_DATE_FORMATTER.format(date);
}
