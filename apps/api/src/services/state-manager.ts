import type { PrismaClient } from "@prisma/client";
import { RequestStatus } from "@shared/types";
import { StateTransitionError } from "../utils/errors.js";

const TRANSITIONS: Partial<Record<RequestStatus, RequestStatus[]>> = {
  [RequestStatus.RECEIVED]: [RequestStatus.VALIDATING, RequestStatus.FAILED],
  [RequestStatus.VALIDATING]: [RequestStatus.EVALUATING, RequestStatus.FAILED],
  [RequestStatus.EVALUATING]: [RequestStatus.DECIDED, RequestStatus.FAILED],
  [RequestStatus.DECIDED]: [RequestStatus.APPROVED, RequestStatus.REJECTED, RequestStatus.MANUAL_REVIEW],
};

export class StateManager {
  constructor(private prisma: PrismaClient) {}

  validateTransition(current: RequestStatus, target: RequestStatus): void {
    const allowed = TRANSITIONS[current] ?? [];
    if (!allowed.includes(target)) {
      throw new StateTransitionError(current, target);
    }
  }

  async transition(requestId: string, current: RequestStatus, target: RequestStatus): Promise<void> {
    this.validateTransition(current, target);
    await this.prisma.workflowRequest.update({
      where: { id: requestId },
      data: { status: target },
    });
  }
}
