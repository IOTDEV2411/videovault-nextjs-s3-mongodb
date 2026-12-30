import type { Db } from "mongodb";
import { USERS_COLLECTION, VIDEOS_COLLECTION } from "@/lib/db/common";

const ensuredByDb = new WeakMap<Db, Promise<void>>();

export async function ensureIndexes(db: Db): Promise<void> {
  const existing = ensuredByDb.get(db);
  if (existing) {
    return existing;
  }

  const task = (async () => {
    await Promise.all([
      db
        .collection(USERS_COLLECTION)
        .createIndex(
          { email: 1 },
          { unique: true, name: "users_email_unique" },
        ),
      db.collection(VIDEOS_COLLECTION).createIndexes([
        {
          key: { s3Key: 1 },
          unique: true,
          name: "videos_s3key_unique",
        },
        {
          key: { userId: 1, createdAt: -1 },
          name: "videos_user_created_desc",
        },
        {
          key: { createdAt: -1 },
          name: "videos_created_desc",
        },
        {
          key: { tags: 1 },
          name: "videos_tags",
        },
        {
          key: { "kv.key": 1, "kv.value": 1 },
          name: "videos_kv_key_value",
        },
      ]),
    ]);
  })().catch((error) => {
    ensuredByDb.delete(db);
    throw error;
  });

  ensuredByDb.set(db, task);
  return task;
}
