import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import { loadWorkflow, loadRules, listWorkflows } from "../config/loader.js";

declare module "fastify" {
  interface FastifyInstance {
    loadWorkflow: typeof loadWorkflow;
    loadRules: typeof loadRules;
    listWorkflows: typeof listWorkflows;
  }
}

const configPlugin: FastifyPluginAsync = fp(async fastify => {
  fastify.decorate("loadWorkflow", loadWorkflow);
  fastify.decorate("loadRules", loadRules);
  fastify.decorate("listWorkflows", listWorkflows);
});

export default configPlugin;
