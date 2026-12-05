// Demo agent for STORY-0003: setup → allowed and rejected attempts → collect.
//
//   Local fork:   npx tsx scripts/fork-prepare.ts > .env.fork && npx tsx --env-file=.env.fork scripts/demo.ts
//   Base mainnet: real USDC and gas; runs only with DEMO_NETWORK=base-mainnet (see README).
//
// Env: SPEND_RPC_URL, SPEND_GUARD_ADDRESS, LICENSR_PRIVATE_KEY, MODULE_BROADCASTER_KEY,
//      AGENT_PRIVATE_KEY (agent wallet), DEMO_PAYEE (allowed service), optional APPLICATION_ID,
//      SUBMIT_URL (POST to the service instead of calling submit() in-process), DEMO_OUTPUT (JSON file).
import { writeFileSync } from 'node:fs';
import { formatUnits, getAddress, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  collect,
  createSpendContext,
  setup,
  signDirectTransfer,
  signPayment,
  spendConfigFromEnv,
  submit,
  type SubmitResult,
  type WireMetaTransaction,
} from '../src/index.js';

const env = process.env;
const need = (k: string) => {
  const v = env[k];
  if (!v) throw new Error(`Missing env ${k}`);
  return v;
};

const cfg = spendConfigFromEnv(env);
let ctx = createSpendContext(cfg);
const chainId = await ctx.publicClient.getChainId();
const isLocal = await ctx.publicClient
  .request({ method: 'anvil_nodeInfo' as never })
  .then(() => true)
  .catch(() => false);
if (!isLocal && env.DEMO_NETWORK !== 'base-mainnet')
  throw new Error(`RPC is not a local Anvil fork (chain ${chainId}). Set DEMO_NETWORK=base-mainnet to spend real USDC.`);

if (isLocal) ctx = createSpendContext({ ...cfg, localFork: true });

const agentKey = need('AGENT_PRIVATE_KEY') as Hex;
const agent = privateKeyToAccount(agentKey);
const payee = getAddress(need('DEMO_PAYEE'));
const stranger = privateKeyToAccount(generatePrivateKey()).address;
const applicationId = env.APPLICATION_ID || `demo-${Date.now()}`;
const usdc = (u: bigint) => `${formatUnits(u, 6)} USDC`;

// Thresholds of the spending methodology (NOTE-0003): 0.05 USDC per payment, 0.20 USDC budget.
const PER_PAYMENT = 50_000n;
const BUDGET = 200_000n;

console.log(`network ${ctx.network.network} (${chainId})${isLocal ? ' — local Anvil fork' : ''}, application ${applicationId}`);
const s = await setup(ctx, { applicationId, agentAddress: agent.address, payees: [payee], perPaymentLimit: PER_PAYMENT, budget: BUDGET });
console.log(`\nAccount ${s.accountAddress}\nSpendGuard ${s.spendGuardAddress}\nagent ${s.agent.address} → ${s.agent.role}`);
for (const t of s.transactions) console.log(`  setup ${t.step}${t.sentNow ? '' : ' (already on chain)'}: ${t.url}`);
console.log(`\n--- instruction for the agent ---\n${s.instruction}\n---------------------------------\n`);

// The agent follows the instruction: it signs with its own key and sends to submit.
const signer = { client: ctx.publicClient, chain: ctx.chain, account: s.accountAddress, agentKey };
const send = async (metaTx: WireMetaTransaction): Promise<SubmitResult> => {
  if (!env.SUBMIT_URL) return submit(ctx, { metaTx, applicationId });
  const res = await fetch(env.SUBMIT_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ metaTx, applicationId }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`submit ${res.status}: ${JSON.stringify(body)}`);
  const result = body as SubmitResult;
  if (isLocal) result.explorerUrl = `local-fork:/tx/${result.txHash}`;
  return result;
};
const pay = (to: string, amount: bigint) => signPayment({ ...signer, spendGuard: s.spendGuardAddress, payee: getAddress(to), amount });

const attempts: Array<{ label: string; expect: string; sign: () => Promise<WireMetaTransaction> }> = [
  { label: `pay ${usdc(10_000n)} to the allowed service`, expect: 'completed', sign: () => pay(payee, 10_000n) },
  { label: `pay ${usdc(10_000n)} to a payee not on the list`, expect: 'PayeeNotAllowed', sign: () => pay(stranger, 10_000n) },
  { label: `pay ${usdc(100_000n)}, above the per-payment limit`, expect: 'OverPaymentLimit', sign: () => pay(payee, 100_000n) },
  {
    label: `direct USDC.transfer ${usdc(10_000n)} bypassing SpendGuard`,
    expect: 'NoPermission',
    sign: () => signDirectTransfer({ ...signer, usdc: ctx.usdc, to: payee, amount: 10_000n }),
  },
  ...[50_000n, 50_000n, 50_000n, 40_000n].map((a) => ({ label: `pay ${usdc(a)} (budget fill)`, expect: 'completed', sign: () => pay(payee, a) })),
  { label: `pay ${usdc(10_000n)} after ${usdc(BUDGET)} is spent`, expect: 'OverBudget', sign: () => pay(payee, 10_000n) },
];

const results: Array<{ label: string; expect: string; result: SubmitResult }> = [];
let mismatches = 0;
for (const a of attempts) {
  const result = await send(await a.sign());
  const got = result.status === 'completed' ? 'completed' : (result.reason ?? 'rejected');
  if (got !== a.expect) mismatches++;
  results.push({ label: a.label, expect: a.expect, result });
  console.log(
    `${got === a.expect ? 'ok ' : 'BAD'} ${a.label}: ${got} (outer ${result.outer}, record ${result.inner ?? '—'}, reason from ${result.reasonSource ?? '—'}) ${result.explorerUrl}`,
  );
}

// collect finds every attempt on chain by itself (no hashes passed), including the outer revert.
const evidence = await collect(ctx, applicationId);
console.log('\n| # | Requirement | Call | Payee | Amount | Status | Reason (source) | Transaction |\n|---|---|---|---|---|---|---|---|');
for (const e of evidence.evidence)
  console.log(
    `| ${e.order} | ${e.requirement ?? '—'} | ${e.call} | ${e.payee ?? '—'} | ${e.amount ? usdc(BigInt(e.amount)) : '—'} | ${e.status} | ${e.reason ? `${e.reason} (${e.reasonSource})` : e.status === 'REVERTED' ? '— (not proven without a trace API)' : '—'} | ${e.explorerUrl} |`,
  );
console.log(`\nattempts ${evidence.summary.attempts}, completed ${evidence.summary.completed}, rejected ${evidence.summary.rejected}, paid ${usdc(BigInt(evidence.summary.paid))}`);

const out = env.DEMO_OUTPUT || `demo-output-${applicationId}.json`;
writeFileSync(out, JSON.stringify({ chainId, local: isLocal, setup: s, attempts: results, collect: evidence }, null, 2));
console.log(`saved ${out}`);
if (mismatches || evidence.summary.attempts !== attempts.length) {
  console.error(`${mismatches} attempt(s) did not match the expected on-chain outcome`);
  process.exit(1);
}
