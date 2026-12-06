// Demo acceptor: a paid x402 API that runs the Licensr gate before answering 402.
// Payments are checked offline (signature, amount, recipient, expiry, single use) and kept in memory:
// nothing is settled on chain, as in the agent-check sandbox.
import type { Address } from "viem";
import { type Gate, denialResponse } from "./gate";
import { type PaymentPayload, type PaymentRequired, type PaymentRequirements, fromB64, recoverPayer, toB64 } from "./x402";

export const BASE_SEPOLIA_USDC: PaymentRequirements = {
  scheme: "exact",
  network: "eip155:84532",
  amount: "10000", // 0.01 USDC
  asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  payTo: "0x000000000000000000000000000000000000dEaD",
  maxTimeoutSeconds: 300,
  extra: { name: "USDC", version: "2" },
};

export type AcceptorOptions = {
  gate: Gate;
  price?: Partial<Pick<PaymentRequirements, "amount" | "payTo" | "network" | "asset">>;
  now?: () => number;
  log?: (line: string) => void;
};

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { "content-type": "application/json", ...headers } });

export function createAcceptor(opts: AcceptorOptions) {
  const req: PaymentRequirements = { ...BASE_SEPOLIA_USDC, ...opts.price } as PaymentRequirements;
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));
  const log = opts.log ?? (() => {});
  const usedNonces = new Set<string>();
  const nonceKey = (a: { from: string; nonce: string }) => `${a.from.toLowerCase()}:${a.nonce.toLowerCase()}`;

  function paymentFailure(p: PaymentPayload | null, payer: Address | null): string | null {
    if (!p || p.x402Version !== 2 || !p.payload?.authorization) return "malformed payment";
    const a = p.payload.authorization;
    const acc = p.accepted;
    if (acc?.network !== req.network || acc.asset.toLowerCase() !== req.asset.toLowerCase()) return "wrong network or asset";
    if (a.to.toLowerCase() !== req.payTo.toLowerCase()) return "wrong recipient";
    if (BigInt(a.value) !== BigInt(req.amount)) return "wrong amount";
    const t = BigInt(now());
    if (BigInt(a.validAfter) > t || BigInt(a.validBefore) <= t) return "authorization not valid now";
    if (!payer || payer.toLowerCase() !== a.from.toLowerCase()) return "bad payment signature";
    if (usedNonces.has(nonceKey(a))) return "payment already used";
    return null;
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/") return json(200, { service: "Licensr demo acceptor", paid: "/report", requirements: opts.gate.requirements() });
    if (url.pathname !== "/report") return json(404, { error: { code: "not_found", message: "try /report" } });

    const verdict = await opts.gate.check(request);
    if (!verdict.ok) {
      log(`deny ${verdict.status} ${verdict.code}: ${verdict.reason}`);
      return denialResponse(verdict, opts.gate.requirements());
    }
    const admitted = { certificate: verdict.certificateUid, issuer: verdict.certificate.issuer, presenter: verdict.presenter };
    const admission = `certificate=${verdict.certificateUid}; presenter=${verdict.presenter}`;

    const header = request.headers.get("payment-signature");
    if (!header) {
      const required: PaymentRequired = {
        x402Version: 2,
        resource: { url: url.toString(), description: "Agent spending report", mimeType: "application/json" },
        accepts: [req],
      };
      log(`402 for admitted agent ${verdict.presenter}`);
      return json(402, { ...required, admitted, requirements: opts.gate.requirements() }, { "payment-required": toB64(required), "licensr-admission": admission });
    }

    let payment: PaymentPayload | null = null;
    try { payment = fromB64<PaymentPayload>(header); } catch { /* malformed */ }
    // The signature is checked against this acceptor's own terms, never against the domain the agent sent.
    let failure: string | null;
    try {
      failure = paymentFailure(payment, payment?.payload?.authorization ? await recoverPayer(payment, req) : null);
    } catch {
      failure = "malformed payment"; // e.g. a non-numeric value or a missing field
    }
    if (failure) {
      log(`payment refused: ${failure}`);
      return json(402, { x402Version: 2, error: failure, accepts: [req] });
    }
    const a = payment!.payload.authorization;
    if (usedNonces.has(nonceKey(a))) return json(402, { x402Version: 2, error: "payment already used", accepts: [req] });
    usedNonces.add(nonceKey(a));
    log(`200 paid by ${a.from}`);
    const settlement = { success: true, payer: a.from, transaction: "", network: req.network };
    return json(200, { report: "Paid content for a certified agent.", admitted }, {
      "payment-response": toB64(settlement), "licensr-admission": admission,
    });
  }

  return { handle, requirements: req };
}
