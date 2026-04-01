import type { PrismaClient } from "@prisma/client";
import { AuditAction } from "@shared/types";
import type { AuditEntry } from "@shared/types";

export class AuditLogger {
  constructor(private prisma: PrismaClient) {}

  async log(entry: Omit<AuditEntry, "id" | "timestamp">): Promise<void> {
    await this.prisma.auditEntry.create({
      data: {
        requestId: entry.requestId,
        stageId: entry.stageId,
        action: entry.action,
        oldState: entry.oldState ?? null,
        newState: entry.newState ?? null,
        details: (entry.details as object) ?? null,
        timestamp: new Date(),
      },
    });
  }

  async getTrail(requestId: string): Promise<AuditEntry[]> {
    const rows = await this.prisma.auditEntry.findMany({
      where: { requestId },
      orderBy: { timestamp: "asc" },
    });
    return rows.map(e => ({
      id: e.id,
      requestId: e.requestId,
      stageId: e.stageId,
      action: e.action as AuditAction,
      ...(e.oldState != null ? { oldState: e.oldState } : {}),
      ...(e.newState != null ? { newState: e.newState } : {}),
      ...(e.details != null ? { details: e.details as Record<string, unknown> } : {}),
      timestamp: e.timestamp.toISOString(),
    }));
  }

  async getExplanation(requestId: string): Promise<string> {
    const trail = await this.getTrail(requestId);
    return trail
      .map(e => `[${e.timestamp}] ${e.action}${e.details ? ": " + JSON.stringify(e.details) : ""}`)
      .join("\n");
  }
}
