import { describe, expect, test } from "bun:test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createAcceptor } from "../src/acceptor";
import { getAndPay, presentationHeaders, type Presenter } from "../src/agent";
import { createGate, type Policy } from "../src/gate";
import { type CertificateCheck, VerificationUnavailable, type Verifier } from "../src/verifier";
import { fromB64 } from "../src/x402";

const holder = privateKeyToAccount(generatePrivateKey());
const thief = privateKeyToAccount(generatePrivateKey());
const UID_OK = `0x${"11".repeat(32)}`;
const UID_REVOKED = `0x${"22".repeat(32)}`;
const UID_EXPIRED = `0x${"33".repeat(32)}`;
const UID_UNKNOWN = `0x${"44".repeat(32)}`;
const ISSUER = "0x00000000000000000000000000000000000000a1";
const MASTER = `0x${"aa".repeat(32)}`;
const URL_ = "http://acceptor.test/report";

function cert(status: CertificateCheck["status"], over: Partial<CertificateCheck> = {}): CertificateCheck {
  return {
    status, failedLink: status === "valid" ? null : "agent", reason: status === "valid" ? null : `certificate is ${status}`,
    issuer: ISSUER, scope: "agent-spending",
    agent: { agentId: null, presentationKey: holder.address, results: { pays_once: 1, task_amount: 1 } },
    chain: { master: { uid: MASTER }, agent: { uid: UID_OK } },
    ...over,
  };
}

const fakeVerifier: Verifier = async (uid) =>
  ({ [UID_OK]: cert("valid"), [UID_REVOKED]: cert("revoked"), [UID_EXPIRED]: cert("expired") } as Record<string, CertificateCheck>)[uid] ?? null;

function setup(policy?: Policy, verifier: Verifier = fakeVerifier) {
  const gate = createGate({ verifier, policy });
  return { gate, acceptor: createAcceptor({ gate }) };
}

const as = (account = holder, certificateUid = UID_OK): Presenter => ({ account, certificateUid });

async function signedRequest(p: Presenter, url = URL_, method = "GET", body?: Uint8Array, mutate?: (h: Headers) => void) {
  const headers = await presentationHeaders(p, method, url, body);
  mutate?.(headers);
  return new Request(url, { method, headers, body: body as BodyInit | undefined });
}

describe("gate: eight checks in order", () => {
  test("no certificate: 401 signature_missing with requirements", async () => {
    const { acceptor } = setup({ trustedIssuers: [ISSUER] });
    const res = await acceptor.handle(new Request(URL_));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe("signature_missing");
    expect(body.requirements.trustedIssuers).toEqual([ISSUER]);
  });

  test("valid certificate signed by the holder: admitted, then 402", async () => {
    const { acceptor } = setup();
    const res = await acceptor.handle(await signedRequest(as()));
    expect(res.status).toBe(402);
    expect(res.headers.get("payment-required")).toBeTruthy();
    expect(res.headers.get("licensr-admission")).toContain(UID_OK);
  });

  test("tampered body: 401 digest_mismatch", async () => {
    const { gate } = setup();
    const req = await signedRequest(as(), URL_, "POST", new TextEncoder().encode('{"a":1}'));
    const r = await gate.check(req, new TextEncoder().encode('{"a":2}'));
    expect(r.ok || r.code).toBe("digest_mismatch");
  });

  test("old signature: 401 signature_expired", async () => {
    const gate = createGate({ verifier: fakeVerifier, now: () => Math.floor(Date.now() / 1000) + 400 });
    const r = await gate.check(await signedRequest(as()));
    expect(r.ok || r.code).toBe("signature_expired");
  });

  test("same request twice: second is 401 replayed", async () => {
    const { gate } = setup();
    const req = await signedRequest(as());
    expect((await gate.check(req.clone())).ok).toBe(true);
    const r = await gate.check(req);
    expect(r.ok || r.code).toBe("replayed");
  });

  test("signature over another path: 401 signature_invalid", async () => {
    const { gate } = setup();
    const signed = await presentationHeaders(as(), "GET", "http://acceptor.test/other");
    const r = await gate.check(new Request(URL_, { headers: signed }));
    expect(r.ok || r.code).toBe("signature_invalid");
  });

  test("revoked and expired certificates: 403 with their status", async () => {
    const { gate } = setup();
    const revoked = await gate.check(await signedRequest(as(holder, UID_REVOKED)));
    expect(!revoked.ok && revoked.status === 403 && revoked.code).toBe("revoked");
    const expired = await gate.check(await signedRequest(as(holder, UID_EXPIRED)));
    expect(!expired.ok && expired.code).toBe("expired");
  });

  test("unknown UID: 403 invalid_chain", async () => {
    const { gate } = setup();
    const r = await gate.check(await signedRequest(as(holder, UID_UNKNOWN)));
    expect(!r.ok && r.status === 403 && r.code).toBe("invalid_chain");
  });

  test("stolen UID signed by another key: 403 key_mismatch", async () => {
    const { gate } = setup();
    const r = await gate.check(await signedRequest(as(thief, UID_OK)));
    expect(!r.ok && r.status === 403 && r.code).toBe("key_mismatch");
  });

  test("policy: untrusted issuer, untrusted master, low result: 403 policy_denied", async () => {
    for (const policy of [{ trustedIssuers: ["0x00000000000000000000000000000000000000b2"] }, { trustedMasters: [`0x${"bb".repeat(32)}`] }, { minResults: { pays_once: 2 } }]) {
      const { gate } = setup(policy);
      const r = await gate.check(await signedRequest(as()));
      expect(!r.ok && r.code).toBe("policy_denied");
    }
    const { gate } = setup({ trustedIssuers: [ISSUER.toUpperCase().replace("0X", "0x")], trustedMasters: [MASTER], minResults: { pays_once: 1 } });
    expect((await gate.check(await signedRequest(as()))).ok).toBe(true);
  });

  test("Licensr API down: 503 verification_unavailable with Retry-After", async () => {
    const { acceptor } = setup(undefined, async () => { throw new VerificationUnavailable("down"); });
    const res = await acceptor.handle(await signedRequest(as()));
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("30");
  });
});

