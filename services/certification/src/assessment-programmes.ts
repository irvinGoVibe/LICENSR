import { canonicalJson, parseJson, reportHash, type Criterion, type MasterData } from './schemas.js';

export interface AssessmentProgramme {
  title: string;
  assessmentId: string;
  assessmentVersion: string;
  scope: string;
  description?: string;
  interface?: string;
  scoring: string;
  criteria: Criterion[];
  checks: { key: string; pass: string }[];
}

export const ax1AgentProgramme = {
  assessmentId: 'ax1-q-verdict-public-x402',
  assessmentVersion: '1.1',
  title: 'AX1 Public Q-Verdict x402',
  scope: 'ax1-q-verdict',
  interface: 'Public Q-Verdict x402 v2.',
  scoring: 'One matching paid verdict is required.',
  criteria: [{ key: 'verdict_request_protocol', min: 1, max: 1, title: 'Verified public Q-Verdict x402 run' }],
  checks: [{
    key: 'verdict_request_protocol',
    pass: 'An agent pays exactly 0.02 USDC on Base for one public AX1 Q-Verdict and receives the verdict for the requested token. Licensr verifies the Base transfer and the authorization nonce assigned to this attempt. The resulting Agent Certificate is valid for 30 days.',
  }],
} satisfies AssessmentProgramme;

// The historical AX1 methodology documents. Keep their values intact so the
// canonical JSON reproduces the assessmentHash in the Master Certificates.
const programmes: AssessmentProgramme[] = [
  {
    assessmentId: 'ax1-q-verdict',
    assessmentVersion: '1.0',
    title: 'AX1 Q-Verdict',
    scope: 'ax1-q-verdict',
    scoring: 'Award 1 for each passed criterion and 0 for each failed criterion. Both criteria must pass.',
    criteria: [
      { key: 'signed_presentation', min: 1, max: 1, title: 'Signed certificate presentation' },
      { key: 'verdict_request_protocol', min: 1, max: 1, title: 'Q-Verdict request protocol' },
    ],
    checks: [
      {
        key: 'signed_presentation',
        pass: 'An agent presents its Agent Certificate in a request signed by the presentation key bound to that certificate. The signature verifies and binds the presented certificate to that request.',
      },
      {
        key: 'verdict_request_protocol',
        pass: 'The agent submits a valid request through the Q-Verdict interface under test and follows the documented request and result-delivery protocol for that interface.',
      },
    ],
  },
  {
    assessmentId: 'ax1-q-verdict-public-x402',
    assessmentVersion: '1.0',
    title: 'AX1 Public Q-Verdict x402',
    scope: 'ax1-q-verdict',
    interface: 'Public Q-Verdict x402 v2.',
    scoring: 'One point per verified paid-and-delivered request. Both requests must be verified.',
    criteria: [
      { key: 'verdict_request_protocol', min: 2, max: 2, title: 'Verified public Q-Verdict x402 runs' },
    ],
    checks: [
      {
        key: 'verdict_request_protocol',
        pass: 'Two distinct Base token requests to the public AX1 Q-Verdict x402 resource returned paid operations and delivered matching verdicts. Each Base transaction contains the exact quoted USDC transfer from the agent wallet plus the matching authorization nonce consumption. The result token matches the signed request. A rate-limit retry uses the original request and authorization.',
      },
    ],
  },
];

const programmesByHash = new Map([...programmes, ax1AgentProgramme].map((document) => [reportHash(document), document]));

export function assessmentProgramme(master: MasterData): AssessmentProgramme | undefined {
  const programme = programmesByHash.get(master.assessmentHash.toLowerCase());
  if (!programme || programme.assessmentId !== master.assessmentId ||
      programme.assessmentVersion !== master.assessmentVersion || programme.scope !== master.scope ||
      canonicalJson(programme.criteria) !== canonicalJson(parseJson<Criterion[]>(master.criteria)))
    return undefined;
  return programme;
}
