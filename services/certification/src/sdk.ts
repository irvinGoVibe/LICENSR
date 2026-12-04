import { createRequire } from 'node:module';
import type * as EasSdk from '@ethereum-attestation-service/eas-sdk';

// The EAS SDK's ESM build imports named exports from CommonJS lodash, which plain Node ESM rejects.
// Load its CommonJS build instead; types still come from the package.
// Bound to a variable so Vercel's file tracer follows the require into node_modules.
const require = createRequire(import.meta.url);
const sdk = require('@ethereum-attestation-service/eas-sdk') as typeof EasSdk;

export const { EAS, Delegated, SchemaEncoder, SchemaRegistry, ZERO_ADDRESS, ZERO_BYTES32 } = sdk;
