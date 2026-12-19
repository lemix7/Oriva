import type { Request, Response } from "express";
import {
  changeWorkspaceMemberRole,
  createWorkspace,
  getWorkspace,
  listWorkspaceMembers,
  listWorkspaces,
  removeWorkspaceMember,
  transferWorkspaceOwnership,
  updateWorkspace,
  removeWorkspace,
} from "../services/workspaces.service.ts";
import { getUserDashboard } from "../services/dashboard.service.ts";
import { AppError } from "../shared/app-error.ts";

export async function getWorkspaceDashboardController(
  req: Request,
  res: Response,
) {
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

  const overview = await getUserDashboard(userId);
  return res.status(200).json({ data: overview });
}

export async function updateWorkspaceController(req: Request, res: Response) {
  const actorId = req.user && typeof req.user !== "string" ? req.user.userId : undefined;
  if (typeof actorId !== "number" || !Number.isInteger(actorId) || actorId <= 0) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication required");
  }
  const { wid } = res.locals.validatedParams;
  const { name } = res.locals.validatedData;
  const workspace = await updateWorkspace(wid, actorId, name);
  return res.status(200).json({ data: workspace });
}

export async function deleteWorkspaceController(req: Request, res: Response) {
  const actorId = req.user && typeof req.user !== "string" ? req.user.userId : undefined;
  if (typeof actorId !== "number" || !Number.isInteger(actorId) || actorId <= 0) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication required");
  }
  const { wid } = res.locals.validatedParams;
  await removeWorkspace(wid, actorId);
  return res.status(204).send();
}

export async function createWorkspaceController(req: Request, res: Response) {
  const userId =
    req.user && typeof req.user !== "string" ? req.user.userId : undefined;

  if (
    typeof userId !== "number" ||
    !Number.isInteger(userId) ||
    userId <= 0 ||
    userId > 2147483647
  ) {
    return res.status(401).json({
      error: {
        code: "UNAUTHENTICATED",
        message: "Authentication required",
        requestId: res.locals.requestId,
      },
    });
  }

  const { name } = res.locals.validatedData;
  const workspace = await createWorkspace(name, userId);

  return res.status(201).json({ data: workspace });
}

export async function listWorkspacesController(req: Request, res: Response) {
  const userId =
    req.user && typeof req.user !== "string" ? req.user.userId : undefined;

  if (
    typeof userId !== "number" ||
    !Number.isInteger(userId) ||
    userId <= 0 ||
    userId > 2147483647
  ) {
    return res.status(401).json({
      error: {
        code: "UNAUTHENTICATED",
        message: "Authentication required",
        requestId: res.locals.requestId,
      },
    });
  }

  const { afterId = 0 } = res.locals.validatedData;
  const result = await listWorkspaces(userId, afterId);

  return res.status(200).json({
    data: result.data,
    page: {
      nextCursor: result.nextCursor,
    },
  });
}

export async function getWorkspaceController(req: Request, res: Response) {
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

  const { wid } = res.locals.validatedData;
  const workspace = await getWorkspace(wid, userId);

  return res.status(200).json({ data: workspace });
}

export async function listWorkspaceMembersController(
  req: Request,
  res: Response,
) {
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

  const { wid } = res.locals.validatedParams;
  const { afterUserId = 0 } = res.locals.validatedData;

  const result = await listWorkspaceMembers(wid, userId, afterUserId);

  return res.status(200).json({
    data: result.data,
    page: { nextCursor: result.nextCursor },
  });
}

export async function changeWorkspaceMemberRoleController(
  req: Request,
  res: Response,
) {
  const actorId =
    req.user && typeof req.user !== "string" ? req.user.userId : undefined;

  if (
    typeof actorId !== "number" ||
    !Number.isInteger(actorId) ||
    actorId <= 0 ||
    actorId > 2147483647
  ) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication required");
  }

  const { wid, uid } = res.locals.validatedParams;
  const { role } = res.locals.validatedData;

  const member = await changeWorkspaceMemberRole(wid, actorId, uid, role);

  return res.status(200).json({ data: member });
}

export async function removeWorkspaceMemberController(
  req: Request,
  res: Response,
) {
  const actorId =
    req.user && typeof req.user !== "string"
      ? req.user.userId
      : undefined;

  if (
    typeof actorId !== "number" ||
    !Number.isInteger(actorId) ||
    actorId <= 0 ||
    actorId > 2147483647
  ) {
    throw new AppError(
      401,
      "UNAUTHENTICATED",
      "Authentication required",
    );
  }

  const { wid, uid } = res.locals.validatedParams;

  await removeWorkspaceMember(wid, actorId, uid);

  return res.status(204).send();
}

export async function transferWorkspaceOwnershipController(
  req: Request,
  res: Response,
) {
  const actorId =
    req.user && typeof req.user !== "string"
      ? req.user.userId
      : undefined;

  if (
    typeof actorId !== "number" ||
    !Number.isInteger(actorId) ||
    actorId <= 0 ||
    actorId > 2147483647
  ) {
    throw new AppError(
      401,
      "UNAUTHENTICATED",
      "Authentication required",
    );
  }

  const { wid } = res.locals.validatedParams;
  const { newOwnerId } = res.locals.validatedData;

  const result = await transferWorkspaceOwnership(
    wid,
    actorId,
    newOwnerId,
  );

  return res.status(200).json({ data: result });
}
