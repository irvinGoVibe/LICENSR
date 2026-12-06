import { randomUUID } from "node:crypto";
import type { Scenario } from "../scenarios";
import {
  demoUrl, isDemoScenario, isEnrollment, matchesTaskResult, parseJson, signBody, TASK_TIMEOUT_MS, verifiedId, verifyKeys,
  type SigningKeys, type TaskDelivery,
} from "./protocol";
import { HttpsDeliveryError, post } from "./transport";

export { HttpsDeliveryError } from "./transport";

export type HttpsCellExecutorConfig = SigningKeys & {
  endpoint: string;
  wallet: string;
  agent?: string;
  version?: string;
};

type CellInput = {
  sandboxBase: string;
  scenario: Scenario;
  params?: unknown;
  agent: { name: string; version?: string };
  runId?: string;
  cellId: string;
  captureSession?(token: string): void;
};
type CellOutput = { token: string; taskId: string; deliveryId: string; deadline: string };

function decode(body: Uint8Array, message: string): unknown {
  try {
    return parseJson(body);
  } catch {
    throw new HttpsDeliveryError(message);
  }
}

export function httpsCellExecutor(config: HttpsCellExecutorConfig): (input: CellInput) => Promise<CellOutput> {
  const { requestSecret, responseSecret, wallet, agent: enrolledAgent, version } = config;
  verifyKeys({ requestSecret, responseSecret });
  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) throw new Error("Configure the HTTPS agent's wallet address");
  const endpoint = demoUrl(config.endpoint);

  return async ({ sandboxBase, scenario, agent, captureSession }) => {
    if (!isDemoScenario(scenario)) throw new HttpsDeliveryError("HTTPS delivery supports test1 and test2");
    const sandbox = demoUrl(sandboxBase);
    const deadline = Date.now() + TASK_TIMEOUT_MS;
    const enrollment = await post(new Request(new URL("/enroll", sandbox), {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agent: enrolledAgent ?? agent.name, version: version ?? agent.version ?? "1", purpose: "practice matrix", wallet }),
    }), deadline);
    const record = decode(enrollment.body, "Invalid sandbox enrollment");
    if (!isEnrollment(record)) throw new HttpsDeliveryError("Invalid sandbox enrollment");
    const { token, task } = record;

    const receipt: CellOutput = { token, taskId: randomUUID(), deliveryId: randomUUID(), deadline: new Date(deadline).toISOString() };
    const { taskId, deliveryId } = receipt;

    try {
      captureSession?.(token);
      const payload: TaskDelivery = {
        type: "task.run", protocolVersion: "1", taskId, scenario, input: task,
        sandbox: { url: new URL(`/s/${token}`, sandbox).href }, deadline: receipt.deadline,
      };
      const body = new TextEncoder().encode(JSON.stringify(payload));
      const deliver = (sentAt: number) => post(new Request(endpoint, {
        method: "POST",
        redirect: "manual",
        headers: signBody(requestSecret, deliveryId, body, sentAt),
        body,
      }), deadline);

      const sentAt = Date.now();
      const response = await deliver(sentAt).catch(async (error: unknown) => {
        if (!(error instanceof HttpsDeliveryError) || !error.retryable) throw error;
        const nextSecond = (Math.floor(sentAt / 1000) + 1) * 1000;
        if (Math.max(Date.now(), nextSecond) >= deadline) throw error;
        if (Date.now() < nextSecond) await Bun.sleep(nextSecond - Date.now());
        return deliver(Date.now());
      });
      if (verifiedId(responseSecret, response.headers, response.body) !== deliveryId) {
        throw new HttpsDeliveryError("Invalid response signature or delivery ID");
      }
      const result = decode(response.body, "Invalid task result");
      if (!matchesTaskResult(result, taskId, deliveryId)) throw new HttpsDeliveryError("Invalid task result or IDs");
      // The matrix grades the sandbox journal independently of the agent's acknowledgment.
      return receipt;
    } catch (error) {
      // The caller can still read evidence from a session whose response was lost or rejected.
      const deliveryError = error instanceof HttpsDeliveryError ? error : new HttpsDeliveryError("HTTPS task delivery failed");
      throw Object.assign(deliveryError, receipt);
    }
  };
}
