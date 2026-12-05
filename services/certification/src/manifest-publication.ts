import type { Chain, PreparedAttestation, WriteResult } from './eas.js';
import { digestManifestText } from './manifest.js';
import { ManifestStoreError, publishedManifestPath, type ManifestStores } from './manifest-store.js';

export interface ManifestIssue {
  transaction: PreparedAttestation;
  manifest: string;
  codeDigest: string;
  reportHash: string;
  deadline: number;
  /** Present for issuances validated against ERC-8004. Older operations can still be resumed. */
  agentTokenId?: string;
}

type Resolution = { status: 'failed' } | ({ status: 'confirmed' } & WriteResult);
export type IssueProgress =
  | { status: 'pending'; txHash: string }
  | { status: 'failed'; txHash: string }
  | (WriteResult & {
    status: 'confirmed';
    manifestPublication: 'published' | 'pending';
    reportHash: string;
    codeDigest: string;
    reputationTxHash: string | null;
  });

const operationPath = (id: string) => `issuance/operations/${id}.json`;
const resolutionPath = (id: string) => `issuance/resolutions/${id}.json`;
const pendingPrefix = 'issuance/pending/';
const pendingPath = (id: string) => `${pendingPrefix}${id}.json`;

export function manifestPublication(
  stores: ManifestStores,
  chain: Chain,
  certify: (tokenId: string, uid: string) => Promise<string | null>,
) {
  async function getIssue(id: string): Promise<ManifestIssue | null> {
    const text = await stores.private.read(operationPath(id));
    return text === null ? null : JSON.parse(text) as ManifestIssue;
  }

  async function rememberIssue(id: string, issue: ManifestIssue): Promise<ManifestIssue> {
    return JSON.parse(await stores.private.create(operationPath(id), JSON.stringify(issue))) as ManifestIssue;
  }

  async function clearPending(id: string) {
    // A stale pointer is harmless. The next batch can clear it again.
    await stores.private.remove(pendingPath(id)).catch(() => {});
  }

  async function advance(id: string, issue: ManifestIssue, wait = false, alreadyQueued = false): Promise<IssueProgress> {
    const { transaction, codeDigest, reportHash } = issue;
    const previous = await stores.private.read(resolutionPath(id));
    let resolved: Resolution;
    if (previous !== null) {
      resolved = JSON.parse(previous) as Resolution;
    } else {
      if (!alreadyQueued) await stores.private.create(pendingPath(id), '{}');
      const result = await chain.advanceAttestation(transaction, issue.deadline, wait).catch(() => ({ status: 'pending' as const }));
      if (result.status === 'pending') return { status: 'pending', txHash: transaction.txHash };
      if (result.status === 'failed') resolved = { status: 'failed' };
      else resolved = result;
      try {
        await stores.private.create(resolutionPath(id), JSON.stringify(resolved));
      } catch (error) {
        // The worker can reconstruct a confirmed result from the immutable raw transaction.
        if (!(error instanceof ManifestStoreError) || resolved.status === 'failed') throw error;
        return { ...resolved, codeDigest, reportHash, manifestPublication: 'pending', reputationTxHash: null };
      }
    }

    if (resolved.status === 'failed') {
      await clearPending(id);
      return { status: 'failed', txHash: transaction.txHash };
    }

    const reputationTxHash = issue.agentTokenId === undefined ? null : await certify(issue.agentTokenId, resolved.uid);
    let manifestPublication: 'published' | 'pending' = 'pending';
    try {
      const path = publishedManifestPath(codeDigest);
      if (digestManifestText(issue.manifest) !== codeDigest)
        throw new ManifestStoreError('The staged manifest does not match its certificate digest');
      const publicCopy = await stores.public.read(path) ?? await stores.public.create(path, issue.manifest);
      if (publicCopy !== issue.manifest)
        throw new ManifestStoreError('The published manifest has different content');
      manifestPublication = 'published';
      await clearPending(id);
    } catch (error) {
      if (!(error instanceof ManifestStoreError)) throw error;
    }
    return { ...resolved, codeDigest, reportHash, manifestPublication, reputationTxHash };
  }

  async function retryPending() {
    const counts = { published: 0, pending: 0, failed: 0 };
    const started = Date.now();
    for await (const path of stores.private.paths(pendingPrefix)) {
      const id = path.slice(pendingPrefix.length, -'.json'.length);
      const issue = await getIssue(id);
      if (issue) {
        try {
          const result = await advance(id, issue, false, true);
          counts[result.status === 'confirmed' ? result.manifestPublication : result.status]++;
        } catch {
          counts.pending++;
        }
      }
      if (Date.now() - started > 35_000) break;
    }
    return counts;
  }

  return { getIssue, rememberIssue, advance, retryPending };
}
