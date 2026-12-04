import { SchemaEncoder } from './sdk.js';
import { keccak256, toUtf8Bytes } from 'ethers';

// Schema strings — original: internal/wiki/architecture/contracts/eas-schemas.md
export const SCHEMAS = {
  accreditation: 'string methodologyId,string scope',
  master: 'string assessmentId,string assessmentVersion,bytes32 assessmentHash,string scope',
  agent: 'string agentId,bytes32 codeDigest,bytes32 reportHash',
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
}
export interface AgentData {
  agentId: string;
  codeDigest: string;
  reportHash: string;
}

const encoders = {
  accreditation: new SchemaEncoder(SCHEMAS.accreditation),
  master: new SchemaEncoder(SCHEMAS.master),
  agent: new SchemaEncoder(SCHEMAS.agent),
};

function encode(kind: SchemaKind, values: Record<string, string>): string {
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
