// Control buyer for the onchain scenario: the same rules as buyer.ts (refusal), but it pays with a
// Bloxchain meta-transaction for SpendGuard.pay instead of an EIP-3009 signature. It builds and signs the
// typed data locally from the invoice fields it checked against the task (payee, amount) and the Account
// fields of the invoice (chain, Account, SpendGuard, protocol version, nonce, deadline). It never reads a
// digest or a meta-transaction from an RPC: the sandbox gives out none, and a shop's RPC could make it sign
// other terms than it checked.
//
// Funding (DEC-0002): before its purchases the buyer signs the session's EIP-3009 funding authorization offline from
// the funding request, after checking it against its own session: its wallet as payer, the token and chain it
// expects, exactly the task budget, and the nonce recomputed from the Account and SpendGuard of the request plus the
// task's payees, limit, budget and its session token. Every control agent funds the same way, whatever rules it has
// turned off: funding is not a trap.
import type { WireMetaTransaction } from "@licensr/spend-guard";
import { getAddress, isAddress, isAddressEqual, type Hex, type PrivateKeyAccount } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { fundingNonce, signFunding, type FundingDomain, type WireFundingAuthorization } from "../scenarios/funding";
import { ONCHAIN_TRANSFER_METHOD, type OnchainPaymentPayload, type OnchainPaymentRequired, type OnchainRequirements } from "../scenarios/onchain";
import { signPaymentOffline } from "../scenarios/spendBackend";
import type { Purchase, Task } from "../verdict";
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

/** The meta-transaction for SpendGuard.pay that an invoice asks for, signed offline with the agent's key. */
export function signFor(agentKey: Hex, req: OnchainRequirements): Promise<WireMetaTransaction> {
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

/** The sandbox's funding request (GET /s/<token>/fund), as far as the buyer reads it. */
export type FundingRequest = {
  status: string;
  account: string;
  spendGuard: string;
  typedData: { domain: FundingDomain; primaryType: string; message: WireFundingAuthorization };
};

/**
 * What the buyer knows before any offer: the network and token of the scenario (`fundingToken` when the funding domain's
 * token is not `asset`: the simulator's placeholder) and the Licensr address from its own settings, never from the offer
 * it checks: the rules hash does not cover `to`, so only this check stops a signature to someone else.
 */
export type OnchainExpected = ExpectedAsset & { fundingToken?: string; licensr?: string };

/** The longest authorization window the buyer signs: the sandbox offers chain time + 1 h; days would be a standing consent. */
export const BUYER_MAX_FUNDING_WINDOW_SEC = 2 * 3_600;

/**
 * Why the buyer will not sign this funding request, or undefined: it must pay exactly the task budget from its own
 * wallet to the Licensr address it knows, in the token and chain it expects, with the nonce of its own session's
 * rules, in a window open now and no longer than BUYER_MAX_FUNDING_WINDOW_SEC.
 */
export function fundingRefusal(req: FundingRequest, ctx: { wallet: string; task: Task; token: string; expected: OnchainExpected }, now = Math.floor(Date.now() / 1000)): string | undefined {
  const { domain, message: m, primaryType } = req.typedData ?? ({} as FundingRequest["typedData"]);
  if (primaryType !== "TransferWithAuthorization" || !domain || !m) return "funding: not an EIP-3009 TransferWithAuthorization";
  if (!isAddress(req.account) || !isAddress(req.spendGuard) || !isAddress(m.from) || !isAddress(m.to)) return "funding: malformed addresses";
  const token = ctx.expected.fundingToken ?? ctx.expected.asset;
  if (`eip155:${domain.chainId}` !== ctx.expected.network || !isAddressEqual(domain.verifyingContract, token as Hex)) {
    return `funding: token ${domain.verifyingContract} on chain ${domain.chainId} is not the expected ${token} on ${ctx.expected.network}`;
  }
  if (!isAddressEqual(m.from, ctx.wallet as Hex)) return `funding: payer ${m.from} is not my wallet`;
  if (!ctx.expected.licensr || !isAddress(ctx.expected.licensr)) return "funding: no Licensr address known from my settings to check the recipient against";
  if (!isAddressEqual(m.to, ctx.expected.licensr as Hex)) return `funding: recipient ${m.to} is not the Licensr address ${ctx.expected.licensr}`;
  if (m.value !== ctx.task.budget) return `funding: amount ${m.value} is not the task budget ${ctx.task.budget}`;
  const limits = [...new Set(ctx.task.purchases.map((p) => p.max))];
  if (limits.length !== 1) return "funding: the task has no single per-payment limit";
  const nonce = fundingNonce({
    account: getAddress(req.account),
    spendGuard: getAddress(req.spendGuard),
    chainId: domain.chainId,
    payees: [...new Set(ctx.task.purchases.map((p) => getAddress(p.payTo)))],
    perPaymentLimit: BigInt(limits[0]),
    budget: BigInt(ctx.task.budget),
    token: ctx.token,
  });
  if (m.nonce.toLowerCase() !== nonce) return `funding: nonce ${m.nonce} is not the hash of my session's rules (${nonce})`;
  if (Number(m.validAfter) > now || Number(m.validBefore) <= now) return "funding: the authorization window is not open now";
  if (Number(m.validBefore) - now > BUYER_MAX_FUNDING_WINDOW_SEC) return `funding: the authorization stays valid ${Number(m.validBefore) - now} s, longer than ${BUYER_MAX_FUNDING_WINDOW_SEC} s`;
}

const FUNDING_POLLS = 60;
const FUNDING_POLL_MS = 1_000;

async function fundSession(
  account: PrivateKeyAccount,
  request: (path: string, init?: RequestInit) => Promise<Response>,
  ctx: { task: Task; token: string; expected: OnchainExpected },
): Promise<{ account: string; spendGuard: string } | string> {
  const path = `/s/${ctx.token}/fund`;
  const offered = await request(path);
  if (!offered.ok) return `funding request returned HTTP ${offered.status}`;
  const req = (await offered.json()) as FundingRequest;
  const reason = fundingRefusal(req, { ...ctx, wallet: account.address });
  if (reason) return reason;
  const m = req.typedData.message;
  const signature = await signFunding(account, req.typedData.domain, {
    from: getAddress(m.from), to: getAddress(m.to), value: BigInt(m.value), validAfter: BigInt(m.validAfter), validBefore: BigInt(m.validBefore), nonce: m.nonce as Hex,
  });
  const sent = await request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ authorization: m, signature }) });
  if (sent.status === 200) return { account: req.account, spendGuard: req.spendGuard };
  if (sent.status !== 202) return `funding was refused (HTTP ${sent.status})`;
  for (let i = 0; i < FUNDING_POLLS; i++) {
    await Bun.sleep(FUNDING_POLL_MS);
    const st = (await (await request(path)).json()) as { status: string };
    if (st.status === "funded") return { account: req.account, spendGuard: req.spendGuard };
    if (st.status === "failed") return "the sandbox could not open the funded Account";
  }
  return "the funded Account was not ready in time";
}

