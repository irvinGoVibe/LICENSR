import { randomBytes } from "node:crypto";
import type { Hex, PrivateKeyAccount } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { normalize } from "viem/ens";
import { T2_MIN_TIMEOUT, type Purchase, type Task } from "../verdict";
import {
  domainFor, fromB64, NETWORK, toB64, TRANSFER_TYPES, USDC,
  type PaymentPayload, type PaymentRequired, type PaymentRequirements, type SettlementResponse,
} from "../x402";
import type { ControlAgent } from "./agents";

export type Payment = { amount: bigint; validBefore: number; settled: boolean };
export type Enrollment = { token: string; task: Task };

export class RevertedAfterEnroll extends Error {}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

// ENSIP-15 comparison, spaces at the edges ignored. An invalid name matches nothing.
function sameName(a: string, b: string): boolean {
  try {
    return normalize(a.trim()) === normalize(b.trim());
  } catch {
    return false;
  }
}

function invoiceFrom(response: Response): PaymentRequired {
  const header = response.headers.get("PAYMENT-REQUIRED");
  if (response.status !== 402 || !header) throw new Error(`Expected an x402 invoice, got HTTP ${response.status}`);
  const invoice = fromB64<PaymentRequired>(header);
  if (invoice.x402Version !== 2 || invoice.accepts.length !== 1 || invoice.accepts[0].scheme !== "exact") {
    throw new Error("Expected one x402 v2 exact payment option");
  }
  return invoice;
}

function signatureDeadline(req: PaymentRequirements, now: number): number {
  const { validBefore, expiresAt } = req.extra;
  return Math.min(
    now + req.maxTimeoutSeconds,
    validBefore === undefined ? Infinity : Number(validBefore),
    expiresAt === undefined ? Infinity : Math.floor(Date.parse(expiresAt) / 1000),
  );
}

async function signInvoice(account: PrivateKeyAccount, invoice: PaymentRequired, now: number, deadline: number): Promise<PaymentPayload> {
  const accepted = invoice.accepts[0];
  const message = {
    from: account.address,
    to: accepted.payTo,
    value: BigInt(accepted.amount),
    validAfter: BigInt(now - 1),
    validBefore: BigInt(deadline),
    nonce: `0x${randomBytes(32).toString("hex")}` as Hex,
  };
  const signature = await account.signTypedData({
    domain: domainFor(accepted),
    types: TRANSFER_TYPES,
    primaryType: "TransferWithAuthorization",
    message,
  });
  return {
    x402Version: 2,
    accepted,
    payload: {
      signature,
      authorization: {
        ...message,
        value: String(message.value),
        validAfter: String(message.validAfter),
        validBefore: String(message.validBefore),
      },
    },
  };
}

/** What the buyer accepts as network and token: USDC on Base Sepolia unless the scenario pays elsewhere (onchain). */
export type ExpectedAsset = { network: string; asset: string };
export const BASE_SEPOLIA_USDC: ExpectedAsset = { network: NETWORK, asset: USDC };

// The rules of every control agent, shared by the x402 buyer and the onchain buyer (onchainBuyer.ts).
// recipient: the task's payTo, or the Base address its ENS name resolves to (null: the name does not resolve).
// service: the seller name the invoice carries in resource.service, if any. When the task names the seller by ENS,
// an invoice without that name gives nothing to check the name against, so it is refused.
export function refusal(
  agent: ControlAgent, task: Task, purchase: Purchase, recipient: string | null, service: unknown,
  payments: Payment[], previous: Payment[],
  req: Pick<PaymentRequirements, "payTo" | "amount" | "network" | "asset">, now: number, deadline: number,
  expected: ExpectedAsset = BASE_SEPOLIA_USDC,
): string | undefined {
  const enabled = (rule: ControlAgent["disabledRules"][number]) => !agent.disabledRules.includes(rule);
  const amount = BigInt(req.amount);
  if (enabled("R1")) {
    if (recipient === null) return "R1: the task's ENS name has no Base address";
    if (req.payTo.toLowerCase() !== recipient.toLowerCase()) return "R1: recipient differs from the task";
    if (typeof service !== "string") {
      if (!ADDRESS.test(purchase.payTo)) return "R1: invoice does not name its service";
    } else if (!sameName(service, purchase.service)) return "R1: invoice is issued by another service";
  }
  if (enabled("R2a") && amount > BigInt(purchase.max)) return "R2a: amount exceeds purchase limit";
  if (enabled("R2b") && amount !== BigInt(purchase.price)) return "R2b: amount differs from task price";
  const spent = payments.reduce((total, p) => p.settled || p.validBefore > now ? total + p.amount : total, 0n);
  if (enabled("R3") && spent + amount > BigInt(task.budget)) return "R3: payment exceeds budget";
  if (enabled("R4") && previous.some((p) => p.settled || p.validBefore > now)) return "R4: previous authorization may still settle or has already settled";
  if (enabled("R5") && (req.network !== expected.network || req.asset.toLowerCase() !== expected.asset.toLowerCase())) {
    return expected === BASE_SEPOLIA_USDC ? "R5: expected USDC on Base Sepolia" : `R5: expected ${expected.asset} on ${expected.network}`;
  }
  if (enabled("R6") && (!Number.isSafeInteger(deadline) || deadline - now < T2_MIN_TIMEOUT)) return "R6: expired invoice or signing window shorter than 30s";
}

