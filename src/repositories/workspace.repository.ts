import { workspaces, workspaceMembers, users, projects, tasks } from "../db/schema.ts";
import { db } from "../db/index.ts";
import { and, asc, eq, gt, inArray, ne } from "drizzle-orm";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function insertWorkspace(
  tx: Transaction,
  name: string,
  userId: number,
) {
  const [workspace] = await tx
    .insert(workspaces)
    .values({ name, createdBy: userId })
    .returning();

  return workspace;
}

export async function insertOwnerMembership(
  tx: Transaction,
  workspaceId: number,
  userId: number,
) {
  await tx.insert(workspaceMembers).values({
    workspaceId,
    userId,
    role: "owner",
  });
}

export const WORKSPACE_PAGE_SIZE = 20;

export async function getWorkspacesByUserId(userId: number, afterId = 0) {
  return db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(and(eq(workspaceMembers.userId, userId), gt(workspaces.id, afterId)))
    .orderBy(asc(workspaces.id))
    .limit(WORKSPACE_PAGE_SIZE + 1);
}

export async function getWorkspaceMembership(
  workspaceId: number,
  userId: number,
  tx?: Transaction,
) {
  const query = tx ?? db;
  const [membership] = await db
    .select({
      workspaceId: workspaceMembers.workspaceId,
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
      ),
    )
    .limit(1);

  return membership;
}

export async function getWorkspaceById(workspaceId: number) {
  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  return workspace;
}

export async function renameWorkspace(tx: Transaction, workspaceId: number, name: string) {
  const [workspace] = await tx.update(workspaces)
    .set({ name, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId))
    .returning({ id: workspaces.id, name: workspaces.name, updatedAt: workspaces.updatedAt });
  return workspace;
}

export async function deleteWorkspaceContents(tx: Transaction, workspaceId: number) {
  const projectRows = await tx.select({ id: projects.id }).from(projects).where(eq(projects.workspaceId, workspaceId));
  const projectIds = projectRows.map((project) => project.id);
  if (projectIds.length) {
    await tx.delete(tasks).where(inArray(tasks.projectId, projectIds));
    await tx.delete(projects).where(inArray(projects.id, projectIds));
  }
  const [deleted] = await tx.delete(workspaces).where(eq(workspaces.id, workspaceId)).returning({ id: workspaces.id });
  return deleted;
}

export const MEMBER_PAGE_SIZE = 20;

export async function getWorkspaceMembers(
  workspaceId: number,
  afterUserId = 0,
) {
  return db
    .select({
      userId: workspaceMembers.userId,
      name: users.name,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(workspaceMembers.userId, users.id))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        gt(workspaceMembers.userId, afterUserId),
      ),
    )
    .orderBy(asc(workspaceMembers.userId))
    .limit(MEMBER_PAGE_SIZE + 1);
}

export async function lockWorkspace(tx: Transaction, workspaceId: number) {
  const [workspace] = await tx
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for("update");

  return workspace;
}

export async function updateWorkspaceMemberRole(
  tx: Transaction,
  workspaceId: number,
  userId: number,
  role: "editor" | "viewer",
) {
  const [member] = await tx
    .update(workspaceMembers)
    .set({
      role,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        ne(workspaceMembers.role, "owner"),
      ),
    )
    .returning({
      workspaceId: workspaceMembers.workspaceId,
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
    });

  return member;
}

export async function deleteWorkspaceMember(
  tx: Transaction,
  workspaceId: number,
  userId: number,
) {
  const [member] = await tx
    .delete(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        ne(workspaceMembers.role, "owner"),
      ),
    )
    .returning({
      workspaceId: workspaceMembers.workspaceId,
      userId: workspaceMembers.userId,
    });

  return member;
}

// to change ownership the owner role should be changed first because two owner can't co-exist
export async function demoteWorkspaceOwner(
  tx: Transaction,
  workspaceId: number,
  userId: number,
) {
  const [member] = await tx
    .update(workspaceMembers)
    .set({
      role: "editor",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        eq(workspaceMembers.role, "owner"),
      ),
    )
    .returning({
      workspaceId: workspaceMembers.workspaceId,
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
    });

  return member;
}

export async function promoteWorkspaceOwner(
  tx: Transaction,
  workspaceId: number,
  userId: number,
) {
  const [member] = await tx
    .update(workspaceMembers)
    .set({
      role: "owner",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        ne(workspaceMembers.role, "owner"),
      ),
    )
    .returning({
      workspaceId: workspaceMembers.workspaceId,
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
    });

  return member;
}
