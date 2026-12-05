import { Ajv, type AnySchema } from 'ajv';
import { verifyTypedData, type BaseWallet } from 'ethers';
import { BASE } from './config.js';
import { digestManifestText, manifestError, type Manifest } from './manifest.js';
import { canonicalJson } from './schemas.js';

export interface ManifestProfile {
  version: string;
  allowModelFree: boolean;
  configSchema: Record<string, unknown>;
}

export const DEFAULT_MANIFEST_PROFILE: ManifestProfile = {
  version: 'v0',
  allowModelFree: false,
  configSchema: { type: 'object' },
};

export const MANIFEST_GENERATOR = 'npm run --silent manifest -- profile.json inputs.json > manifest.json';
export const profilePath = (masterUid: string) => `manifest-profiles/${masterUid}.json`;

const domain = { name: 'Licensr manifest profile', version: '1', chainId: BASE.chainId };
const types = {
  ManifestProfile: [
    { name: 'masterCertificateUid', type: 'bytes32' },
    { name: 'profileDigest', type: 'bytes32' },
  ],
};
const message = (masterCertificateUid: string, profile: ManifestProfile) =>
  ({ masterCertificateUid, profileDigest: digestManifestText(canonicalJson(profile)) });

export const signManifestProfile = (issuer: BaseWallet, masterUid: string, profile: ManifestProfile) =>
  issuer.signTypedData(domain, types, message(masterUid, profile));

export function manifestProfileSigner(masterUid: string, profile: ManifestProfile, signature: string) {
  try {
    return verifyTypedData(domain, types, message(masterUid, profile), signature);
  } catch {
    return null;
  }
}

function validator(schema: AnySchema) {
  return new Ajv({ strict: true, ownProperties: true }).compile(schema);
}

export function profileError(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'profile must be an object';
  const p = value as Partial<ManifestProfile>;
  if (typeof p.version !== 'string' || !/^[a-zA-Z0-9_.-]{1,64}$/.test(p.version))
    return 'profile.version must be 1–64 letters, digits, dots, underscores or hyphens';
  if (typeof p.allowModelFree !== 'boolean') return 'profile.allowModelFree must be boolean';
  if (Object.keys(value).some((key) => !['version', 'allowModelFree', 'configSchema'].includes(key)))
    return 'profile contains an unknown field';
  if (!p.configSchema || p.configSchema.type !== 'object' || canonicalJson(p.configSchema).length > 16_384)
    return 'profile.configSchema must be a bounded JSON Schema for an object';
  try {
    validator(p.configSchema);
    return null;
  } catch {
    return 'profile.configSchema must compile without external schema references';
  }
}

const extraKeys = (value: object, keys: string[]) => Object.keys(value).some((key) => !keys.includes(key));

export function manifestProfileError(value: unknown, profile: ManifestProfile): string | null {
  const error = manifestError(value, profile.allowModelFree);
  if (error) return error;
  const m = value as Manifest;
  if (
    extraKeys(m, ['model', 'systemPromptHash', 'tools', 'knowledge', 'orchestrationHash', 'config', 'permissions']) ||
    (m.model && extraKeys(m.model, ['provider', 'snapshot'])) ||
    m.tools.some((tool) => extraKeys(tool, ['name', 'version'])) ||
    m.knowledge.some((source) => extraKeys(source, ['name', 'hash']))
  ) return 'manifest contains an unknown public field';
  if (Object.keys(profile.configSchema).length === 1) return null;
  const validate = validator(profile.configSchema);
  return validate(m.config) ? null : `manifest.config does not match profile ${profile.version}`;
}
