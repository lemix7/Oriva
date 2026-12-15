import { db } from "../db/index.ts";
import { createLoginSession } from "./auth-session.service.ts";
import {
  findUserAuthById,
  findUserByEmail,
  insertUser,
} from "../repositories/user.repository.ts";
import {
  findUserIdentity,
  insertUserIdentity,
} from "../repositories/user-identity.repository.ts";
import { AppError } from "../shared/app-error.ts";

type GoogleProfile = {
  providerUserId: string;
  email: string;
  name: string | null;
};

export async function signInWithGoogle(profile: GoogleProfile) {
  const email = profile.email.trim().toLowerCase();

  const user = await db.transaction(async (tx) => {
    const identity = await findUserIdentity(
      "google",
      profile.providerUserId,
      tx,
    );

    if (identity) {
      const linkedUser = await findUserAuthById(identity.userId, tx);

      if (!linkedUser) {
        throw new AppError(404, "NOT_FOUND", "User not found");
      }

      return linkedUser;
    }

    const existingUser = await findUserByEmail(email, tx);

    // this means that the user already has an account with this email
    if (existingUser) {
      throw new AppError(
        409,
        "ACCOUNT_LINK_REQUIRED",
        "Sign in to your existing account before linking Google",
      );
    }

    const name =
      profile.name && profile.name.length <= 30 ? profile.name : null;

    const newUser = await insertUser(name, email, null, null, tx);

    if (!newUser) {
      throw new Error("User insert returned no row");
    }

    const newIdentity = await insertUserIdentity(tx, {
      userId: newUser.id,
      provider: "google",
      providerUserId: profile.providerUserId,
    });

    if (!newIdentity) {
      throw new Error("Google identity insert returned no row");
    }

    return { id: newUser.id, password: newUser.password };
  });

  return createLoginSession(user.id, user.password);
}