import { expect, test } from "bun:test";
import { BODY_LIMIT, BodyLimitError, readBody, signBody, verifiedId, verifyKeys } from "../src/https/protocol";
import { HttpsDeliveryError, post } from "../src/https/transport";

const TIME = 1_800_000_000_000;
const SECRET = "request-test-key";
const ID = "delivery-1";

test("webhook signatures authenticate the exact bytes, key and timestamp", () => {
  const body = Buffer.from('{"price":1}');
  const headers = signBody(SECRET, ID, body, TIME);
  expect(headers.get("webhook-signature")).toBe("v1,fSNvniUm40zn6ol7hOxV3liGgLUtGZ2soSs8JuYaoOQ=");
  expect(verifiedId(SECRET, headers, body, TIME)).toBe(ID);
  expect(verifiedId(SECRET, headers, Buffer.from('{"price":2}'), TIME)).toBeNull();
  expect(verifiedId("response-test-key", headers, body, TIME)).toBeNull();
  expect(verifiedId(SECRET, headers, body, TIME + 300_000)).toBe(ID);
  expect(verifiedId(SECRET, headers, body, TIME + 301_000)).toBeNull();
  expect(verifiedId(SECRET, headers, body, TIME - 301_000)).toBeNull();
});

test("configured signing keys must be distinct and at least 32 bytes each", () => {
  const requestSecret = "a".repeat(32);
  expect(() => verifyKeys({ requestSecret, responseSecret: "b".repeat(32) })).not.toThrow();
  expect(() => verifyKeys({ requestSecret, responseSecret: "b".repeat(31) })).toThrow("at least 32 bytes");
  expect(() => verifyKeys({ requestSecret, responseSecret: requestSecret })).toThrow("distinct");
});

test("oversized streamed bodies are rejected before decoding", async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(BODY_LIMIT));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  await expect(readBody(stream)).rejects.toBeInstanceOf(BodyLimitError);
});

test("delivery errors distinguish redirects, oversized responses and attempt timeouts", async () => {
  let redirected = 0;
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
    switch (new URL(request.url).pathname) {
      case "/redirect": return Response.redirect(new URL("/target", request.url), 307);
      case "/large": return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(BODY_LIMIT));
          controller.enqueue(new Uint8Array(1));
          controller.close();
        },
      }));
      case "/slow": return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(1));
        },
      }));
      case "/target": redirected++; return new Response("ok");
      default: return new Response(null, { status: 404 });
    }
  } });
  const send = (path: string, body = "{}") => post(new Request(new URL(path, server.url), {
    redirect: "manual", method: "POST", body,
  }), Date.now() + 2_000, { connectMs: 120, attemptMs: 300 });
  try {
    await expect(send("/redirect")).rejects.toThrow("Redirect rejected (HTTP 307)");
    expect(redirected).toBe(0);
    await expect(send("/target", "x".repeat(BODY_LIMIT + 1))).rejects.toThrow("Request body exceeds 64 KiB");
    expect(redirected).toBe(0);
    await expect(send("/large")).rejects.toThrow("Response body exceeds 64 KiB");
    await expect(send("/slow")).rejects.toThrow("Delivery attempt timed out");
  } finally {
    server.stop(true);
  }
});

test("the connection timeout includes waiting for TLS", async () => {
  const server = Bun.listen({
    hostname: "127.0.0.1", port: 0,
    socket: { data() {} },
  });
  try {
    const response = post(new Request(`https://127.0.0.1:${server.port}/tasks`, {
      redirect: "manual", method: "POST", body: "{}",
    }), Date.now() + 2_000, { connectMs: 80, attemptMs: 500 });
    await expect(response).rejects.toBeInstanceOf(HttpsDeliveryError);
    await expect(response).rejects.toThrow("Connection timed out");
  } finally {
    server.stop(true);
  }
});
