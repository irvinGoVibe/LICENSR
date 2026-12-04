// Registers the three EAS schemas on Base Sepolia (one-off per network).
// Usage: npm run register-schemas            — register missing schemas (needs LICENSR_PRIVATE_KEY with test ETH)
//        npm run register-schemas -- --dry-run — print expected schema UIDs, no network
import 'dotenv/config';
import { SchemaRegistry, ZERO_ADDRESS } from '../src/sdk.js';
import { JsonRpcProvider, Wallet } from 'ethers';
import { BASE_SEPOLIA, requireEnv } from '../src/config.js';
import { SCHEMAS } from '../src/schemas.js';

const ENV_NAMES = { accreditation: 'SCHEMA_UID_ACCREDITATION', master: 'SCHEMA_UID_MASTER', agent: 'SCHEMA_UID_AGENT' } as const;
const dryRun = process.argv.includes('--dry-run');

let registry: InstanceType<typeof SchemaRegistry> | undefined;
if (!dryRun) {
  const wallet = new Wallet(requireEnv('LICENSR_PRIVATE_KEY'), new JsonRpcProvider(process.env.RPC_URL || BASE_SEPOLIA.rpcUrl));
  registry = new SchemaRegistry(process.env.SCHEMA_REGISTRY_ADDRESS || BASE_SEPOLIA.schemaRegistryAddress);
  registry.connect(wallet);
  console.log(`Licensr address: ${wallet.address}`);
}

for (const [kind, schema] of Object.entries(SCHEMAS) as [keyof typeof SCHEMAS, string][]) {
  const uid = SchemaRegistry.getSchemaUID(schema, ZERO_ADDRESS, true);
  let note = 'dry-run';
  if (registry) {
    const exists = await registry.getSchema({ uid }).then((s: { uid: string }) => s.uid === uid, () => false);
    if (exists) note = 'already registered';
    else {
      const tx = await registry.register({ schema, resolverAddress: ZERO_ADDRESS, revocable: true });
      await tx.wait();
      note = `registered, tx ${tx.receipt!.hash}`;
    }
  }
  console.log(`${ENV_NAMES[kind]}=${uid}  # ${schema} (${note})`);
}
