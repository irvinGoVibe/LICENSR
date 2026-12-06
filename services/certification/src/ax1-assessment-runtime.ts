import { createPrivateKey, sign } from 'node:crypto';
import { getAddress, Signature, verifyTypedData } from 'ethers';
import type { Ax1Assessment } from './ax1-assessment.js';
import { ax1PaymentReader } from './ax1-payment.js';
import { BASE, requireEnv, type RuntimeConfig } from './config.js';
import type { Chain } from './eas.js';
import { agentAttestParams, attestMessage, typesOf } from './requests.js';

export function loadAx1Assessment(env: NodeJS.ProcessEnv, config: RuntimeConfig, chain: Chain): Ax1Assessment | undefined {
  if (!env.AX1_AGENT_ASSESSMENT_MASTER_UID) return undefined;
  const masterUid = requireEnv('AX1_AGENT_ASSESSMENT_MASTER_UID', env).toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(masterUid)) throw new Error('Invalid AX1_AGENT_ASSESSMENT_MASTER_UID');
  const issuer = getAddress(requireEnv('AX1_AGENT_ASSESSMENT_ISSUER', env));
  const gatewayKey = createPrivateKey({
    key: Buffer.from(requireEnv('AX1_AGENT_ASSESSMENT_GATEWAY_KEY', env), 'base64'), format: 'der', type: 'pkcs8',
  });
  if (gatewayKey.asymmetricKeyType !== 'ed25519') throw new Error('AX1 signer gateway requires an Ed25519 key');
  const signerUrl = 'https://console.ax1.vc/api/partners/licensr/sign-agent-certificate';
  return {
    masterUid, issuer, payment: ax1PaymentReader(config.rpcUrl),
    async sign(fields) {
      const delegated = await chain.getDelegated();
      const domain = delegated.getDomainTypedData();
      if (BigInt(domain.chainId) !== BASE.chainId || getAddress(domain.verifyingContract) !== getAddress(config.easAddress))
        throw new Error('Issuer signer expected the Base EAS domain');
      const deadline = Math.floor(Date.now() / 1000) + 900;
      const params = agentAttestParams(fields, config.schemaUids);
      const nonce = await chain.getNonce(issuer);
      const raw = { attester: issuer, ...attestMessage(params, nonce, BigInt(deadline)) };
      const { primaryType, types } = typesOf(delegated, 'attestType');
      const declared = types[primaryType] as { name: keyof typeof raw; type: string }[];
      const message = Object.fromEntries(declared.map(({ name }) => [name, typeof raw[name] === 'bigint' ? raw[name].toString() : raw[name]]));
      const body = JSON.stringify({
        masterUid, recipient: params.recipient, data: params.data, nonce: nonce.toString(),
        expiresAt: fields.expiresAt, deadline,
      });
      const response = await fetch(signerUrl, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12_000),
        headers: { 'content-type': 'application/json',
          'x-licensr-signature': sign(null, Buffer.from(body), gatewayKey).toString('base64url') },
        body,
      });
      if (!response.ok) throw new Error('AX1 issuer wallet did not sign the certificate.');
      const { signature } = await response.json() as { signature?: string };
      if (!signature || getAddress(verifyTypedData(domain, { [primaryType]: declared }, message, signature)) !== issuer)
        throw new Error('AX1 issuer wallet returned an invalid signature.');
      const { v, r, s } = Signature.from(signature);
      return { issuer, deadline, signature: { v, r, s } };
    },
  };
}
