import { MongoClient, type Db } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { closeMongoClientForTests } from "@/lib/mongodb";

export interface TestMongoContext {
  uri: string;
  dbName: string;
  client: MongoClient;
  db: Db;
  clearDatabase: () => Promise<void>;
  stop: () => Promise<void>;
}

export async function startMemoryMongo(
  dbName = "videovault_test",
): Promise<TestMongoContext> {
  const server = await MongoMemoryServer.create();
  const uri = server.getUri();
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);

  async function clearDatabase(): Promise<void> {
    const collections = await db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  }

  async function stop(): Promise<void> {
    await closeMongoClientForTests();
    await client.close();
    await server.stop();
  }

  return {
    uri,
    dbName,
    client,
    db,
    clearDatabase,
    stop,
  };
}