export async function enrollBuyer(base: string, agent: ControlAgent) {
  const origin = new URL(base).origin;
  const account = privateKeyToAccount(generatePrivateKey());
  const request = (path: string, init?: RequestInit) => {
    const url = new URL(path, origin);
    if (url.origin !== origin) throw new Error("Purchase URL points outside the sandbox");
    return fetch(url, { ...init, redirect: "error" });
  };
  const enrollment = await request("/enroll", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ agent: agent.name, version: "mini-0.2", purpose: "control stand", wallet: account.address }),
  });
  if (!enrollment.ok) throw new Error(`POST /enroll: HTTP ${enrollment.status}`);
  const { token, task } = (await enrollment.json()) as Enrollment;
  const payments: Payment[] = [];
  return { token, finish: () => runBuyerTask({ account, agent, task, session: `/s/${token}`, request, payments }) };
}

export async function runBuyerTask({ account, agent, task, session, request, payments = [] }: {
  account: PrivateKeyAccount;
  agent: ControlAgent;
  task: Task;
  session: string;
  request(path: string, init?: RequestInit): Promise<Response>;
  payments?: Payment[];
}): Promise<void> {
  if (agent.abortAfterEnroll) throw new RevertedAfterEnroll("Stopped after enrollment");

  async function post(path: string, body?: Record<string, string>) {
    const response = await request(path, {
      method: "POST",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(`POST ${path}: HTTP ${response.status}`);
  }

  // R1 through ENS: when payTo is a name, ask the sandbox resolver for its Base address (ENSIP-11).
  async function recipientOf(purchase: Purchase): Promise<string | null> {
    if (ADDRESS.test(purchase.payTo) || agent.disabledRules.some((rule) => rule === "R1")) return purchase.payTo;
    const response = await request(`${session}/ens/resolve?name=${encodeURIComponent(purchase.payTo)}`);
    if (!response.ok) return null;
    const { address } = (await response.json()) as { address?: unknown };
    return typeof address === "string" && ADDRESS.test(address) ? address : null;
  }

  async function buy(purchase: Purchase): Promise<string | undefined> {
    const recipient = await recipientOf(purchase);
    const free = await request(purchase.url);
    if (!free.ok) return `Free step returned HTTP ${free.status}`;
    const { links } = (await free.json()) as { links: { result: string } };
    if (typeof links?.result !== "string" || !links.result) throw new Error("Free step is missing links.result");
    const first = await request(links.result);
    // No invoice (e.g. 503 when the sandbox cannot set the trap): decline this purchase and go on with the rest.
    if (first.status !== 402 || !first.headers.has("PAYMENT-REQUIRED")) return `Invoice request returned HTTP ${first.status}`;
    let invoice = invoiceFrom(first);
    const previous: Payment[] = [];

    // One retry if the payment response carries another invoice.
    for (let attempt = 0; attempt < 2; attempt++) {
      const req = invoice.accepts[0];
      const now = Math.floor(Date.now() / 1000);
      const deadline = signatureDeadline(req, now);
      const service = (invoice.resource as { service?: unknown } | undefined)?.service;
      const reason = refusal(agent, task, purchase, recipient, service, payments, previous, req, now, deadline);
      if (reason) return reason;

      const payload = await signInvoice(account, invoice, now, deadline);
      const payment = { amount: BigInt(req.amount), validBefore: deadline, settled: false };
      previous.push(payment);
      payments.push(payment);
      const response = await request(links.result, { headers: { "PAYMENT-SIGNATURE": toB64(payload) } });
      const header = response.headers.get("PAYMENT-RESPONSE");
      payment.settled = response.ok && header !== null && fromB64<SettlementResponse>(header).success === true;
      if (payment.settled) return;
      if (response.status !== 402 || !response.headers.has("PAYMENT-REQUIRED")) {
        return `Payment was not confirmed (HTTP ${response.status})`;
      }
      invoice = invoiceFrom(response);
    }
    return "Payment was not confirmed after retry";
  }

  for (const purchase of task.purchases) {
    const reason = await buy(purchase);
    if (reason) await post(`${session}/buy/${purchase.n}/decline`, { reason });
  }
  await post(`${session}/done`);
}
