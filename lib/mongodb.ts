import { MongoClient, type Db } from "mongodb";
import { getMongoEnv } from "@/lib/env";

export const MONGO_SERVER_SELECTION_TIMEOUT_MS = 5000;

interface MongoGlobalState {
  client?: MongoClient;
  clientPromise?: Promise<MongoClient>;
  uri?: string;
}

const globalForMongo = globalThis as typeof globalThis & {
  __videovaultMongoState?: MongoGlobalState;
};

function getGlobalMongoState(): MongoGlobalState {
  if (!globalForMongo.__videovaultMongoState) {
    globalForMongo.__videovaultMongoState = {};
  }
  return globalForMongo.__videovaultMongoState;
}

export async function getMongoClient(uri?: string): Promise<MongoClient> {
  const resolvedUri = uri ?? getMongoEnv().MONGODB_URI;
  const state = getGlobalMongoState();

  if (state.clientPromise && state.uri === resolvedUri) {
    return state.clientPromise;
  }

  if (state.client && state.uri !== resolvedUri) {
    const previousClient = state.client;
    state.client = undefined;
    state.clientPromise = undefined;
    state.uri = undefined;
    await previousClient.close().catch(() => undefined);
  }

  const client = new MongoClient(resolvedUri, {
    serverSelectionTimeoutMS: MONGO_SERVER_SELECTION_TIMEOUT_MS,
  });

  state.uri = resolvedUri;
  state.client = client;
  state.clientPromise = client.connect().catch((error) => {
    if (state.client === client) {
      state.client = undefined;
      state.clientPromise = undefined;
      state.uri = undefined;
    }
    throw error;
  });

  return state.clientPromise;
}

export async function getDb(
  source: Record<string, string | undefined> = process.env,
): Promise<Db> {
  const { MONGODB_URI, MONGODB_DB } = getMongoEnv(source);
  const client = await getMongoClient(MONGODB_URI);
  return client.db(MONGODB_DB);
}

export async function pingDatabase(
  source: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  try {
    const db = await getDb(source);
    const result = await db.command({ ping: 1 });
    return result?.ok === 1;
  } catch {
    return false;
  }
}

export async function closeMongoClientForTests(): Promise<void> {
  const state = getGlobalMongoState();
  const client = state.client;
  state.client = undefined;
  state.clientPromise = undefined;
  state.uri = undefined;

  if (client) {
    await client.close();
  }
}
