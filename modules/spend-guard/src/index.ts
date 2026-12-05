// Licensr spend-guard verification module (STORY-0003): setup → submit → collect.
export { createSpendContext, spendConfigFromEnv, SpendConfigError, type SpendConfig, type SpendContext } from './context.js';
export { setup, SetupError, type SetupParams, type SetupResult, type SetupStep, type SetupTx } from './setup.js';
export { submit, SubmitError, classify, type Scenario, type SubmitRequest, type SubmitResult } from './submit.js';
export { collect, CollectError, type CollectOptions, type CollectResult, type EvidenceItem } from './collect.js';
export { accountAddressFor, applicationSalt } from './account.js';
export { signPayment, signDirectTransfer, signExecution, type AgentSignerParams } from './agent.js';
export { toWire, fromWire, type WireMetaTransaction } from './wire.js';
export { spendGuardAbi } from './abi.js';
export { AGENT_ROLE_NAME, OPERATION_TYPE, PAY_INNER_GAS, REQUIREMENT_BY_ERROR, ROLE, SELECTOR, USDC_BY_CHAIN, USDC_DECIMALS } from './constants.js';
export { readAccountConfig, planAccount, type AccountConfig } from './setup.js';
