import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { Wallet } from 'ethers';
import { DEFAULT_PUBLIC_URL, requireEnv } from '../src/config.js';
import { reportHash } from '../src/schemas.js';
import { reassessmentSignature } from '../src/reassessment.js';

async function main() {
  const [action, id, file] = process.argv.slice(2);
  if (!id || !/^0x[0-9a-f]{64}$/i.test(id) ||
      !((action === 'read' && !file) || (['program', 'start', 'submit'].includes(action) && file))) {
    throw new Error('Usage: reassessment -- program <master-uid> <program.json> | start <certificate-uid> <manifest.json> | read <run-id> | submit <run-id> <responses.json>');
  }

  const origin = new URL(process.env.PUBLIC_URL || DEFAULT_PUBLIC_URL);
  const deadline = Math.floor(Date.now() / 1000) + 900;
  const data = file ? JSON.parse(await readFile(file, 'utf8')) as unknown : undefined;
  const uid = id.toLowerCase();
  const isProgram = action === 'program';
  const wallet = new Wallet(requireEnv(isProgram ? 'ISSUER_PRIVATE_KEY' : 'HOLDER_PRIVATE_KEY'));
  let path = `/reassessments/${uid}/${action}`;
  let body: object;

  if (isProgram) {
    path = `/master-certificates/${uid}/reassessment-program`;
    const signature = await reassessmentSignature('Program', {
      masterCertificateUid: uid, programHash: reportHash(data),
    }).sign(wallet);
    body = { program: data, signature };
  } else if (action === 'start') {
    const certificatePath = `/certificates/${uid}/reassessment`;
    const preview = await send(origin, certificatePath + '/preview', { manifest: data });
    if (!preview.start) throw new Error(preview.reason ?? 'This version is unavailable for reassessment');
    const signature = await reassessmentSignature('Start', preview.start.message).sign(wallet);
    path = certificatePath + '/start';
    body = { manifest: data, deadline: preview.start.message.deadline, signature };
  } else if (action === 'read') {
    const signature = await reassessmentSignature('Read', { reassessmentId: uid, deadline }).sign(wallet);
    body = { deadline, signature };
  } else {
    const signature = await reassessmentSignature('Submit', {
      reassessmentId: uid, responsesHash: reportHash(data), deadline,
    }).sign(wallet);
    body = { responses: data, deadline, signature };
  }

  console.log(JSON.stringify(await send(origin, path, body, isProgram ? 'PUT' : 'POST'), null, 2));
}

async function send(origin: URL, path: string, body: object, method = 'POST') {
  const response = await fetch(new URL(path, origin), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? `HTTP ${response.status}`);
  return result;
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