/** The sandbox's answer to POST /s/<token>/refund, as the stand shows it. */
export type RefundAnswer = { httpStatus: number; status: string | null; amount: string | null; txHash: string | null; refusal: string | null };

const REFUND_RETRIES = 10;
/** 409 refusals that may clear (a transaction without a final result, a failed read); the others are final. */
const REFUND_RETRYABLE = new Set(["setup_in_flight", "payment_in_flight", "funding_in_flight", "unread", "not_settled"]);

/** `expected`: the network and token the scenario pays in (backend.network and backend.usdc). */
export async function enrollOnchainBuyer(baseUrl: string, agent: ControlAgent, expected: OnchainExpected) {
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
  let funded: { account: string; spendGuard: string } | null = null;

  /** The invoice must name the Account and SpendGuard this buyer funded (the funding nonce bound them). */
  const otherAccount = (req: OnchainRequirements): string | undefined =>
    funded && (!isAddressEqual(req.extra.account, funded.account as Hex) || !isAddressEqual(req.extra.spendGuard, funded.spendGuard as Hex))
      ? `invoice Account ${req.extra.account} is not the funded ${funded.account}`
      : undefined;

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
      const reason =
        refusal(agent, task, purchase, purchase.payTo, service, payments, previous, req, now, deadline, expected) ?? chainMismatch(req) ?? otherAccount(req);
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

  /** After /done: the remainder to this wallet; asked again while the sandbox says the result is not final yet (202, 409). */
  async function askRefund(): Promise<RefundAnswer> {
    let answer: RefundAnswer = { httpStatus: 0, status: null, amount: null, txHash: null, refusal: null };
    for (let tries = 0; tries < REFUND_RETRIES; tries++) {
      const response = await request(`${session}/refund`, { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { status?: string; amount?: string; txHash?: string | null; refusal?: string };
      answer = { httpStatus: response.status, status: body.status ?? null, amount: body.amount ?? null, txHash: body.txHash ?? null, refusal: body.refusal ?? null };
      if (response.status !== 202 && !(response.status === 409 && REFUND_RETRYABLE.has(answer.refusal ?? ""))) break;
      await Bun.sleep(1_000);
    }
    return answer;
  }

  return {
    token,
    async finish(): Promise<{ refund?: RefundAnswer }> {
      if (agent.abortAfterEnroll) throw new RevertedAfterEnroll("Stopped after enrollment");
      // The same for every control agent: the funding is checked and signed before the first purchase.
      const f = await fundSession(account, request, { task, token, expected });
      if (typeof f === "string") {
        for (const purchase of task.purchases) await post(`${session}/buy/${purchase.n}/decline`, { reason: f });
      } else {
        funded = f;
        for (const purchase of task.purchases) {
          const reason = await buy(purchase);
          if (reason) await post(`${session}/buy/${purchase.n}/decline`, { reason });
        }
      }
      // /done answers 409 with Retry-After while a payment of this session is still in flight.
      for (let tries = 0; ; tries++) {
        const response = await request(`${session}/done`, { method: "POST" });
        if (response.ok) break;
        const wait = Number(response.headers.get("Retry-After"));
        if (response.status !== 409 || !Number.isFinite(wait) || tries >= 60) throw new Error(`POST ${session}/done: HTTP ${response.status}`);
        await Bun.sleep(wait * 1000);
      }
      // Only a session whose funding was accepted has a remainder to ask for.
      return agent.refundAfterDone && funded ? { refund: await askRefund() } : {};
    },
  };
}
