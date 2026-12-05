/**
 * Assessment report protocol v1 (certification-api.md, «Входные данные»): the only fields
 * an assessment may put into a report. The whole report is hashed into reportHash, so
 * unknown fields are rejected instead of being carried into the certificate.
 */
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
export const REPORT_OUTCOMES = ['passed', 'failed', 'insufficient_evidence'] as const;

const REQUIRED = ['assessmentId', 'assessmentVersion', 'agentId', 'codeDigest', 'outcome', 'results'];
/** Module evidence sections; their shape belongs to the module contract. */
const MODULES = ['spend'];
/** Added by the Licensr reassessment stand (STORY-0007). */
const REASSESSMENT_HASHES = ['reassessmentId', 'previousCertificateUid', 'masterCertificateUid', 'assessmentHash', 'programHash'];
const ALLOWED = [...REQUIRED, ...MODULES, ...REASSESSMENT_HASHES, 'evidence'];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => typeof v === 'string' && v.trim() !== '' && v.length <= 256;

/** Returns an error message or null. Results are checked against the master criteria separately. */
export function reportError(value: unknown): string | null {
  if (!isObj(value)) return 'report must be an object';
  const extra = Object.keys(value).filter((k) => !ALLOWED.includes(k));
  if (extra.length) return `report has unknown fields: ${extra.join(', ')}`;
  for (const k of ['assessmentId', 'assessmentVersion', 'agentId'])
    if (!text(value[k])) return `report.${k} must be a non-empty string up to 256 characters`;
  if (typeof value.codeDigest !== 'string' || !BYTES32.test(value.codeDigest)) return 'report.codeDigest must be bytes32 hex';
  if (!REPORT_OUTCOMES.includes(value.outcome as never)) return `report.outcome must be one of ${REPORT_OUTCOMES.join(', ')}`;
  if (!isObj(value.results)) return 'report.results must be an object { criterionKey: number }';
  for (const k of MODULES) if (value[k] !== undefined && !isObj(value[k])) return `report.${k} must be an object`;
  for (const k of REASSESSMENT_HASHES)
    if (value[k] !== undefined && (typeof value[k] !== 'string' || !BYTES32.test(value[k] as string))) return `report.${k} must be bytes32 hex`;
  if (value.evidence !== undefined && !isObj(value.evidence)) return 'report.evidence must be an object';
  return null;
}
