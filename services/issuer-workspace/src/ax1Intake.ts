export const ax1Intake = {
  uid: "0x34cbef480e91099ce7177cb45010f50567cd10711cab1bb508b4491289764654",
  accreditationUid: "0x711a7d7cf65d8df7f419c5a71163f600757e85254070ea66e64e63c591fbe7c2",
  issuer: "0x5c34282136efda07f51646aa47d623c0fa56923e",
  assessmentId: "ax1-q-verdict-public-x402",
  assessmentVersion: "1.0",
  assessmentHash: "0xba73e2ec9aa16346822c39533519dcac463657fa3bfee159e3c0a3ebe65f9d4f",
  scope: "ax1-q-verdict",
  criteria: [{ key: "verdict_request_protocol", min: 2, max: 2, title: "Verified public Q-Verdict x402 runs" }],
  template: "x402",
  revision: 1,
} as const;
