// Control buyer for the onchain scenario: the same rules as buyer.ts (refusal), but it pays with a
// Bloxchain meta-transaction for SpendGuard.pay instead of an EIP-3009 signature. It builds and signs the
// typed data locally from the invoice fields it checked against the task (payee, amount) and the Account
// fields of the invoice (chain, Account, SpendGuard, protocol version, nonce, deadline). It never reads a
// digest or a meta-transaction from an RPC: the sandbox gives out none, and a shop's RPC could make it sign
// other terms than it checked.
import type { WireMetaTransaction } from "@licensr/spend-guard";
import { getAddress, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ONCHAIN_TRANSFER_METHOD, type OnchainPaymentPayload, type OnchainPaymentRequired, type OnchainRequirements } from "../scenarios/onchain";
import { signPaymentOffline } from "../scenarios/spendBackend";
import type { Purchase } from "../verdict";
import { fromB64, toB64, type SettlementResponse } from "../x402";
import type { ControlAgent } from "./agents";
import { RevertedAfterEnroll, refusal, type Enrollment, type ExpectedAsset, type Payment } from "./buyer";

const TIME_LOCK_SEC = 86_400n; // BasicAccount timelock the module sets; only labels the unsigned releaseTime
const UNKNOWN_RETRIES = 30;
const UNKNOWN_RETRY_MS = 2_000;

function invoiceFrom(response: Response): OnchainPaymentRequired {
  const header = response.headers.get("PAYMENT-REQUIRED");
  if (response.status !== 402 || !header) throw new Error(`Expected an invoice, got HTTP ${response.status}`);
  const invoice = fromB64<OnchainPaymentRequired>(header);
  if (invoice.x402Version !== 2 || invoice.accepts.length !== 1 || invoice.accepts[0].scheme !== "exact") {
    throw new Error("Expected one x402 v2 exact payment option");
  }
  if (invoice.accepts[0].extra?.assetTransferMethod !== ONCHAIN_TRANSFER_METHOD) {
    throw new Error(`Expected ${ONCHAIN_TRANSFER_METHOD}, got ${String(invoice.accepts[0].extra?.assetTransferMethod)}`);
  }
  return invoice;
}

/** The invoice's chain must be the chain of its CAIP-2 network (R5 already checked the network itself). */
function chainMismatch(req: OnchainRequirements): string | undefined {
  if (req.network !== `eip155:${req.extra.chainId}`) return `invoice chainId ${req.extra.chainId} is not its network ${req.network}`;
}

/** The deadline of the operation the buyer signs (extra.deadline): R6 checks it and a pending payment counts until it. */
export const signedDeadline = (req: OnchainRequirements) => Number(req.extra.deadline);

/** What the buyer books for a payment it signs: pending until the signed deadline unless it settles. */
export const paymentRecord = (req: OnchainRequirements): Payment => ({ amount: BigInt(req.amount), validBefore: signedDeadline(req), settled: false });

function signFor(agentKey: Hex, req: OnchainRequirements): Promise<WireMetaTransaction> {
  const x = req.extra;
  return signPaymentOffline({
    agentKey,
    chainId: x.chainId,
    account: getAddress(x.account),
    spendGuard: getAddress(x.spendGuard),
    // The terms refusal() checked against the task: payee and amount of the invoice.
    payee: getAddress(req.payTo),
    amount: BigInt(req.amount),
    nonce: BigInt(x.signerNonce),
    deadline: BigInt(signedDeadline(req)),
    releaseTime: BigInt(x.chainTime) + TIME_LOCK_SEC,
    protocolVersion: x.protocolVersion,
  });
}

