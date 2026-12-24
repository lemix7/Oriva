import type { Request, Response } from "express";
import * as userRepository from "../repositories/user.repository.ts";
import bcrypt from "bcryptjs";
import emailQueue from "../queue/email.que.ts";
import {
  uploadProfilePicture,
  deleteProfilePicture,
  getProfilePicture,
} from "../adapters/profile-pic-storage.adapter.ts";
import { AppError } from "../shared/app-error.ts";
import { editCurrentUserProfile } from "../services/user.service.ts";

const createUser = async (req: Request, res: Response) => {
  const { name, email, password } = res.locals.validatedData;
  const pass = await bcrypt.hash(password, 8);

  let key: string | null = null;
  let user;

  try {
    if (req.file) {
      key = await uploadProfilePicture(req.file);
    }

    user = await userRepository.insertUser(name, email, pass, key);
  } catch (error) {
    if (key) {
      try {
        await deleteProfilePicture(key);
      } catch (cleanupError) {
        console.error("Could not clean up uploaded image:", cleanupError);
      }
    }

    throw error;
  }

  const jobs = await Promise.allSettled([
    emailQueue.add("sendWelcomeEmail", { name: user.name, email }),
    emailQueue.add("sendAdminRegistrationEmail", { name: user.name, email }),
  ]);
  for (const job of jobs) {
    if (job.status === "rejected") {
      console.error("User created, but registration email could not be queued:", job.reason);
    }
  }

  return res.status(201).json({
    message: "User created successfully",
    id: user.id,
  });
};

export async function getMeController(req: Request, res: Response) {
  const userId =
    req.user && typeof req.user !== "string" ? req.user.userId : undefined;

  if (
    typeof userId !== "number" ||
    !Number.isInteger(userId) ||
    userId <= 0 ||
    userId > 2147483647
  ) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication required");
  }

  const user = await userRepository.findUserProfileById(userId);

  if (!user) {
    throw new AppError(404, "NOT_FOUND", "User not found");
  }

  return res.status(200).json({ data: user });
}

export async function updateMeController(req: Request, res: Response) {
  const userId =
    req.user && typeof req.user !== "string" ? req.user.userId : undefined;

  if (
    typeof userId !== "number" ||
    !Number.isInteger(userId) ||
    userId <= 0 ||
    userId > 2147483647
  ) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication required");
  }

  const { name, email } = res.locals.validatedData;

  const user = await editCurrentUserProfile(userId, {
    name,
    email,
  });

  return res.status(200).json({ data: user });
}

export async function updateProfilePictureController(req: Request, res: Response) {
  const userId = req.user && typeof req.user !== "string" ? req.user.userId : undefined;
  if (typeof userId !== "number" || !Number.isInteger(userId) || userId <= 0 || userId > 2147483647) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication required");
  }
  if (!req.file) throw new AppError(400, "VALIDATION_ERROR", "Choose a profile picture to upload");
  const key = await uploadProfilePicture(req.file);
  try {
    const user = await userRepository.updateUserProfilePicture(userId, key);
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found");
    return res.status(200).json({ data: user });
  } catch (error) {
    try { await deleteProfilePicture(key); } catch (cleanupError) { console.error("Could not clean up uploaded image:", cleanupError); }
    throw error;
  }
}

export async function getProfilePictureController(req: Request, res: Response) {
  const userId = req.user && typeof req.user !== "string" ? req.user.userId : undefined;
  if (typeof userId !== "number" || !Number.isInteger(userId) || userId <= 0 || userId > 2147483647) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication required");
  }
  const user = await userRepository.findProfilePictureKeyById(userId);
  if (!user?.profile_pic_key) throw new AppError(404, "NOT_FOUND", "Profile picture not found");
  const object = await getProfilePicture(user.profile_pic_key);
  if (!object.Body) throw new AppError(404, "NOT_FOUND", "Profile picture not found");
  res.setHeader("Content-Type", object.ContentType || "application/octet-stream");
  res.setHeader("Cache-Control", "private, max-age=300");
  const bytes = await object.Body.transformToByteArray();
  return res.status(200).send(Buffer.from(bytes));
}

export { createUser };
