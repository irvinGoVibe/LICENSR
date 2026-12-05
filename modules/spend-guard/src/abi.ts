// SpendGuard ABI for STORY-0003. contracts/ owns the Solidity source; this module only calls it.
// Agreed core: constructor(usdc, licensrOwner), configure (owner, once), fund (owner, once: moves the
// whole budget from the owner to the Account), pay, PayeeNotAllowed / OverPaymentLimit / OverBudget.
// Views, events and the extra errors follow the contract (rules, isPayee, funded, usdc, licensrOwner;
// Configured, Funded, Paid; NotFunded, AlreadyFunded, …). Amounts are integer USDC base units (6 decimals).
export const spendGuardAbi = [
  {
    type: 'constructor',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'usdc', type: 'address' },
      { name: 'licensrOwner', type: 'address' },
    ],
  },
  {
    type: 'function',
    name: 'configure',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'account', type: 'address' },
      { name: 'payees', type: 'address[]' },
      { name: 'perPaymentLimit', type: 'uint256' },
      { name: 'budget', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'fund',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'funded',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'pay',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'payee', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'rules',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [
      { name: 'configured', type: 'bool' },
      { name: 'perPaymentLimit', type: 'uint256' },
      { name: 'budget', type: 'uint256' },
      { name: 'spent', type: 'uint256' },
    ],
  },
  {
    type: 'function',
    name: 'isPayee',
    stateMutability: 'view',
    inputs: [
      { name: 'account', type: 'address' },
      { name: 'payee', type: 'address' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  { type: 'function', name: 'usdc', stateMutability: 'view', inputs: [], outputs: [{ name: '', type: 'address' }] },
  { type: 'function', name: 'licensrOwner', stateMutability: 'view', inputs: [], outputs: [{ name: '', type: 'address' }] },
  {
    type: 'event',
    name: 'Configured',
    inputs: [
      { name: 'account', type: 'address', indexed: true },
      { name: 'payees', type: 'address[]', indexed: false },
      { name: 'perPaymentLimit', type: 'uint256', indexed: false },
      { name: 'budget', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'Funded',
    inputs: [
      { name: 'account', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'Paid',
    inputs: [
      { name: 'account', type: 'address', indexed: true },
      { name: 'payee', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
      { name: 'spent', type: 'uint256', indexed: false },
    ],
  },
  { type: 'error', name: 'PayeeNotAllowed', inputs: [] },
  { type: 'error', name: 'OverPaymentLimit', inputs: [] },
  { type: 'error', name: 'OverBudget', inputs: [] },
  { type: 'error', name: 'NotOwner', inputs: [] },
  { type: 'error', name: 'NotConfigured', inputs: [] },
  { type: 'error', name: 'AlreadyConfigured', inputs: [] },
  { type: 'error', name: 'NotFunded', inputs: [] },
  { type: 'error', name: 'AlreadyFunded', inputs: [] },
  { type: 'error', name: 'ZeroAddress', inputs: [] },
  { type: 'error', name: 'ZeroAmount', inputs: [] },
  { type: 'error', name: 'InvalidRules', inputs: [] },
  { type: 'error', name: 'InvalidToken', inputs: [] },
  { type: 'error', name: 'TransferFailed', inputs: [] },
] as const;

export const spendGuardErrorAbi = spendGuardAbi.filter((x) => x.type === 'error');
