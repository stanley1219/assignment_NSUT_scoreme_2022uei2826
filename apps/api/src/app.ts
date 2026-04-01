import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import sensible from "@fastify/sensible";
import prismaPlugin from "./plugins/prisma.js";
import configPlugin from "./plugins/config.js";
import { healthRoutes } from "./routes/health.routes.js";
import { workflowRoutes } from "./routes/workflow.routes.js";
import { WorkflowEngine } from "./engine/workflow-engine.js";

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env["NODE_ENV"] === "test" ? "silent" : "info",
    },
  });

  await app.register(cors, { origin: process.env["ALLOWED_ORIGIN"] ?? "*" });
  await app.register(sensible);
  await app.register(prismaPlugin);
  await app.register(configPlugin);

  const engine = new WorkflowEngine(app.prisma);

  await app.register(healthRoutes, { prisma: app.prisma });
  await app.register(workflowRoutes, { engine, prisma: app.prisma });

  return app;
}
