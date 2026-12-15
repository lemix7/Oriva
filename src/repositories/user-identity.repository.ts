import { and, eq } from "drizzle-orm";
import { db } from "../db/index.ts";
import { userIdentities } from "../db/schema.ts";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Transaction;

export async function findUserIdentity(
  provider: "google" | "github",
  providerUserId: string,
  executor: Executor = db,
) {
  const [identity] = await executor
    .select({ userId: userIdentities.userId })
    .from(userIdentities)
    .where(
      and(
        eq(userIdentities.provider, provider),
        eq(userIdentities.providerUserId, providerUserId),
      ),
    )
    .limit(1);

  return identity ?? null;
}

export async function insertUserIdentity(
  tx: Transaction,
  input: {
    userId: number;
    provider: "google" | "github";
    providerUserId: string;
  },
) {
  const [identity] = await tx
    .insert(userIdentities)
    .values(input)
    .returning({ userId: userIdentities.userId });

  return identity ?? null;
}