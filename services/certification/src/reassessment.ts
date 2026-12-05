import { verifyTypedData, type BaseWallet } from 'ethers';
import { BASE } from './config.js';
import type { ObjectStore } from './manifest-store.js';
import type { Report } from './requests.js';
import { canonicalJson, reportHash, type Criterion, type Results } from './schemas.js';

type Task = {
  criterion: string;
  input: unknown;
  expected: unknown;
  score: number;
};

export interface ReassessmentProgram {
  /** The issuer explicitly offers the assessment run at no charge. */
  freeRun: true;
  tasks: Task[];
}

export interface ReassessmentRun {
  id: string;
  previousCertificateUid: string;
  masterCertificateUid: string;
  assessmentId: string;
  assessmentVersion: string;
  assessmentHash: string;
  agentId: string;
  codeDigest: string;
  owner: string;
  programHash: string;
}

export interface ReassessmentReport extends Report {
  reassessmentId: string;
  previousCertificateUid: string;
  assessmentHash: string;
  masterCertificateUid: string;
  programHash: string;
  outcome: 'passed' | 'failed' | 'insufficient_evidence';
  results: Results;
  evidence: Record<string, { status: 'passed' | 'failed' | 'missing'; responseHash?: string }>;
}

export interface ReassessmentSubmission {
  report: ReassessmentReport;
  responses: Record<string, unknown>;
  deadline: number;
  signature: string;
}

const domain = { name: 'Licensr reassessment', version: '1', chainId: Number(BASE.chainId) };
const fields = {
  Program: [
    { name: 'masterCertificateUid', type: 'bytes32' },
    { name: 'programHash', type: 'bytes32' },
  ],
  Start: [
    { name: 'previousCertificateUid', type: 'bytes32' },
    { name: 'reassessmentId', type: 'bytes32' },
    { name: 'programHash', type: 'bytes32' },
    { name: 'deadline', type: 'uint64' },
  ],
  Read: [
    { name: 'reassessmentId', type: 'bytes32' },
    { name: 'deadline', type: 'uint64' },
  ],
  Submit: [
    { name: 'reassessmentId', type: 'bytes32' },
    { name: 'responsesHash', type: 'bytes32' },
    { name: 'deadline', type: 'uint64' },
  ],
};

const domainFields = [
  { name: 'name', type: 'string' },
  { name: 'version', type: 'string' },
  { name: 'chainId', type: 'uint256' },
];

export function reassessmentSignature(primaryType: keyof typeof fields, message: Record<string, string | number>) {
  const types = { [primaryType]: fields[primaryType] };
  return {
    sign: (wallet: BaseWallet) => wallet.signTypedData(domain, types, message),
    signer: (signature: string) => {
      try { return verifyTypedData(domain, types, message, signature); }
      catch { return null; }
    },
    typedData: { domain, types: { EIP712Domain: domainFields, ...types }, primaryType, message },
  };
}

const dataObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const owns = (value: object, key: string) => Object.hasOwn(value, key);

export function isReassessmentProgram(value: unknown, criteria: Criterion[]): value is ReassessmentProgram {
  if (!dataObject(value) || value.freeRun !== true || Object.keys(value).length !== 2 ||
      !Array.isArray(value.tasks) || value.tasks.length !== criteria.length ||
      !criteria.length || canonicalJson(value).length > 64_000) return false;
  const remaining = new Map(criteria.map((criterion) => [criterion.key, criterion]));
  for (const task of value.tasks) {
    if (!dataObject(task) || Object.keys(task).length !== 4 || !owns(task, 'input') ||
        !owns(task, 'expected') || typeof task.criterion !== 'string') return false;
    const criterion = remaining.get(task.criterion);
    if (!criterion || typeof task.score !== 'number' || !Number.isFinite(task.score) ||
        task.score < (criterion.min ?? -Infinity) || task.score > (criterion.max ?? Infinity)) return false;
    remaining.delete(task.criterion);
  }
  return remaining.size === 0;
}

export const reassessmentId = (masterCertificateUid: string, agentId: string, codeDigest: string) =>
  reportHash({ masterCertificateUid, agentId, codeDigest });

export function gradeReassessment(run: ReassessmentRun, program: ReassessmentProgram, responses: Record<string, unknown>): ReassessmentReport {
  const evidence = new Map<string, ReassessmentReport['evidence'][string]>();
  const results = new Map<string, number>();
  for (const { criterion, expected, score } of program.tasks) {
    if (!owns(responses, criterion)) {
      evidence.set(criterion, { status: 'missing' });
      continue;
    }
    const responseHash = reportHash(responses[criterion]);
    const passed = responseHash === reportHash(expected);
    evidence.set(criterion, { status: passed ? 'passed' : 'failed', responseHash });
    if (passed) results.set(criterion, score);
  }
  const statuses = [...evidence.values()].map(({ status }) => status);
  return {
    reassessmentId: run.id, previousCertificateUid: run.previousCertificateUid,
    masterCertificateUid: run.masterCertificateUid, assessmentHash: run.assessmentHash,
    assessmentId: run.assessmentId, assessmentVersion: run.assessmentVersion, programHash: run.programHash,
    agentId: run.agentId, codeDigest: run.codeDigest,
    outcome: statuses.includes('missing') ? 'insufficient_evidence' : statuses.includes('failed') ? 'failed' : 'passed',
    results: Object.fromEntries(results), evidence: Object.fromEntries(evidence),
  };
}

export function reassessmentStore(store: ObjectStore) {
  const program = (masterUid: string) => `reassessment/programs/${masterUid}.json`;
  const run = (id: string) => `reassessment/runs/${id}.json`;
  const report = (id: string) => `reassessment/reports/${id}.json`;
  async function read<T>(path: string): Promise<T | null> {
    const body = await store.read(path);
    return body === null ? null : JSON.parse(body) as T;
  }
  async function create<T>(path: string, value: T): Promise<T> {
    return JSON.parse(await store.create(path, canonicalJson(value))) as T;
  }
  return {
    getProgram: (masterUid: string) => read<ReassessmentProgram>(program(masterUid)),
    saveProgram: (masterUid: string, value: ReassessmentProgram) => create(program(masterUid), value),
    getRun: (id: string) => read<ReassessmentRun>(run(id)),
    saveRun: (value: ReassessmentRun) => create(run(value.id), value),
    getSubmission: (id: string) => read<ReassessmentSubmission>(report(id)),
    saveSubmission: (id: string, value: ReassessmentSubmission) => create(report(id), value),
  };
}