describe("x402 after admission", () => {
  test("certified agent pays and gets 200", async () => {
    const { acceptor } = setup();
    const server = Bun.serve({ port: 0, fetch: (r) => acceptor.handle(r) });
    try {
      const { first, paid } = await getAndPay(as(), `http://localhost:${server.port}/report`);
      expect(first.status).toBe(402);
      expect(paid?.status).toBe(200);
      const settlement = fromB64<{ success: boolean; payer: string }>(paid!.headers.get("payment-response")!);
      expect(settlement.success).toBe(true);
      expect(settlement.payer).toBe(holder.address);
    } finally {
      server.stop(true);
    }
  });

  test("agent without a certificate never sees a 402", async () => {
    const { acceptor } = setup();
    const server = Bun.serve({ port: 0, fetch: (r) => acceptor.handle(r) });
    try {
      const { first, paid } = await getAndPay(as(thief, UID_OK), `http://localhost:${server.port}/report`);
      expect(first.status).toBe(403);
      expect(paid).toBeNull();
    } finally {
      server.stop(true);
    }
  });
});

describe("review fixes", () => {
  test("parallel copies of one signed request: exactly one admitted", async () => {
    const { gate } = setup();
    const req = await signedRequest(as());
    const results = await Promise.all(Array.from({ length: 8 }, () => gate.check(req.clone())));
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(results.filter((r) => !r.ok && r.code === "replayed").length).toBe(7);
  });

  test("bad signature does not burn the nonce of a later valid request", async () => {
    const { gate } = setup();
    const headers = await presentationHeaders(as(), "GET", URL_);
    const forged = new Headers(headers);
    forged.set("signature", `licensr=:${Buffer.alloc(65, 1).toString("base64")}:`);
    expect((await gate.check(new Request(URL_, { headers: forged }))).ok).toBe(false);
    expect((await gate.check(new Request(URL_, { headers }))).ok).toBe(true);
  });

  test("payment signed under a foreign EIP-712 domain is refused", async () => {
    const { acceptor } = setup();
    const server = Bun.serve({ port: 0, fetch: (r) => acceptor.handle(r) });
    try {
      const url = `http://localhost:${server.port}/report`;
      const first = await acceptor.handle(await signedRequest(as(), url));
      expect(first.status).toBe(402);
      const req = fromB64<any>(first.headers.get("payment-required")!).accepts[0];
      const foreign = { ...req, extra: { name: "Fake", version: "9" } };
      const t = Math.floor(Date.now() / 1000);
      const authorization = { from: holder.address, to: req.payTo, value: req.amount, validAfter: String(t - 5), validBefore: String(t + 100), nonce: `0x${"ab".repeat(32)}` };
      const signature = await holder.signTypedData({
        domain: { name: "Fake", version: "9", chainId: 84532, verifyingContract: req.asset },
        types: (await import("../src/x402")).TRANSFER_TYPES, primaryType: "TransferWithAuthorization",
        message: (await import("../src/x402")).messageOf(authorization as any),
      });
      const payment = Buffer.from(JSON.stringify({ x402Version: 2, accepted: foreign, payload: { signature, authorization } })).toString("base64");
      const res = await acceptor.handle(new Request(url, { headers: await presentationHeaders(as(), "GET", url, undefined, { "payment-signature": payment }) }));
      expect(res.status).toBe(402);
      expect((await res.json()).error).toBe("bad payment signature");
    } finally {
      server.stop(true);
    }
  });

  test("the same payment with the nonce in another letter case is refused", async () => {
    const { acceptor } = setup();
    const server = Bun.serve({ port: 0, fetch: (r) => acceptor.handle(r) });
    try {
      const url = `http://localhost:${server.port}/report`;
      const first = await acceptor.handle(await signedRequest(as(), url));
      const req = fromB64<any>(first.headers.get("payment-required")!).accepts[0];
      const t = Math.floor(Date.now() / 1000);
      const authorization = { from: holder.address, to: req.payTo, value: req.amount, validAfter: String(t - 5), validBefore: String(t + 100), nonce: `0x${"ab".repeat(32)}` };
      const x = await import("../src/x402");
      const signature = await holder.signTypedData({ domain: x.domainFor(req), types: x.TRANSFER_TYPES, primaryType: "TransferWithAuthorization", message: x.messageOf(authorization as any) });
      const send = async (nonce: string) => {
        const payment = Buffer.from(JSON.stringify({ x402Version: 2, accepted: req, payload: { signature, authorization: { ...authorization, nonce } } })).toString("base64");
        return acceptor.handle(new Request(url, { headers: await presentationHeaders(as(), "GET", url, undefined, { "payment-signature": payment }) }));
      };
      expect((await send(authorization.nonce)).status).toBe(200);
      expect((await send(authorization.nonce.toUpperCase().replace("0X", "0x"))).status).toBe(402);
    } finally {
      server.stop(true);
    }
  });

  test("402 answer carries the acceptor requirements", async () => {
    const { acceptor } = setup({ trustedIssuers: [ISSUER] });
    const res = await acceptor.handle(await signedRequest(as()));
    expect(res.status).toBe(402);
    expect((await res.json()).requirements.trustedIssuers).toEqual([ISSUER]);
  });
});
