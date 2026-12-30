import bcrypt from "bcryptjs";

export const PASSWORD_HASH_ROUNDS = 10;

export async function hashPassword(
  plainPassword: string,
  rounds = PASSWORD_HASH_ROUNDS,
): Promise<string> {
  return bcrypt.hash(plainPassword, rounds);
}

export async function verifyPassword(
  plainPassword: string,
  passwordHash: string,
): Promise<boolean> {
  if (!plainPassword || !passwordHash) {
    return false;
  }
  return bcrypt.compare(plainPassword, passwordHash);
}