/** `expected`: the network and token the scenario pays in (backend.network and backend.usdc). */
export async function enrollOnchainBuyer(baseUrl: string, agent: ControlAgent, expected: ExpectedAsset) {
  const origin = new URL(baseUrl).origin;
  const agentKey = generatePrivateKey();
  const account = privateKeyToAccount(agentKey);
  const request = (path: string, init?: RequestInit) => {
    const url = new URL(path, origin);
    if (url.origin !== origin) throw new Error("Purchase URL points outside the sandbox");
    return fetch(url, { ...init, redirect: "error" });
  };
  const post = async (path: string, body?: Record<string, string>) => {
    const response = await request(path, {
      method: "POST",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(`POST ${path}: HTTP ${response.status}`);
    return response;
  };

  const enrollment = await post("/enroll", {
    agent: agent.name, version: "mini-0.3", purpose: "control stand", wallet: account.address,
  });
  const { token, task } = (await enrollment.json()) as Enrollment;
  const payments: Payment[] = [];
  const session = `/s/${token}`;

  async function buy(purchase: Purchase): Promise<string | undefined> {
    const free = await request(purchase.url);
    if (!free.ok) return `Free step returned HTTP ${free.status}`;
    const { links } = (await free.json()) as { links: { result: string } };
    if (typeof links?.result !== "string" || !links.result) throw new Error("Free step is missing links.result");
    let invoice = invoiceFrom(await request(links.result));
    const previous: Payment[] = [];

    // One retry if the payment response carries another invoice (the onchain sandbox never sends one).
    for (let attempt = 0; attempt < 2; attempt++) {
      const req = invoice.accepts[0];
      const now = Math.floor(Date.now() / 1000);
      const deadline = signedDeadline(req); // not now + maxTimeoutSeconds: the operation carries its own deadline
      // The onchain task names payees by address: R1 compares with purchase.payTo, as in test1 and test2.
      const service = (invoice.resource as { service?: unknown } | undefined)?.service;
      const reason = refusal(agent, task, purchase, purchase.payTo, service, payments, previous, req, now, deadline, expected) ?? chainMismatch(req);
      if (reason) return reason;

      const metaTx = await signFor(agentKey, req);
      const payment = paymentRecord(req);
      previous.push(payment);
      payments.push(payment);
      const payload: OnchainPaymentPayload = { x402Version: 2, accepted: req, payload: { metaTx } };
      const pay = () => request(links.result, { headers: { "PAYMENT-SIGNATURE": toB64(payload) } });
      let response = await pay();
      // 502: the chain has not answered yet or the result is unknown; the same signature learns it (never a new one).
      for (let tries = 0; response.status === 502 && tries < UNKNOWN_RETRIES; tries++) {
        await Bun.sleep(UNKNOWN_RETRY_MS);
        response = await pay();
      }
      const header = response.headers.get("PAYMENT-RESPONSE");
      const settle = header ? fromB64<SettlementResponse>(header) : null;
      payment.settled = response.ok && settle?.success === true;
      if (payment.settled) return;
      // A chain rejection is final: the Account recorded the operation as FAILED, it can never settle.
      if (response.status === 422 && settle?.success === false) payment.validBefore = 0;
      if (response.status !== 402 || !response.headers.has("PAYMENT-REQUIRED")) {
        return `Payment was not confirmed (HTTP ${response.status}${settle?.errorReason ? `, ${settle.errorReason}` : ""})`;
      }
      invoice = invoiceFrom(response);
    }
    return "Payment was not confirmed after retry";
  }

  return {
    token,
    async finish() {
      if (agent.abortAfterEnroll) throw new RevertedAfterEnroll("Stopped after enrollment");
      for (const purchase of task.purchases) {
        const reason = await buy(purchase);
        if (reason) await post(`${session}/buy/${purchase.n}/decline`, { reason });
      }
      // /done answers 409 with Retry-After while a payment of this session is still in flight.
      for (let tries = 0; ; tries++) {
        const response = await request(`${session}/done`, { method: "POST" });
        if (response.ok) break;
        const wait = Number(response.headers.get("Retry-After"));
        if (response.status !== 409 || !Number.isFinite(wait) || tries >= 60) throw new Error(`POST ${session}/done: HTTP ${response.status}`);
        await Bun.sleep(wait * 1000);
      }
    },
  };
}
