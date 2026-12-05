import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { manifestText, type Manifest } from '../src/manifest.js';
import { manifestProfileError, profileError, type ManifestProfile } from '../src/manifest-profile.js';
import { canonicalJson } from '../src/schemas.js';

interface Inputs {
  model: Manifest['model'];
  systemPromptFile: string | null;
  orchestrationFiles: Record<string, string>;
  tools: Manifest['tools'];
  knowledge: { name: string; file: string }[];
  config: Manifest['config'];
  permissions: Manifest['permissions'];
}

const sha256 = (bytes: Buffer | string) => '0x' + createHash('sha256').update(bytes).digest('hex');
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

try {
  const [profileFile, inputFile] = process.argv.slice(2);
  if (!profileFile || !inputFile) throw new Error('usage: npm run manifest -- <profile.json> <inputs.json>');
  const document = readJson(profileFile);
  const profile = (document.profile ?? document) as ManifestProfile;
  const invalidProfile = profileError(profile);
  if (invalidProfile) throw new Error(invalidProfile);

  const input = readJson(inputFile) as Inputs;
  const hashFile = (path: string) => sha256(readFileSync(resolve(dirname(inputFile), path)));
  const files = Object.entries(input.orchestrationFiles ?? {});
  if (!files.length) throw new Error('orchestrationFiles must map stable artifact names to local file paths');
  const hashes = Object.fromEntries(files.map(([name, file]) => [name, hashFile(file)]));
  const manifest: Manifest = {
    model: input.model,
    systemPromptHash: input.systemPromptFile === null ? null : hashFile(input.systemPromptFile),
    orchestrationHash: sha256(canonicalJson(hashes)),
    tools: input.tools,
    knowledge: input.knowledge.map(({ name, file }) => ({ name, hash: hashFile(file) })),
    config: input.config,
    permissions: input.permissions,
  };
  const error = manifestProfileError(manifest, profile);
  if (error) throw new Error(error);
  process.stdout.write(manifestText(manifest));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not generate the manifest');
  process.exitCode = 1;
}
