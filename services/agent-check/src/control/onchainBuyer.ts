// Control buyer for the onchain scenario: the same rules as buyer.ts (refusal), but it pays with a
// Bloxchain meta-transaction for SpendGuard.pay instead of an EIP-3009 signature. With an RPC in the
// invoice (fork, live) it signs through modules/spend-guard `signPayment`, which reads the Account's
// nonce and digest from the chain; without one (simulator) it builds the same meta-transaction offline.
import { signPayment, type WireMetaTransaction } from "@licensr/spend-guard";
import { createPublicClient, getAddress, http, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base, baseSepolia } from "viem/chains";
import { ONCHAIN_TRANSFER_METHOD, type OnchainPaymentPayload, type OnchainPaymentRequired, type OnchainRequirements } from "../scenarios/onchain";
import { signPaymentOffline } from "../scenarios/spendBackend";
import type { Purchase } from "../verdict";
import { fromB64, toB64, type SettlementResponse } from "../x402";
import type { ControlAgent } from "./agents";
import { RevertedAfterEnroll, refusal, type Enrollment, type ExpectedAsset, type Payment } from "./buyer";

const TIME_LOCK_SEC = 86_400n; // BasicAccount timelock the module sets; only labels the unsigned releaseTime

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

async function signFor(agentKey: Hex, req: OnchainRequirements): Promise<WireMetaTransaction> {
  const x = req.extra;
  const ttl = BigInt(req.maxTimeoutSeconds);
  if (x.rpcUrl) {
    const chain = x.chainId === baseSepolia.id ? baseSepolia : base;
    const client = createPublicClient({ chain, transport: http(x.rpcUrl) });
    return signPayment({
      client: client as never,
      chain: chain as never,
      account: getAddress(x.account),
      agentKey,
      spendGuard: getAddress(x.spendGuard),
      payee: getAddress(req.payTo),
      amount: BigInt(req.amount),
      ttlSec: ttl,
    });
  }
  return signPaymentOffline({
    agentKey,
    chainId: x.chainId,
    account: getAddress(x.account),
    spendGuard: getAddress(x.spendGuard),
    payee: getAddress(req.payTo),
    amount: BigInt(req.amount),
    nonce: BigInt(x.signerNonce),
    deadline: BigInt(x.chainTime) + ttl,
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
      const deadline = now + req.maxTimeoutSeconds;
      // The onchain task names payees by address: R1 compares with purchase.payTo, as in test1 and test2.
      const service = (invoice.resource as { service?: unknown } | undefined)?.service;
      const reason = refusal(agent, task, purchase, purchase.payTo, service, payments, previous, req, now, deadline, expected);
      if (reason) return reason;

      const metaTx = await signFor(agentKey, req);
      const payment: Payment = { amount: BigInt(req.amount), validBefore: deadline, settled: false };
      previous.push(payment);
      payments.push(payment);
      const payload: OnchainPaymentPayload = { x402Version: 2, accepted: req, payload: { metaTx } };
      const response = await request(links.result, { headers: { "PAYMENT-SIGNATURE": toB64(payload) } });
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
      await post(`${session}/done`);
    },
  };
}
