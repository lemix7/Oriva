import { measure } from "../middleware/request-timing.ts";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db/index.ts";
import {
  projects,
  projectStatuses,
  tasks,
  workspaceMembers,
  workspaces,
} from "../db/schema.ts";

export async function getDashboardOverview(userId: number) {
  const workspaceRows = await measure("overview_workspaces", async () => await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(desc(workspaces.updatedAt)));

  if (workspaceRows.length === 0) {
    return {
      summary: {
        workspaceCount: 0,
        projectCount: 0,
        activeProjectCount: 0,
        completedProjectCount: 0,
        taskCount: 0,
        inProgressTaskCount: 0,
        completedTaskCount: 0,
        cancelledTaskCount: 0,
      },
      workspaces: [],
      recentProjects: [],
      recentTasks: [],
    };
  }

  const workspaceIds = workspaceRows.map((workspace) => workspace.id);
  const [projectStats, taskStats, recentProjects, recentTasks] =
    await Promise.all([
      measure("overview_project_stats", async () => await db
        .select({
          workspaceId: projects.workspaceId,
          projectCount: count(),
          activeProjectCount: sql<number>`count(*) filter (where ${projects.status} = 'active')::int`,
          completedProjectCount: sql<number>`count(*) filter (where ${projects.status} = 'completed')::int`,
        })
        .from(projects)
        .where(inArray(projects.workspaceId, workspaceIds))
        .groupBy(projects.workspaceId)),
      measure("overview_task_stats", async () => await db
        .select({
          workspaceId: projects.workspaceId,
          taskCount: count(),
          inProgressTaskCount: sql<number>`count(*) filter (where not coalesce(${projectStatuses.isDone}, ${tasks.status} = 'done') and ${tasks.status} != 'cancelled')::int`,
          completedTaskCount: sql<number>`count(*) filter (where coalesce(${projectStatuses.isDone}, ${tasks.status} = 'done'))::int`,
          cancelledTaskCount: sql<number>`count(*) filter (where ${tasks.status} = 'cancelled')::int`,
        })
        .from(tasks)
        .innerJoin(projects, eq(tasks.projectId, projects.id))
        .leftJoin(
          projectStatuses,
          and(
            eq(tasks.statusId, projectStatuses.id),
            eq(tasks.projectId, projectStatuses.projectId),
          ),
        )
        .where(inArray(projects.workspaceId, workspaceIds))
        .groupBy(projects.workspaceId)),
      measure("overview_recent_projects", async () => await db
        .select({
          id: projects.id,
          workspaceId: projects.workspaceId,
          workspaceName: workspaces.name,
          name: projects.name,
          status: projects.status,
          createdAt: projects.createdAt,
        })
        .from(projects)
        .innerJoin(workspaces, eq(projects.workspaceId, workspaces.id))
        .where(inArray(projects.workspaceId, workspaceIds))
        .orderBy(desc(projects.createdAt), desc(projects.id))
        .limit(6)),
      measure("overview_recent_tasks", async () => await db
        .select({
          id: tasks.id,
          projectId: projects.id,
          projectName: projects.name,
          workspaceId: workspaces.id,
          workspaceName: workspaces.name,
          title: tasks.title,
          status: tasks.status,
          createdAt: tasks.createdAt,
        })
        .from(tasks)
        .innerJoin(projects, eq(tasks.projectId, projects.id))
        .innerJoin(workspaces, eq(projects.workspaceId, workspaces.id))
        .where(inArray(projects.workspaceId, workspaceIds))
        .orderBy(desc(tasks.createdAt), desc(tasks.id))
        .limit(8)),
    ]);

  const projectsByWorkspace = new Map(
    projectStats.map((stats) => [stats.workspaceId, stats]),
  );
  const tasksByWorkspace = new Map(
    taskStats.map((stats) => [stats.workspaceId, stats]),
  );

  const workspaceSummaries = workspaceRows.map((workspace) => {
    const projectsForWorkspace = projectsByWorkspace.get(workspace.id);
    const tasksForWorkspace = tasksByWorkspace.get(workspace.id);

    return {
      ...workspace,
      projectCount: projectsForWorkspace?.projectCount ?? 0,
      activeProjectCount: projectsForWorkspace?.activeProjectCount ?? 0,
      completedProjectCount: projectsForWorkspace?.completedProjectCount ?? 0,
      taskCount: tasksForWorkspace?.taskCount ?? 0,
      inProgressTaskCount: tasksForWorkspace?.inProgressTaskCount ?? 0,
      completedTaskCount: tasksForWorkspace?.completedTaskCount ?? 0,
      cancelledTaskCount: tasksForWorkspace?.cancelledTaskCount ?? 0,
    };
  });

  return {
    summary: workspaceSummaries.reduce(
      (summary, workspace) => ({
        workspaceCount: summary.workspaceCount + 1,
        projectCount: summary.projectCount + workspace.projectCount,
        activeProjectCount:
          summary.activeProjectCount + workspace.activeProjectCount,
        completedProjectCount:
          summary.completedProjectCount + workspace.completedProjectCount,
        taskCount: summary.taskCount + workspace.taskCount,
        inProgressTaskCount:
          summary.inProgressTaskCount + workspace.inProgressTaskCount,
        completedTaskCount:
          summary.completedTaskCount + workspace.completedTaskCount,
        cancelledTaskCount:
          summary.cancelledTaskCount + workspace.cancelledTaskCount,
      }),
      {
        workspaceCount: 0,
        projectCount: 0,
        activeProjectCount: 0,
        completedProjectCount: 0,
        taskCount: 0,
        inProgressTaskCount: 0,
        completedTaskCount: 0,
        cancelledTaskCount: 0,
      },
    ),
    workspaces: workspaceSummaries,
    recentProjects,
    recentTasks,
  };
}
