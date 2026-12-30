import { ObjectId, type Db } from "mongodb";
import {
  isMongoDuplicateKeyError,
  parseObjectId,
  toPublicUserDto,
  USERS_COLLECTION,
} from "@/lib/db/common";
import { ensureIndexes } from "@/lib/db/indexes";
import { getDb } from "@/lib/mongodb";
import { DomainError, type PublicUserDto, type UserDoc } from "@/lib/types";

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
}

async function resolveUsersCollection(db?: Db) {
  const resolvedDb = db ?? (await getDb());
  await ensureIndexes(resolvedDb);
  return resolvedDb.collection<UserDoc>(USERS_COLLECTION);
}

export async function createUser(
  input: CreateUserInput,
  db?: Db,
): Promise<PublicUserDto> {
  const collection = await resolveUsersCollection(db);
  const now = new Date();

  const doc: UserDoc = {
    _id: new ObjectId(),
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    passwordHash: input.passwordHash,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await collection.insertOne(doc);
  } catch (error) {
    if (isMongoDuplicateKeyError(error)) {
      throw new DomainError(
        "EMAIL_ALREADY_EXISTS",
        "Ya existe un usuario registrado con ese correo electrónico",
        { cause: error },
      );
    }
    throw error;
  }

  return toPublicUserDto(doc);
}

export async function findUserByEmailWithHash(
  email: string,
  db?: Db,
): Promise<UserDoc | null> {
  const collection = await resolveUsersCollection(db);
  return collection.findOne({ email: email.trim().toLowerCase() });
}

export async function findPublicUserById(
  userId: string,
  db?: Db,
): Promise<PublicUserDto | null> {
  const objectId = parseObjectId(userId, "userId");
  const collection = await resolveUsersCollection(db);

  const doc = await collection.findOne(
    { _id: objectId },
    { projection: { passwordHash: 0 } },
  );

  if (!doc) {
    return null;
  }

  return toPublicUserDto(doc);
}
