import { keccak256, toUtf8Bytes } from 'ethers';
import { canonicalJson } from './schemas.js';

/**
 * Agent manifest v0 (STORY-0002, DEC-0001): what the agent is made of.
 * The agent version is codeDigest = manifestDigest(manifest).
 */
export interface Manifest {
  model: { provider: string; snapshot: string } | null;
  systemPromptHash: string | null;
  tools: { name: string; version: string }[];
  knowledge: { name: string; hash: string }[];
  orchestrationHash: string;
  config: Record<string, unknown>;
  permissions: string[];
}

const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** Shape check only; returns an error message or null. */
export function manifestError(value: unknown, allowModelFree = false): string | null {
  if (!isObj(value)) return 'manifest must be an object';
  const m = value;
  const modelFree = allowModelFree && m.model === null && m.systemPromptHash === null;
  if (!modelFree && (!isObj(m.model) || !isStr(m.model.provider) || !isStr(m.model.snapshot)))
    return 'manifest.model needs non-empty provider and snapshot';
  for (const k of modelFree ? ['orchestrationHash'] : ['systemPromptHash', 'orchestrationHash'])
    if (typeof m[k] !== 'string' || !BYTES32.test(m[k] as string)) return `manifest.${k} must be bytes32 hex`;
  if (!Array.isArray(m.tools) || !m.tools.every((t) => isObj(t) && isStr(t.name) && isStr(t.version)))
    return 'manifest.tools must be [{ name, version }]';
  if (
    !Array.isArray(m.knowledge) ||
    !m.knowledge.every((k) => isObj(k) && isStr(k.name) && typeof k.hash === 'string' && BYTES32.test(k.hash))
  )
    return 'manifest.knowledge must be [{ name, hash: bytes32 }]';
  if (!isObj(m.config)) return 'manifest.config must be an object';
  if (!Array.isArray(m.permissions) || !m.permissions.every((p) => typeof p === 'string'))
    return 'manifest.permissions must be an array of strings';
  return null;
}

/** Copy with bytes32 hashes lowercased, so hex case does not change the agent version. */
const normalize = (m: Manifest): Manifest => ({
  ...m,
  systemPromptHash: m.systemPromptHash?.toLowerCase() ?? null,
  orchestrationHash: m.orchestrationHash.toLowerCase(),
  knowledge: m.knowledge.map((k) => ({ ...k, hash: k.hash.toLowerCase() })),
});

/** codeDigest of an agent version: keccak256 of the canonical JSON of its manifest (hashes lowercased). */
export const manifestText = (manifest: Manifest) => canonicalJson(normalize(manifest));
export const digestManifestText = (text: string) => keccak256(toUtf8Bytes(text));
export const manifestDigest = (manifest: Manifest) => digestManifestText(manifestText(manifest));
