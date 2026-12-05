import { getAddress } from 'ethers';

/** Agent certificate issued to a presentation key, as listed by the indexer. */
export interface HolderCertificate {
  uid: string;
  /** Unix seconds. */
  issuedAt: number;
}

/** Lists agent certificates by recipient (EAS itself cannot list by recipient). Throws IndexerError. */
export type HolderIndexer = (recipient: string) => Promise<HolderCertificate[]>;

export class IndexerError extends Error {}

export const BASE_EAS_GRAPHQL = 'https://base.easscan.org/graphql';

export function easTransactionLookup(url = BASE_EAS_GRAPHQL, fetchFn: typeof fetch = fetch) {
  return async (uid: string): Promise<string | null> => {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'query($uid: String!){ attestation(where: { id: $uid }){ txid } }', variables: { uid } }),
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return null;
    const data = await response.json() as { data?: { attestation?: { txid?: string } } };
    const hash = data.data?.attestation?.txid;
    return typeof hash === 'string' && /^0x[0-9a-f]{64}$/i.test(hash) ? hash : null;
  };
}

/** EAS GraphQL indexer of the network: latest 50 attestations of the agent schema for a recipient. */
export function easGraphqlIndexer(agentSchemaUid: string, url = BASE_EAS_GRAPHQL, fetchFn: typeof fetch = fetch): HolderIndexer {
  const query =
    'query($w: AttestationWhereInput){ attestations(where: $w, orderBy: [{ time: desc }], take: 50){ id time } }';
  return async (recipient) => {
    const where = { schemaId: { equals: agentSchemaUid }, recipient: { equals: getAddress(recipient) } };
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables: { w: where } }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as { data?: { attestations: { id: string; time: number }[] } } | null;
    if (!res?.ok || !json?.data) throw new IndexerError('EAS indexer did not answer');
    return json.data.attestations.map((a) => ({ uid: a.id, issuedAt: a.time }));
  };
}
