import type { FastifyPluginAsync } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { RequestStatus } from "@shared/types";
import { listWorkflows, loadWorkflow } from "../config/loader.js";

interface HealthOptions {
  prisma: PrismaClient;
}

export const healthRoutes: FastifyPluginAsync<HealthOptions> = async (app, opts) => {
  const { prisma } = opts;

  app.get("/api/v1/health", async () => {
    let database: "connected" | "disconnected" = "connected";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      database = "disconnected";
    }
    return {
      status: database === "connected" ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      database,
      uptime: Math.floor(process.uptime()),
    };
  });

  app.get("/api/v1/stats", async () => {
    const [total, statusGroups] = await Promise.all([
      prisma.workflowRequest.count(),
      prisma.workflowRequest.groupBy({ by: ["status"], _count: { status: true } }),
    ]);

    const byStatus: Record<string, number> = {};
    for (const g of statusGroups) byStatus[g.status] = g._count.status;

    const workflowIds = listWorkflows();
    const byWorkflow = await Promise.all(
      workflowIds.map(async id => {
        const config = loadWorkflow(id);
        const groups = await prisma.workflowRequest.groupBy({
          where: { workflowId: id },
          by: ["status"],
          _count: { status: true },
        });
        const c: Record<string, number> = {};
        for (const g of groups) c[g.status] = g._count.status;
        return {
          workflowId: id,
          workflowName: config.name,
          counts: {
            total: groups.reduce((s, g) => s + g._count.status, 0),
            approved: c[RequestStatus.APPROVED] ?? 0,
            rejected: c[RequestStatus.REJECTED] ?? 0,
            manual_review: c[RequestStatus.MANUAL_REVIEW] ?? 0,
            in_progress: (c[RequestStatus.RECEIVED] ?? 0) + (c[RequestStatus.VALIDATING] ?? 0) + (c[RequestStatus.EVALUATING] ?? 0) + (c[RequestStatus.DECIDED] ?? 0),
            failed: c[RequestStatus.FAILED] ?? 0,
          },
        };
      }),
    );

    return { total, byWorkflow, byStatus };
  });
};
