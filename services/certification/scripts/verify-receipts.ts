import 'dotenv/config';
import { getAddress, isHexString, JsonRpcProvider } from 'ethers';
import { parseArgs } from 'node:util';
import { BASE_SEPOLIA, baseNetwork, requireEnv } from '../src/config.js';
import { BASE_EAS_GRAPHQL } from '../src/holders.js';
import { recountReceipts, type RecountSchemas } from '../src/receipt-recount.js';
import { EAS, ZERO_BYTES32 } from '../src/sdk.js';

function requireSchemaUid(name: string) {
  const uid = requireEnv(name).trim().toLowerCase();
  if (!isHexString(uid, 32) || uid === ZERO_BYTES32) throw new Error(`${name} must be a nonzero bytes32 UID`);
  return uid;
}

async function main() {
  const { values } = parseArgs({ options: { 'certificate-uid': { type: 'string' } } });
  const certificateUid = values['certificate-uid'];
  if (certificateUid !== undefined && !isHexString(certificateUid, 32)) throw new Error('Expected a bytes32 --certificate-uid');
  const network = baseNetwork();
  const attester = getAddress(requireEnv('LICENSR_ATTESTER').trim());
  const schemaUids: RecountSchemas = {
    receiptBatch: requireSchemaUid('SCHEMA_UID_RECEIPT_BATCH'),
    certificateStats: requireSchemaUid('SCHEMA_UID_CERTIFICATE_STATS'),
    issuerStats: requireSchemaUid('SCHEMA_UID_ISSUER_STATS'),
    agent: requireSchemaUid('SCHEMA_UID_AGENT'),
    master: requireSchemaUid('SCHEMA_UID_MASTER'),
  };
  const allowlist = process.env.RECEIPT_ACCEPTORS?.trim();
  const acceptors = allowlist
    ? new Set(allowlist.split(',').map((address) => getAddress(address.trim()).toLowerCase()))
    : undefined;
  const provider = new JsonRpcProvider(process.env.RPC_URL || network.rpcUrl, Number(network.chainId));
  try {
    if ((await provider.getNetwork()).chainId !== network.chainId) throw new Error('RPC chainId does not match CHAIN_ID');
    const eas = new EAS(process.env.EAS_ADDRESS || network.easAddress);
    eas.connect(provider);
    const report = await recountReceipts({
      chainId: Number(network.chainId), schemaUids, attester, certificateUid, acceptors,
      indexerUrl: process.env.EAS_GRAPHQL_URL
        || (network.chainId === BASE_SEPOLIA.chainId ? 'https://base-sepolia.easscan.org/graphql' : BASE_EAS_GRAPHQL),
      chain: {
        async getAttestation(uid) {
          const row = await eas.getAttestation(uid);
          return row.uid === ZERO_BYTES32 ? null : row;
        },
      },
    });
    console.log(JSON.stringify(report, null, 2));
    if (report.status === 'fail') process.exitCode = 1;
  } finally {
    provider.destroy();
  }
}

main().catch((error: unknown) => {
  console.log(JSON.stringify({ status: 'fail', reasons: [error instanceof Error ? error.message : String(error)] }, null, 2));
  process.exitCode = 1;
});
