import { beforeEach, expect, jest, test } from "@jest/globals";

type AuthUser = { id: number; password: string | null };
type TestTransaction = { marker: string };

const tx: TestTransaction = { marker: "social-auth-test-transaction" };
const transaction = jest.fn<
  (callback: (tx: TestTransaction) => Promise<unknown>) => Promise<unknown>
>();

const findUserIdentity = jest.fn<
  (...args: unknown[]) => Promise<{ userId: number } | null>
>();
const insertUserIdentity = jest.fn<
  (...args: unknown[]) => Promise<{ userId: number } | null>
>();
const findUserAuthById = jest.fn<
  (...args: unknown[]) => Promise<AuthUser | null>
>();
const findUserByEmail = jest.fn<
  (...args: unknown[]) => Promise<AuthUser | null>
>();
const insertUser = jest.fn<(...args: unknown[]) => Promise<AuthUser | null>>();
const createLoginSession = jest.fn<
  (...args: unknown[]) => Promise<{
    accessToken: string;
    refreshToken: string;
    refreshExpiresAt: Date;
  }>
>();

jest.unstable_mockModule("../db/index.js", () => ({
  db: { transaction },
}));
jest.unstable_mockModule("../repositories/user.repository.js", () => ({
  findUserAuthById,
  findUserByEmail,
  insertUser,
}));
jest.unstable_mockModule("../repositories/user-identity.repository.js", () => ({
  findUserIdentity,
  insertUserIdentity,
}));
jest.unstable_mockModule("../services/auth-session.service.js", () => ({
  createLoginSession,
}));

const { signInWithGoogle } = await import("../services/social-auth.service.ts");

const googleProfile = {
  providerUserId: "google-sub-123",
  email: "LEARNER@example.com ",
  name: "Learner Example",
};

const session = {
  accessToken: "oriva-access-token",
  refreshToken: "oriva-refresh-token",
  refreshExpiresAt: new Date("2030-01-01T00:00:00.000Z"),
};

beforeEach(() => {
  for (const mock of [
    findUserIdentity,
    insertUserIdentity,
    findUserAuthById,
    findUserByEmail,
    insertUser,
    createLoginSession,
  ]) {
    mock.mockReset();
  }

  transaction.mockReset().mockImplementation((callback) => callback(tx));
  findUserIdentity.mockResolvedValue(null);
  insertUserIdentity.mockResolvedValue({ userId: 42 });
  findUserAuthById.mockResolvedValue({ id: 42, password: null });
  findUserByEmail.mockResolvedValue(null);
  insertUser.mockResolvedValue({ id: 42, password: null });
  createLoginSession.mockResolvedValue(session);
});

test("creates a passwordless user and Google identity for a new email", async () => {
  const result = await signInWithGoogle(googleProfile);

  expect(findUserIdentity).toHaveBeenCalledWith(
    "google",
    googleProfile.providerUserId,
    tx,
  );
  expect(findUserByEmail).toHaveBeenCalledWith("learner@example.com", tx);
  expect(insertUser).toHaveBeenCalledWith(
    "Learner Example",
    "learner@example.com",
    null,
    null,
    tx,
  );
  expect(insertUserIdentity).toHaveBeenCalledWith(tx, {
    userId: 42,
    provider: "google",
    providerUserId: googleProfile.providerUserId,
  });
  expect(createLoginSession).toHaveBeenCalledWith(42, null);
  expect(result).toEqual(session);
});

test("uses the linked Oriva user for a returning Google identity", async () => {
  findUserIdentity.mockResolvedValue({ userId: 24 });
  findUserAuthById.mockResolvedValue({ id: 24, password: "existing-hash" });

  const result = await signInWithGoogle(googleProfile);

  expect(findUserAuthById).toHaveBeenCalledWith(24, tx);
  expect(findUserByEmail).not.toHaveBeenCalled();
  expect(insertUser).not.toHaveBeenCalled();
  expect(insertUserIdentity).not.toHaveBeenCalled();
  expect(createLoginSession).toHaveBeenCalledWith(24, "existing-hash");
  expect(result).toEqual(session);
});

test("does not automatically link Google to an existing email account", async () => {
  findUserByEmail.mockResolvedValue({ id: 17, password: "password-hash" });

  await expect(signInWithGoogle(googleProfile)).rejects.toMatchObject({
    statusCode: 409,
    code: "ACCOUNT_LINK_REQUIRED",
  });

  expect(insertUser).not.toHaveBeenCalled();
  expect(insertUserIdentity).not.toHaveBeenCalled();
  expect(createLoginSession).not.toHaveBeenCalled();
});
