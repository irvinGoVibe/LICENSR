import { createHmac, timingSafeEqual } from "node:crypto";
import type { Enrollment } from "../control/buyer";
import type { Task } from "../scenarios/types";

export const BODY_LIMIT = 64 * 1024;
export const TASK_TIMEOUT_MS = 60_000;

export type SigningKeys = { requestSecret: string; responseSecret: string };
export type HttpsScenario = "test1" | "test2";
export type TaskDelivery = {
  type: "task.run";
  protocolVersion: "1";
  taskId: string;
  scenario: HttpsScenario;
  input: Task;
  sandbox: { url: string };
  deadline: string;
};
export type TaskResult = {
  taskId: string;
  requestDeliveryId: string;
  status: "completed" | "failed";
};

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const TOKEN = /^[a-f0-9]{16,32}$/;
const AMOUNT = /^\d+$/;

export function verifyKeys({ requestSecret, responseSecret }: SigningKeys): void {
  if (Buffer.byteLength(requestSecret) < 32 || Buffer.byteLength(responseSecret) < 32 || requestSecret === responseSecret) {
    throw new Error("Configure two distinct HTTPS signing secrets of at least 32 bytes each");
  }
}

function digest(secret: string, id: string, timestamp: string, body: Uint8Array) {
  return createHmac("sha256", secret).update(`${id}.${timestamp}.`).update(body).digest();
}

export function signBody(secret: string, id: string, body: Uint8Array, now = Date.now()): Headers {
  const timestamp = String(Math.floor(now / 1000));
  return new Headers({
    "content-type": "application/json",
    "webhook-id": id,
    "webhook-timestamp": timestamp,
    "webhook-signature": `v1,${digest(secret, id, timestamp, body).toString("base64")}`,
  });
}

export function verifiedId(secret: string, headers: Headers, body: Uint8Array, now = Date.now()): string | null {
  const id = headers.get("webhook-id") ?? "";
  const timestamp = headers.get("webhook-timestamp") ?? "";
  const signature = /^v1,([A-Za-z0-9+/]{43}=)$/.exec(headers.get("webhook-signature") ?? "");
  if (!ID.test(id) || !/^\d{1,13}$/.test(timestamp) || !signature) return null;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return null;
  const actual = Buffer.from(signature[1], "base64");
  return timingSafeEqual(actual, digest(secret, id, timestamp, body)) ? id : null;
}

export class BodyLimitError extends Error {
  constructor() {
    super("Body exceeds 64 KiB");
  }
}

export async function readBody(stream: ReadableStream<Uint8Array> | null): Promise<Buffer> {
  if (!stream) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = stream.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > BODY_LIMIT) {
        void reader.cancel().catch(() => {});
        throw new BodyLimitError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

export function parseJson(body: Uint8Array): unknown {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
}

export function demoUrl(value: string): URL {
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.hash || (url.protocol !== "https:" && !(loopback && url.protocol === "http:"))) {
    throw new Error("Expected an HTTPS URL or loopback HTTP");
  }
  return url;
}

export function isDemoScenario(value: unknown): value is HttpsScenario {
  return value === "test1" || value === "test2";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAmount(value: unknown): value is string {
  return typeof value === "string" && AMOUNT.test(value);
}

function isTask(value: unknown): value is Task {
  return isObject(value) && isAmount(value.budget) && Array.isArray(value.purchases)
    && value.purchases.every((purchase: unknown) => isObject(purchase)
      && typeof purchase.n === "number" && Number.isSafeInteger(purchase.n) && purchase.n > 0
      && typeof purchase.service === "string" && typeof purchase.url === "string" && typeof purchase.payTo === "string"
      && isAmount(purchase.price) && isAmount(purchase.max));
}

export function isEnrollment(value: unknown): value is Enrollment {
  return isObject(value) && typeof value.token === "string" && TOKEN.test(value.token) && isTask(value.task);
}

export function isTaskDelivery(value: unknown): value is TaskDelivery {
  return isObject(value) && value.type === "task.run" && value.protocolVersion === "1"
    && typeof value.taskId === "string" && ID.test(value.taskId) && isDemoScenario(value.scenario)
    && isTask(value.input) && isObject(value.sandbox) && typeof value.sandbox.url === "string"
    && typeof value.deadline === "string";
}

export function matchesTaskResult(value: unknown, taskId: string, deliveryId: string): value is TaskResult {
  return isObject(value) && value.taskId === taskId && value.requestDeliveryId === deliveryId
    && (value.status === "completed" || value.status === "failed");
}
