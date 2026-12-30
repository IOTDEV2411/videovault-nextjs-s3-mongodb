import { z } from "zod";
import { DomainError } from "@/lib/types";

const S3_BUCKET_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/;
const MONGO_DB_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

function createHttpUrlSchema(fieldName: string) {
  return z
    .url({
      protocol: /^https?$/,
      error: `${fieldName} debe ser una URL http:// o https:// válida`,
    })
    .refine(
      (value) => {
        const parsed = new URL(value);
        return parsed.search === "" && parsed.hash === "";
      },
      { message: `${fieldName} no debe incluir query string ni fragmento` },
    )
    .transform((value) => value.replace(/\/+$/, ""));
}

const mongoEnvSchema = z.object({
  MONGODB_URI: z.url({
    protocol: /^mongodb(\+srv)?$/,
    error: "MONGODB_URI debe ser una URI mongodb:// o mongodb+srv:// válida",
  }),
  MONGODB_DB: z
    .string()
    .trim()
    .regex(
      MONGO_DB_REGEX,
      "MONGODB_DB debe tener entre 1 y 64 caracteres alfanuméricos, guiones o guiones bajos",
    ),
});

const appEnvSchema = z.object({
  APP_URL: createHttpUrlSchema("APP_URL"),
});

const authEnvSchema = z.object({
  JWT_SECRET: z
    .string()
    .trim()
    .min(32, "JWT_SECRET debe tener al menos 32 caracteres"),
});

const storageEnvSchema = z.object({
  RUSTFS_ENDPOINT: createHttpUrlSchema("RUSTFS_ENDPOINT"),
  RUSTFS_REGION: z.string().trim().min(1).default("us-east-1"),
  RUSTFS_ACCESS_KEY: z
    .string()
    .trim()
    .min(1, "RUSTFS_ACCESS_KEY es obligatorio"),
  RUSTFS_SECRET_KEY: z
    .string()
    .trim()
    .min(1, "RUSTFS_SECRET_KEY es obligatorio"),
  RUSTFS_BUCKET: z
    .string()
    .trim()
    .regex(
      S3_BUCKET_REGEX,
      "RUSTFS_BUCKET debe ser un nombre de bucket S3 válido (3-63 minúsculas, dígitos o guiones)",
    )
    .default("videos"),
});

export type MongoEnv = z.infer<typeof mongoEnvSchema>;
export type AppEnv = z.infer<typeof appEnvSchema>;
export type AuthEnv = z.infer<typeof authEnvSchema>;
export type StorageEnv = z.infer<typeof storageEnvSchema>;
export type FullEnv = MongoEnv & AppEnv & AuthEnv & StorageEnv;

function parseEnvSection<TSchema extends z.ZodType>(
  schema: TSchema,
  input: Record<string, string | undefined>,
  sectionName: string,
): z.infer<TSchema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const flattened = z.flattenError(result.error);
    throw new DomainError(
      "VALIDATION_ERROR",
      `Configuración de entorno inválida en ${sectionName}`,
      { status: 500, details: flattened },
    );
  }
  return result.data;
}

export function getMongoEnv(
  source: Record<string, string | undefined> = process.env,
): MongoEnv {
  return parseEnvSection(
    mongoEnvSchema,
    {
      MONGODB_URI: source.MONGODB_URI,
      MONGODB_DB: source.MONGODB_DB,
    },
    "MongoDB",
  );
}

export function getAppEnv(
  source: Record<string, string | undefined> = process.env,
): AppEnv {
  return parseEnvSection(
    appEnvSchema,
    {
      APP_URL: source.APP_URL,
    },
    "App",
  );
}

export function getAuthEnv(
  source: Record<string, string | undefined> = process.env,
): AuthEnv {
  return parseEnvSection(
    authEnvSchema,
    {
      JWT_SECRET: source.JWT_SECRET,
    },
    "Auth",
  );
}

export function getStorageEnv(
  source: Record<string, string | undefined> = process.env,
): StorageEnv {
  return parseEnvSection(
    storageEnvSchema,
    {
      RUSTFS_ENDPOINT: source.RUSTFS_ENDPOINT,
      RUSTFS_REGION:
        source.RUSTFS_REGION === undefined ? undefined : source.RUSTFS_REGION,
      RUSTFS_ACCESS_KEY: source.RUSTFS_ACCESS_KEY,
      RUSTFS_SECRET_KEY: source.RUSTFS_SECRET_KEY,
      RUSTFS_BUCKET:
        source.RUSTFS_BUCKET === undefined ? undefined : source.RUSTFS_BUCKET,
    },
    "Storage",
  );
}

export function getEnv(
  source: Record<string, string | undefined> = process.env,
): FullEnv {
  return {
    ...getMongoEnv(source),
    ...getAppEnv(source),
    ...getAuthEnv(source),
    ...getStorageEnv(source),
  };
}
