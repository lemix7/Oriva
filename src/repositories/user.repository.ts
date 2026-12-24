import { eq } from "drizzle-orm";
import { db } from "../db/index.ts";
import { users } from "../db/schema.ts";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Transaction;

const userFields = {
  id: users.id,
  name: users.name,
  email: users.email,
  password: users.password,
  role: users.role,
  profile_pic_key: users.profilePicKey,
};

export async function findUserByEmail(
  email: string,
  executor: Executor = db,
): Promise<{ id: number; password: string | null } | null> {
  const [user] = await executor
    .select({
      id: users.id,
      password: users.password,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  return user ?? null;
}

export async function insertUser(
  name: string | null,
  email: string,
  pass: string | null,
  key: string | null,
  executor: Executor = db,
) {
  const [user] = await executor
    .insert(users)
    .values({ name, email, password: pass, profilePicKey: key })
    .returning(userFields);
  return user;
}

export async function findUserProfileById(userId: number) {
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      profile_pic_key: users.profilePicKey,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return user;
}

export async function findProfilePictureKeyById(userId: number) {
  const [user] = await db
    .select({ profile_pic_key: users.profilePicKey })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return user;
}

export async function updateUserProfilePicture(userId: number, key: string) {
  const [user] = await db
    .update(users)
    .set({ profilePicKey: key })
    .where(eq(users.id, userId))
    .returning({ id: users.id, name: users.name, email: users.email, profile_pic_key: users.profilePicKey });
  return user;
}

export async function updateUserProfile(
  userId: number,
  changes: {
    name?: string;
    email?: string;
  },
  executor: typeof db | Transaction = db,
) {
  const [user] = await executor
    .update(users)
    .set({
      name: changes.name,
      email: changes.email,
    })
    .where(eq(users.id, userId))
    .returning({
      id: users.id,
      name: users.name,
      email: users.email,
      profile_pic_key: users.profilePicKey,
    });

  return user;
}

export async function updateUserPassword(
  tx: Transaction,
  userId: number,
  passwordHash: string,
) {
  const [user] = await tx
    .update(users)
    .set({ password: passwordHash })
    .where(eq(users.id, userId))
    .returning({ id: users.id });

  return user ?? null;
}

export async function findUserAuthById(
  userId: number,
  executor: Executor = db,
) {
  const [user] = await executor
    .select({
      id: users.id,
      password: users.password,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return user ?? null;
}
