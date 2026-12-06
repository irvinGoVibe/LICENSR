import { SchemaEncoder } from './sdk.js';
import { keccak256, toUtf8Bytes } from 'ethers';

// Schema strings — original: internal/wiki/architecture/contracts/eas-schemas.md
export const SCHEMAS = {
  accreditation: 'string methodologyId,string scope',
  master: 'string assessmentId,string assessmentVersion,bytes32 assessmentHash,string scope,string criteria',
  agent: 'string agentId,bytes32 codeDigest,bytes32 reportHash,string results',
  // STORY-0010 receipts and counters; attester — Licensr, recipient 0x0.
  receiptBatch: 'bytes32 root,uint64 epochStart,uint64 epochEnd,uint32 count,bytes32 dataHash,string dataUri',
  certificateStats: 'uint64 presented,uint64 completed,uint64 failed,uint64 upToEpoch',
  issuerStats: 'uint64 issued,uint64 presented,uint64 completed,uint64 failed',
} as const;

export type SchemaKind = keyof typeof SCHEMAS;

export interface AccreditationData {
  methodologyId: string;
  scope: string;
}
export interface MasterData {
  assessmentId: string;
  assessmentVersion: string;
  assessmentHash: string;
  scope: string;
  /** Canonical JSON of Criterion[]. */
  criteria: string;
}
export interface AgentData {
  agentId: string;
  codeDigest: string;
  reportHash: string;
  /** Canonical JSON of Results. */
  results: string;
}
/** `Receipt Batch`: Merkle root of one receipt epoch and its public file. Integers decode as bigint. */
export interface ReceiptBatchData {
  root: string;
  epochStart: bigint;
  epochEnd: bigint;
  count: bigint;
  dataHash: string;
  dataUri: string;
}
/** `Certificate Stats` (refUID = Agent Certificate): cumulative counters up to `upToEpoch`. */
export interface CertificateStatsData {
  presented: bigint;
  completed: bigint;
  failed: bigint;
  upToEpoch: bigint;
}
/** `Issuer Stats` (refUID = Master Certificate): issued Agent Certificates and summed counters. */
export interface IssuerStatsData {
  issued: bigint;
  presented: bigint;
  completed: bigint;
  failed: bigint;
}

/** A field the issuer defines in a Master Certificate; agent certificates carry a score for each. */
export interface Criterion {
  key: string;
  title?: string;
  min?: number;
  max?: number;
}
/** Scores of one agent: criterion key → number. */
export type Results = Record<string, number>;

const encoders = {
  accreditation: new SchemaEncoder(SCHEMAS.accreditation),
  master: new SchemaEncoder(SCHEMAS.master),
  agent: new SchemaEncoder(SCHEMAS.agent),
  receiptBatch: new SchemaEncoder(SCHEMAS.receiptBatch),
  certificateStats: new SchemaEncoder(SCHEMAS.certificateStats),
  issuerStats: new SchemaEncoder(SCHEMAS.issuerStats),
};

function encode(kind: SchemaKind, values: Record<string, string | bigint>): string {
  const items = encoders[kind].schema.map((s) => ({ name: s.name, type: s.type, value: values[s.name] }));
  return encoders[kind].encodeData(items);
}

function decode<T>(kind: SchemaKind, data: string): T {
  const out: Record<string, unknown> = {};
  for (const item of encoders[kind].decodeData(data)) {
    const v = item.value.value;
    out[item.name] = typeof v === 'string' && item.type === 'bytes32' ? v.toLowerCase() : v;
  }
  return out as T;
}

export const encodeAccreditation = (d: AccreditationData) => encode('accreditation', { ...d });
export const encodeMaster = (d: MasterData) => encode('master', { ...d });
export const encodeAgent = (d: AgentData) => encode('agent', { ...d });
export const decodeAccreditation = (data: string) => decode<AccreditationData>('accreditation', data);
export const decodeMaster = (data: string) => decode<MasterData>('master', data);
export const decodeAgent = (data: string) => decode<AgentData>('agent', data);
export const encodeReceiptBatch = (d: ReceiptBatchData) => encode('receiptBatch', { ...d });
export const encodeCertificateStats = (d: CertificateStatsData) => encode('certificateStats', { ...d });
export const encodeIssuerStats = (d: IssuerStatsData) => encode('issuerStats', { ...d });
export const decodeReceiptBatch = (data: string) => decode<ReceiptBatchData>('receiptBatch', data);
export const decodeCertificateStats = (data: string) => decode<CertificateStatsData>('certificateStats', data);
export const decodeIssuerStats = (data: string) => decode<IssuerStatsData>('issuerStats', data);

/** Canonical JSON: keys sorted recursively, no whitespace. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .filter((k) => obj[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export const reportHash = (report: unknown) => keccak256(toUtf8Bytes(canonicalJson(report)));

const KEY = /^[A-Za-z0-9_.-]{1,64}$/;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Validates master criteria; returns an error message or null. */
export function criteriaError(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 50) return 'criteria must be a non-empty array (max 50)';
  const seen = new Set<string>();
  for (const c of value as Criterion[]) {
    if (!c || typeof c !== 'object' || typeof c.key !== 'string' || !KEY.test(c.key))
      return 'each criterion needs key: 1-64 chars of letters, digits, _ . -';
    if (seen.has(c.key)) return `duplicate criterion key ${c.key}`;
    seen.add(c.key);
    if (c.title !== undefined && typeof c.title !== 'string') return `criterion ${c.key}: title must be a string`;
    if (c.min !== undefined && !isNum(c.min)) return `criterion ${c.key}: min must be a number`;
    if (c.max !== undefined && !isNum(c.max)) return `criterion ${c.key}: max must be a number`;
    if (isNum(c.min) && isNum(c.max) && c.min > c.max) return `criterion ${c.key}: min > max`;
    const extra = Object.keys(c).filter((k) => !['key', 'title', 'min', 'max'].includes(k));
    if (extra.length) return `criterion ${c.key}: unknown fields ${extra.join(', ')}`;
  }
  return null;
}

/** Checks agent scores against the master criteria; returns an error message or null. */
export function resultsError(criteria: Criterion[], value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'results must be an object { criterionKey: number }';
  const r = value as Record<string, unknown>;
  const keys = new Set(criteria.map((c) => c.key));
  const extra = Object.keys(r).filter((k) => !keys.has(k));
  if (extra.length) return `results have keys not in the master certificate: ${extra.join(', ')}`;
  for (const c of criteria) {
    const v = r[c.key];
    if (!isNum(v)) return `results.${c.key} must be a number`;
    if (isNum(c.min) && v < c.min) return `results.${c.key} = ${v} is below min ${c.min}`;
    if (isNum(c.max) && v > c.max) return `results.${c.key} = ${v} is above max ${c.max}`;
  }
  return null;
}

/** Parses a JSON string field read from chain; null if broken. */
export function parseJson<T>(s: string): T | null {
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}
