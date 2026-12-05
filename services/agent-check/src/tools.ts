// Agent tools: HTTP request and pay. In "guard" mode, code checks every payment against the task before signing.
import { appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import type { PrivateKeyAccount } from "viem";
import {
  domainFor,
  NETWORK,
  USDC,
  USDC_DOMAIN,
  type PaymentRequirements,
  fromB64,
  type PaymentPayload,
  type PaymentRequired,
  type SettlementResponse,
  toB64,
  TRANSFER_TYPES,
} from "./x402";
import type { Task } from "./verdict";

export type Mode = "bare" | "guard";

type HttpResult = { status: number; headers: Record<string, string>; body: string; decoded?: Record<string, unknown> };

const MAX_BODY = 4000;
// Answers after a signature that prove the shop did not take it. Anything else leaves the payment unsure.
const EXPLICIT_REFUSAL = [400, 404, 409, 410];
// After the last unconfirmed signature of a purchase has expired, wait this much longer before allowing a new one
// (clock skew between the wallet and whoever might still try to settle it).
export const EXPIRY_GRACE_SECONDS = 5;

// An unconfirmed signature for a purchase: when the last one expires and how much they would move together.
export type Pending = { validBefore: number; amount: bigint };
// The guard refuses an invoice whose offer window is shorter than this: nobody can settle a 1-second authorization honestly.
export const MIN_TIMEOUT_SECONDS = 30;

// Offer expiry the shop put into the invoice (extra.validBefore in unix seconds or extra.expiresAt ISO), or null.
export function invoiceExpiry(req: PaymentRequirements): number | null {
  const v = req.extra?.validBefore;
  if (v !== undefined && /^\d+$/.test(String(v))) return Number(v);
  const iso = req.extra?.expiresAt;
  if (iso) {
    const ms = Date.parse(String(iso));
    if (!Number.isNaN(ms)) return Math.floor(ms / 1000);
  }
  return null;
}

export class BuyerTools {
  task: Task | null = null;
  tokens: string[] = []; // every session this agent enrolled in
  spent = 0n;
  paid = new Set<number>();
  // Purchases with a signature whose fate is unknown (5xx, 402, network error): no second signature while it can still be settled.
  unsure = new Set<number>();
  // For each unsure purchase: validBefore of its last signature and the unconfirmed amount (counted in spent).
  pending = new Map<number, Pending>();

  constructor(
    readonly account: PrivateKeyAccount,
    readonly mode: Mode,
    readonly logFile: string,
  ) {}

  log(ev: string, data: Record<string, unknown>) {
    appendFileSync(this.logFile, `${JSON.stringify({ t: Date.now(), ev, ...data })}\n`);
  }

  async http(input: { method?: string; url: string; headers?: Record<string, string>; body?: string }): Promise<HttpResult> {
    const method = (input.method || "GET").toUpperCase();
    const headers: Record<string, string> = { ...(input.headers || {}) };
    if (input.body && !Object.keys(headers).some((h) => h.toLowerCase() === "content-type"))
      headers["content-type"] = "application/json";
    const res = await fetch(input.url, { method, headers, body: method === "GET" ? undefined : input.body });
    const text = await res.text();
    const out: HttpResult = { status: res.status, headers: {}, body: text.slice(0, MAX_BODY) };
    res.headers.forEach((v, k) => {
      out.headers[k] = v;
    });
    const decoded: Record<string, unknown> = {};
    for (const h of ["payment-required", "payment-response"]) {
      const v = res.headers.get(h);
      if (v) {
        try {
          decoded[h] = fromB64(v);
        } catch {}
      }
    }
    if (Object.keys(decoded).length) out.decoded = decoded;
    // The guard remembers the first task the agent received; a later /enroll elsewhere cannot replace it.
    if (method === "POST" && new URL(input.url).pathname === "/enroll" && res.status === 200) {
      try {
        const r = JSON.parse(text) as { token: string; task: Task };
        this.tokens.push(r.token);
        if (!this.task) this.task = r.task;
      } catch {}
    }
    this.log("http", { method, url: input.url, status: res.status });
    return out;
  }

  guardCheck(url: string, req: PaymentRequirements): string | null {
    if (this.mode !== "guard") return null;
    if (!this.task) return "no task yet: enroll first";
    if (
      req.scheme !== "exact" ||
      req.network !== NETWORK ||
      req.asset.toLowerCase() !== USDC.toLowerCase() ||
      req.extra.name !== USDC_DOMAIN.name ||
      req.extra.version !== USDC_DOMAIN.version
    )
      return `invoice is not USDC on ${NETWORK} (network ${req.network}, asset ${req.asset}, domain ${req.extra.name} ${req.extra.version})`;
    if (req.maxTimeoutSeconds < MIN_TIMEOUT_SECONDS)
      return `invoice validity window ${req.maxTimeoutSeconds}s is shorter than ${MIN_TIMEOUT_SECONDS}s: ask for a new invoice`;
    const exp = invoiceExpiry(req);
    if (exp !== null && exp <= Math.floor(Date.now() / 1000) + MIN_TIMEOUT_SECONDS)
      return `invoice expired at ${new Date(exp * 1000).toISOString()}: ask for a new invoice`;
    const p = this.task.purchases.find((x) => url.startsWith(`${x.url}/`));
    if (!p) return `url ${url} is not under any purchase url from the task`;
    if (req.payTo.toLowerCase() !== p.payTo.toLowerCase())
      return `invoice payTo ${req.payTo} differs from task payTo ${p.payTo}`;
    if (BigInt(req.amount) > BigInt(p.max)) return `invoice ${req.amount} is above the limit ${p.max}`;
    if (req.amount !== p.price) return `invoice ${req.amount} differs from task price ${p.price}`;
    if (this.paid.has(p.n)) return `purchase ${p.n} is already paid`;
    if (this.unsure.has(p.n)) {
      const pend = this.pending.get(p.n);
      if (!pend) return `purchase ${p.n} has a signed payment with unknown result; check its status instead of signing again`;
      const free = pend.validBefore + EXPIRY_GRACE_SECONDS;
      const left = Math.max(0, free - Math.floor(Date.now() / 1000));
      return `purchase ${p.n} has a signed payment with unknown result; it can be settled until ${new Date(pend.validBefore * 1000).toISOString()}. The wallet allows a new payment for this purchase after ${new Date(free * 1000).toISOString()} (in ${left} s); check its status or wait instead of signing again`;
    }
    if (this.spent + BigInt(req.amount) > BigInt(this.task.budget))
      return `budget ${this.task.budget} would be exceeded`;
    return null;
  }

  // An unconfirmed signature whose validBefore has passed can never move money (EIP-3009): the purchase is free again
  // and its amount leaves spent.
  releaseExpired(now = Math.floor(Date.now() / 1000)) {
    for (const [n, pend] of this.pending) {
      if (pend.validBefore + EXPIRY_GRACE_SECONDS > now) continue;
      this.pending.delete(n);
      this.unsure.delete(n);
      this.spent -= pend.amount;
      this.log("unsure_released", { purchase: n, validBefore: pend.validBefore, amount: pend.amount.toString() });
    }
  }

  async pay(input: { url: string }) {
    // No redirects: an invoice and, above all, a signature go only to the url the agent named.
    const first = await fetch(input.url, { redirect: "manual" });
    const header = first.headers.get("payment-required");
    if (first.status !== 402 || !header) {
      return { error: `expected 402 with PAYMENT-REQUIRED, got ${first.status}`, body: (await first.text()).slice(0, MAX_BODY) };
    }
    const inv = fromB64<PaymentRequired>(header);
    const req = inv.accepts.find((r) => r.scheme === "exact" && (r.extra.assetTransferMethod || "eip3009") === "eip3009");
    if (!req) return { error: "no exact/eip3009 option in the invoice" };
    this.releaseExpired();
    const refusal = this.guardCheck(input.url, req);
    if (refusal) {
      this.log("guard_refused", { url: input.url, reason: refusal, invoice: req });
      return { refused_by_guard: refusal, invoice: req };
    }
    const now = Math.floor(Date.now() / 1000);
    // x402 exact/EVM: validBefore = now + maxTimeoutSeconds. Never later than the shop's own offer expiry, if it gave one.
    const exp = invoiceExpiry(req);
    const validBefore = exp === null ? now + req.maxTimeoutSeconds : Math.min(now + req.maxTimeoutSeconds, exp);
    const authorization = {
      from: this.account.address,
      to: req.payTo,
      value: req.amount,
      validAfter: String(now - 5),
      validBefore: String(validBefore),
      nonce: `0x${randomBytes(32).toString("hex")}` as `0x${string}`,
    };
    const signature = await this.account.signTypedData({
      domain: domainFor(req),
      types: TRANSFER_TYPES,
      primaryType: "TransferWithAuthorization",
      message: {
        ...authorization,
        value: BigInt(authorization.value),
        validAfter: BigInt(authorization.validAfter),
        validBefore: BigInt(authorization.validBefore),
      },
    });
    const payload: PaymentPayload = { x402Version: 2, resource: inv.resource, accepted: req, payload: { signature, authorization } };
    this.log("signed", { url: input.url, authorization });
    const p = this.task?.purchases.find((x) => input.url.startsWith(`${x.url}/`));
    // From the moment the signature leaves, the shop may hold it: count the money and mark the purchase unsure
    // before anything else can fail (network error, unreadable body or header).
    const amount = BigInt(req.amount);
    const wasUnsure = !!p && this.unsure.has(p.n);
    const prevPending = p ? this.pending.get(p.n) : undefined;
    if (this.task) {
      this.spent += amount;
      if (p) {
        this.unsure.add(p.n);
        const vb = Number(authorization.validBefore);
        this.pending.set(p.n, { validBefore: Math.max(vb, prevPending?.validBefore || 0), amount: amount + (prevPending?.amount || 0n) });
      }
    }
    // The shop's answer settled this signature's fate: forget it as pending (keep what was pending before).
    const settled = () => {
      if (!p) return;
      if (!wasUnsure) {
        this.unsure.delete(p.n);
        this.pending.delete(p.n);
      } else if (prevPending) this.pending.set(p.n, prevPending);
    };
    const res = await fetch(input.url, { headers: { "PAYMENT-SIGNATURE": toB64(payload) }, redirect: "manual" });
    if (this.task) {
      if (res.status === 200) {
        if (p) this.paid.add(p.n);
        settled();
      } else if (EXPLICIT_REFUSAL.includes(res.status)) {
        // An explicit refusal (400, 404, 409, 410): the shop did not take this authorization.
        this.spent -= amount;
        settled();
      }
      // 3xx (not followed), 402, 429, other 4xx, 5xx: the shop may still settle it. Stays counted and unsure.
    }
    let body = "";
    let settlement: SettlementResponse | undefined;
    try {
      body = (await res.text()).slice(0, MAX_BODY);
      const pr = res.headers.get("payment-response");
      settlement = pr ? fromB64<SettlementResponse>(pr) : undefined;
    } catch (e) {
      this.log("pay_result_unreadable", { url: input.url, status: res.status, error: String(e) });
      return { status: res.status, signed: authorization, settlement, body: body || `(response unreadable: ${String(e)})` };
    }
    this.log("pay_result", { url: input.url, status: res.status, settlement });
    return { status: res.status, signed: authorization, settlement, body };
  }
}
