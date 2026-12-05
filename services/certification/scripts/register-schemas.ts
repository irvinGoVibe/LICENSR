// Registers the EAS schemas on the network chosen by CHAIN_ID: 8453 Base mainnet (default) or 84532 Base Sepolia.
// Usage: npm run register-schemas            — register missing schemas (needs LICENSR_PRIVATE_KEY with ETH on that network)
//        npm run register-schemas -- --dry-run — print expected schema UIDs, no network
// RPC_URL / SCHEMA_REGISTRY_ADDRESS override the CHAIN_ID defaults; the RPC must report CHAIN_ID.
// Schema UIDs do not depend on the network. BUILDER_CODE adds the ERC-8021 suffix to registrations.
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { SchemaRegistry, ZERO_ADDRESS, ZERO_BYTES32 } from '../src/sdk.js';
import { JsonRpcProvider, Wallet, id, type TransactionReceipt } from 'ethers';
import type { Hex } from 'viem';
import { withBuilderCode } from '../src/builder-code.js';
import { baseNetwork, loadBuilderCode, requirePrivateKey } from '../src/config.js';
import { SCHEMAS, type SchemaKind } from '../src/schemas.js';

export const ENV_NAMES: Record<SchemaKind, string> = {
  accreditation: 'SCHEMA_UID_ACCREDITATION',
  master: 'SCHEMA_UID_MASTER',
  agent: 'SCHEMA_UID_AGENT',
  receiptBatch: 'SCHEMA_UID_RECEIPT_BATCH',
  certificateStats: 'SCHEMA_UID_CERTIFICATE_STATS',
  issuerStats: 'SCHEMA_UID_ISSUER_STATS',
};

/** `Registered` topics: current EAS (uid, registerer, SchemaRecord) and older deployments (uid, registerer). */
const REGISTERED_TOPICS = [
  id('Registered(bytes32,address,(bytes32,address,bool,string))'),
  id('Registered(bytes32,address)'),
];

export const schemaUid = (schema: string): string => SchemaRegistry.getSchemaUID(schema, ZERO_ADDRESS, true);

/** True only if the registry log of this receipt confirms `uid`. */
function confirmsRegistration(receipt: TransactionReceipt, registryAddress: string, uid: string): boolean {
  return receipt.status === 1 && receipt.logs.some((log) =>
    log.address.toLowerCase() === registryAddress.toLowerCase() &&
    REGISTERED_TOPICS.includes(log.topics[0]) &&
    log.topics[1]?.toLowerCase() === uid.toLowerCase());
}

/**
 * Registers missing schemas (revocable, no resolver) and reports each one. Stops on the first problem:
 * no contract at the registry address, an RPC or ABI error while reading, an unexpected record, or a
 * transaction without the registry's `Registered` event for the expected UID.
 */
export async function registerSchemas({ wallet, registryAddress, builderCode, report }: {
  wallet: Wallet;
  registryAddress: string;
  builderCode?: string;
  report: (kind: SchemaKind, uid: string, note: string) => void;
}): Promise<void> {
  const provider = wallet.provider;
  if (!provider) throw new Error('Wallet has no provider');
  if ((await provider.getCode(registryAddress)) === '0x') throw new Error(`No contract at SchemaRegistry address ${registryAddress}`);
  const registry = new SchemaRegistry(registryAddress);
  registry.connect(wallet);

  for (const [kind, schema] of Object.entries(SCHEMAS) as [SchemaKind, string][]) {
    const uid = schemaUid(schema);
    // A missing schema reads as an empty record (uid 0x0); RPC and decoding errors propagate.
    const record = await registry.contract.getSchema(uid);
    if (record.uid === uid) {
      if (record.schema !== schema || record.resolver !== ZERO_ADDRESS || !record.revocable)
        throw new Error(`SchemaRegistry record ${uid} does not match ${kind}`);
      report(kind, uid, 'already registered');
      continue;
    }
    if (record.uid !== ZERO_BYTES32) throw new Error(`SchemaRegistry returned record ${record.uid} for ${uid}`);

    const { data: request } = await registry.register({ schema, resolverAddress: ZERO_ADDRESS, revocable: true });
    const response = await wallet.sendTransaction({ ...request, data: withBuilderCode(request.data as Hex, builderCode) });
    const receipt = await response.wait();
    if (!receipt || !confirmsRegistration(receipt, registryAddress, uid))
      throw new Error(`Transaction ${response.hash} did not register ${kind} (${uid}) in SchemaRegistry ${registryAddress}`);
    report(kind, uid, `registered, tx ${receipt.hash}`);
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const network = baseNetwork();
  const builderCode = loadBuilderCode();
  const print = (kind: SchemaKind, uid: string, note: string) => console.log(`${ENV_NAMES[kind]}=${uid}  # ${SCHEMAS[kind]} (${note})`);
  if (dryRun) {
    for (const kind of Object.keys(SCHEMAS) as SchemaKind[]) print(kind, schemaUid(SCHEMAS[kind]), 'dry-run');
    return;
  }

  const privateKey = requirePrivateKey('LICENSR_PRIVATE_KEY');
  const provider = new JsonRpcProvider(process.env.RPC_URL || network.rpcUrl);
  const { chainId } = await provider.getNetwork();
  if (chainId !== network.chainId) throw new Error(`RPC_URL is on chain ${chainId}, but CHAIN_ID is ${network.chainId}`);
  const wallet = new Wallet(privateKey, provider);
  console.log(`Licensr address: ${wallet.address} (chain ${chainId}, builder code ${builderCode ?? 'none'})`);
  await registerSchemas({
    wallet, registryAddress: process.env.SCHEMA_REGISTRY_ADDRESS || network.schemaRegistryAddress, builderCode, report: print,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'register-schemas failed');
    process.exitCode = 1;
  });
}
