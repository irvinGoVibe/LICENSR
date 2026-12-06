import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BODY_LIMIT, BodyLimitError, readBody } from "./protocol";

const LIMITS = { connectMs: 3_000, attemptMs: 20_000 };

export class HttpsDeliveryError extends Error {
  token?: string;
  taskId?: string;
  deliveryId?: string;
  deadline?: string;

  constructor(message: string, readonly retryable = false) {
    super(message);
    this.name = "HttpsDeliveryError";
  }
}

export async function post(request: Request, deadline: number, limits = LIMITS): Promise<{ headers: Headers; body: Buffer }> {
  if (request.method !== "POST" || request.redirect !== "manual") throw new Error("Expected a POST with manual redirects");
  const body = await readBody(request.body).catch((error: unknown) => {
    if (error instanceof BodyLimitError) throw new HttpsDeliveryError("Request body exceeds 64 KiB");
    throw error;
  });
  const timeLeft = deadline - Date.now();
  if (timeLeft <= 0) throw new HttpsDeliveryError("Task deadline expired");

  const url = new URL(request.url);
  const tls = url.protocol === "https:";
  const send = tls ? httpsRequest : httpRequest;
  const headers = { ...Object.fromEntries(request.headers), "content-length": String(body.length) };

  return new Promise((resolve, reject) => {
    // A socket event distinguishes DNS/TCP/TLS setup from the slower agent response. The HTTP client never follows redirects.
    const outgoing = send(url, { method: request.method, headers, agent: false }, (incoming) => {
      const status = incoming.statusCode ?? 0;
      incoming.on("error", lostResponse);
      incoming.on("aborted", lostResponse);
      if (status >= 300 && status < 400) return fail(new HttpsDeliveryError(`Redirect rejected (HTTP ${status})`));
      if (status !== 200) return fail(new HttpsDeliveryError(`HTTP ${status} from delivery endpoint`));
      if (Number(incoming.headers["content-length"]) > BODY_LIMIT) return fail(oversizedResponse());

      const chunks: Buffer[] = [];
      let size = 0;
      incoming.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > BODY_LIMIT) fail(oversizedResponse());
        else chunks.push(chunk);
      });
      incoming.on("end", () => {
        if (!incoming.complete) return lostResponse();
        clearTimers();
        const responseHeaders = new Headers();
        for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
          responseHeaders.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
        }
        resolve({ headers: responseHeaders, body: Buffer.concat(chunks, size) });
      });
    });

    const attempt = setTimeout(() => {
      const expired = timeLeft <= limits.attemptMs;
      fail(new HttpsDeliveryError(expired ? "Task deadline expired" : "Delivery attempt timed out", !expired));
    }, Math.min(timeLeft, limits.attemptMs));
    const connection = setTimeout(() => fail(new HttpsDeliveryError("Connection timed out", true)), limits.connectMs);

    function clearTimers() {
      clearTimeout(connection);
      clearTimeout(attempt);
    }

    function fail(error: HttpsDeliveryError) {
      clearTimers();
      reject(error);
      outgoing.destroy();
    }

    function lostResponse() {
      fail(new HttpsDeliveryError("Connection or response lost", true));
    }

    function oversizedResponse() {
      return new HttpsDeliveryError("Response body exceeds 64 KiB");
    }

    outgoing.on("error", lostResponse);
    outgoing.once("socket", (socket) => socket.once(tls ? "secureConnect" : "connect", () => clearTimeout(connection)));
    outgoing.end(body);
  });
}
