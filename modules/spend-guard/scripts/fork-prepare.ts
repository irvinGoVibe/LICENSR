// Prepares a LOCAL Anvil fork of Base mainnet for the demo (STORY-0003). Never touches a real network:
// it refuses to run unless the node answers anvil_* methods.
//
//   anvil --fork-url https://mainnet.base.org --chain-id 8453 --port 8547
//   SPEND_GUARD_ARTIFACT=…/out/SpendGuard.sol/SpendGuard.json npm run fork-prepare > .env.fork
//
// Creates throwaway keys, gives them ETH (anvil_setBalance) and USDC (anvil_dealERC20), deploys
// SpendGuard(usdc, licensr) from a Foundry artifact and prints env lines for scripts/demo.ts.
import { readFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, parseEther, toHex, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { base } from 'viem/chains';
import { USDC_BY_CHAIN } from '../src/constants.js';

const rpc = process.env.SPEND_RPC_URL || 'http://127.0.0.1:8547';
const artifactPath = process.env.SPEND_GUARD_ARTIFACT;
if (!artifactPath) throw new Error('SPEND_GUARD_ARTIFACT must point to the Foundry artifact SpendGuard.json');
const artifact = JSON.parse(readFileSync(artifactPath, 'utf8')) as { abi: unknown[]; bytecode: { object: Hex } };

const transport = http(rpc);
const client = createPublicClient({ chain: base, transport });
const anvil = (method: string, params: unknown[]) => client.request({ method: method as never, params: params as never });
try {
  await anvil('anvil_nodeInfo', []);
} catch {
  throw new Error(`${rpc} is not an Anvil node; fork-prepare only runs against a local fork`);
}

const keys = {
  LICENSR_PRIVATE_KEY: generatePrivateKey(),
  MODULE_BROADCASTER_KEY: generatePrivateKey(),
  AGENT_PRIVATE_KEY: generatePrivateKey(),
};
const licensr = privateKeyToAccount(keys.LICENSR_PRIVATE_KEY);
const broadcaster = privateKeyToAccount(keys.MODULE_BROADCASTER_KEY);
const usdc = USDC_BY_CHAIN[base.id]!;
for (const a of [licensr.address, broadcaster.address]) await anvil('anvil_setBalance', [a, toHex(parseEther('1'))]);
await anvil('anvil_dealERC20', [licensr.address, usdc, toHex(10_000_000n)]); // 10 USDC

const wallet = createWalletClient({ chain: base, transport, account: licensr });
const hash = await wallet.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [usdc, licensr.address] });
const receipt = await client.waitForTransactionReceipt({ hash });
if (!receipt.contractAddress) throw new Error('SpendGuard deployment failed');

const lines = {
  SPEND_LOCAL_FORK: '1',
  SPEND_RPC_URL: rpc,
  SPEND_GUARD_ADDRESS: receipt.contractAddress,
  ...keys,
  SPEND_RECOVERY_ADDRESS: privateKeyToAccount(generatePrivateKey()).address,
  DEMO_PAYEE: privateKeyToAccount(generatePrivateKey()).address,
  SPEND_CONFIRMATIONS: '1',
};
for (const [k, v] of Object.entries(lines)) console.log(`${k}=${v}`);
