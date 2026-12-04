import { describe, expect, it } from 'vitest';
import type { Attestation } from '../src/eas.js';
import { encodeAccreditation, encodeAgent, encodeMaster } from '../src/schemas.js';
import { verifyChain } from '../src/verify.js';

const LICENSR = '0x1111111111111111111111111111111111111111';
const ISSUER = '0x2222222222222222222222222222222222222222';
const OTHER = '0x3333333333333333333333333333333333333333';
const uids = { accreditation: '0x' + 'a1'.repeat(32), master: '0x' + 'b2'.repeat(32), agent: '0x' + 'c3'.repeat(32) };
const now = 1000n;
const opts = { licensrAddress: LICENSR, schemaUids: uids, now };
const h = (c: string) => '0x' + c.repeat(64);

function chain(over: { acc?: Partial<Attestation>; master?: Partial<Attestation>; agent?: Partial<Attestation>; masterScope?: string } = {}) {
  const accreditation: Attestation = {
    uid: h('1'), schema: uids.accreditation, attester: LICENSR, recipient: ISSUER, refUID: h('0'),
    expirationTime: 0n, revocationTime: 0n, data: encodeAccreditation({ methodologyId: 'm1', scope: 'A' }), ...over.acc,
  };
  const master: Attestation = {
    uid: h('2'), schema: uids.master, attester: ISSUER, recipient: '0x' + '0'.repeat(40), refUID: h('1'),
    expirationTime: 0n, revocationTime: 0n,
    data: encodeMaster({ assessmentId: 'a', assessmentVersion: '1', assessmentHash: h('9'), scope: over.masterScope ?? 'A', criteria: '[]' }), ...over.master,
  };
  const agent: Attestation = {
    uid: h('3'), schema: uids.agent, attester: ISSUER, recipient: OTHER, refUID: h('2'),
    expirationTime: 0n, revocationTime: 0n, data: encodeAgent({ agentId: 'ag', codeDigest: h('8'), reportHash: h('7'), results: '{}' }), ...over.agent,
  };
  return { accreditation, master, agent };
}

describe('verifyChain', () => {
  it('[spec:STORY-0001/ac-full-chain-valid] full valid chain', () => {
    expect(verifyChain(chain(), opts)).toEqual({ status: 'valid', failedLink: null, reason: null });
    expect(verifyChain(chain(), { ...opts, scope: 'A' }).status).toBe('valid');
  });

  it('[spec:STORY-0001/ac-revoked-agent] revoked agent certificate', () => {
    expect(verifyChain(chain({ agent: { revocationTime: 5n } }), opts)).toMatchObject({ status: 'revoked', failedLink: 'agent' });
  });

  it('[spec:STORY-0001/ac-revoked-chain] revoked accreditation or master', () => {
    expect(verifyChain(chain({ acc: { revocationTime: 5n } }), opts)).toMatchObject({ status: 'revoked', failedLink: 'accreditation' });
    expect(verifyChain(chain({ master: { revocationTime: 5n } }), opts)).toMatchObject({ status: 'revoked', failedLink: 'master' });
  });

  it('[spec:STORY-0001/ac-expired] any expired link', () => {
    expect(verifyChain(chain({ acc: { expirationTime: now } }), opts)).toMatchObject({ status: 'expired', failedLink: 'accreditation' });
    expect(verifyChain(chain({ master: { expirationTime: now - 1n } }), opts)).toMatchObject({ status: 'expired', failedLink: 'master' });
    expect(verifyChain(chain({ agent: { expirationTime: 1n } }), opts)).toMatchObject({ status: 'expired', failedLink: 'agent' });
    expect(verifyChain(chain({ agent: { expirationTime: now + 1n } }), opts).status).toBe('valid');
  });

  it('[spec:STORY-0001/ac-wrong-scope] scope mismatch', () => {
    expect(verifyChain(chain(), { ...opts, scope: 'B' }).status).toBe('out_of_scope');
    expect(verifyChain(chain({ masterScope: 'B' }), opts)).toMatchObject({ status: 'out_of_scope', failedLink: 'master' });
  });

  it('[spec:STORY-0001/ac-foreign-signer] foreign signer → invalid_chain', () => {
    expect(verifyChain(chain({ agent: { attester: OTHER } }), opts)).toMatchObject({ status: 'invalid_chain', failedLink: 'agent' });
    expect(verifyChain(chain({ master: { attester: OTHER } }), opts)).toMatchObject({ status: 'invalid_chain', failedLink: 'master' });
    expect(verifyChain(chain({ acc: { attester: OTHER } }), opts)).toMatchObject({ status: 'invalid_chain', failedLink: 'accreditation' });
  });

  it('invalid_chain on broken links or schemas', () => {
    const c = chain();
    expect(verifyChain({ ...c, master: null }, opts)).toMatchObject({ status: 'invalid_chain', failedLink: 'master' });
    expect(verifyChain({ ...c, accreditation: null }, opts)).toMatchObject({ status: 'invalid_chain', failedLink: 'accreditation' });
    expect(verifyChain(chain({ agent: { refUID: h('5') } }), opts).status).toBe('invalid_chain');
    expect(verifyChain(chain({ master: { schema: uids.agent } }), opts).status).toBe('invalid_chain');
  });

  it('status priority: invalid_chain → revoked → expired → out_of_scope', () => {
    const all = { acc: { revocationTime: 1n, expirationTime: 1n }, agent: { attester: OTHER } };
    expect(verifyChain(chain(all), { ...opts, scope: 'B' }).status).toBe('invalid_chain');
    expect(verifyChain(chain({ acc: { revocationTime: 1n }, master: { expirationTime: 1n } }), { ...opts, scope: 'B' }).status).toBe('revoked');
    expect(verifyChain(chain({ master: { expirationTime: 1n } }), { ...opts, scope: 'B' }).status).toBe('expired');
  });
});
