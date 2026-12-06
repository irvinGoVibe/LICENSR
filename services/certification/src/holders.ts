import { getAddress } from 'ethers';

/** Agent certificate issued to a presentation key, as listed by the indexer. */
export interface HolderCertificate {
  uid: string;
  /** Unix seconds. */
  issuedAt: number;
}

/** Lists agent certificates by recipient (EAS itself cannot list by recipient). Throws IndexerError. */
export type HolderIndexer = (recipient: string, options?: { all?: boolean }) => Promise<HolderCertificate[]>;
export type IssuerIndexer = (attester: string) => Promise<HolderCertificate[]>;
export type MasterCertificateIndexer = (masterUid: string, attester: string, after?: string) =>
  Promise<{ uids: string[]; next: string | null }>;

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

/** EAS GraphQL indexer: latest 50 by default, or all pages for the agent profile. */
export function easGraphqlIndexer(agentSchemaUid: string, url = BASE_EAS_GRAPHQL, fetchFn: typeof fetch = fetch): HolderIndexer {
  return (recipient, options) => listAttestations(
    { schemaId: { equals: agentSchemaUid }, recipient: { equals: getAddress(recipient.toLowerCase()) } },
    !!options?.all, url, fetchFn,
  );
}

export function easIssuerIndexer(schemaUids: string[], url = BASE_EAS_GRAPHQL, fetchFn: typeof fetch = fetch): IssuerIndexer {
  return (attester) => listAttestations(
    { schemaId: { in: schemaUids }, attester: { equals: getAddress(attester.toLowerCase()) } },
    true, url, fetchFn,
  );
}

export function easMasterCertificateIndexer(
  agentSchemaUid: string, url = BASE_EAS_GRAPHQL, fetchFn: typeof fetch = fetch,
): MasterCertificateIndexer {
  return async (masterUid, attester, after) => {
    const where = {
      schemaId: { equals: agentSchemaUid }, refUID: { equals: masterUid },
      attester: { equals: getAddress(attester.toLowerCase()) }, ...(after ? { id: { gt: after } } : {}),
    };
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        query: 'query($where: AttestationWhereInput!){ attestations(where:$where, orderBy:[{id:asc}], take:51){ id } }',
        variables: { where },
      }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    const result = await response?.json().catch(() => null);
    const rows: { id: string }[] = result?.data?.attestations;
    if (!response?.ok || result.errors || !Array.isArray(rows) || rows.length > 51 ||
        !rows.every(row => /^0x[0-9a-f]{64}$/i.test(row?.id))) {
      throw new IndexerError('EAS indexer did not answer');
    }
    return { uids: rows.slice(0, 50).map(row => row.id), next: rows.length > 50 ? rows[49].id : null };
  };
}

async function listAttestations(where: object, all: boolean, url: string, fetchFn: typeof fetch): Promise<HolderCertificate[]> {
  const query =
    'query($w: AttestationWhereInput){ attestations(where: $w, orderBy: [{ time: desc }], take: 50){ id time } }';
  const paginatedQuery =
    'query($w: AttestationWhereInput, $skip: Int!){ attestations(where: $w, orderBy: [{ time: desc },{ id: desc }], take: 50, skip: $skip){ id time } }';
  const certificates: HolderCertificate[] = [];
  const signal = AbortSignal.timeout(10000);
  let count: number;
  do {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(all
        ? { query: paginatedQuery, variables: { w: where, skip: certificates.length } }
        : { query, variables: { w: where } }),
      signal,
    }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as { data?: { attestations?: { id: string; time: number }[] } } | null;
    const rows = json?.data?.attestations;
    if (!res?.ok || !Array.isArray(rows)) throw new IndexerError('EAS indexer did not answer');
    count = rows.length;
    certificates.push(...rows.map(({ id, time }) => ({ uid: id, issuedAt: time })));
  } while (all && count === 50);
  return certificates;
}
