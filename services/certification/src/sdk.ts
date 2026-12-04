import { createRequire } from 'node:module';
import type * as EasSdk from '@ethereum-attestation-service/eas-sdk';

// The EAS SDK's ESM build imports named exports from CommonJS lodash, which plain Node ESM rejects.
// Load its CommonJS build instead; types still come from the package.
const sdk = createRequire(import.meta.url)('@ethereum-attestation-service/eas-sdk') as typeof EasSdk;

export const { EAS, Delegated, SchemaEncoder, SchemaRegistry, ZERO_ADDRESS, ZERO_BYTES32 } = sdk;
