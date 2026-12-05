import 'dotenv/config';
import { createPublicClient, createWalletClient, encodeAbiParameters, encodeFunctionData, erc20Abi, formatUnits, isAddress, keccak256, parseAbi, parseUnits, size, stringToHex, zeroAddress, zeroHash, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { mainnet } from 'viem/chains';
import { builderCodeSuffix } from '../src/builder-code.js';
import { baseNetwork, loadBuilderCode, loadConfig, requireEnv, requirePrivateKey } from '../src/config.js';
import { createEasChain } from '../src/eas.js';
import { assertEnsWritesAllowed, createEnsNames, ensKeys, ensTransport, normalizeParent, normalizeSubname, resolverAbi } from '../src/ens.js';
import { verifyChain } from '../src/verify.js';

const registrar = '0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81';
const usdc = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
// https://docs.ens.domains/learn/deployments#mainnet-ensv2
const resolverFactory = '0x77510ba162dfea3d8989e3f0928a691b345730d2';
const resolverImpl = '0x565b0f456a04ac9b48758190e90030623cff57c5';
const allRoles = BigInt('0x' + '1'.repeat(64));
const factoryAbi = parseAbi(['function deployProxy(address implementation, uint256 salt, bytes data) returns (address)']);
const resolverInitAbi = parseAbi(['function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)']);
const registrarAbi = parseAbi([
  'function isAvailable(string label) view returns (bool)',
  'function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)',
  'function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) view returns (bytes32)',
  'function commitmentAt(bytes32 commitment) view returns (uint64)',
  'function MIN_COMMITMENT_AGE() view returns (uint64)',
  'function MAX_COMMITMENT_AGE() view returns (uint64)',
  'function commit(bytes32 commitment)',
  'function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)',
]);

async function main() {
  const [command, ...args] = process.argv.slice(2).filter((arg) => arg !== '--send');
  const send = process.argv.includes('--send');
  if (!['quote', 'resolver', 'commit', 'register', 'root', 'issuer'].includes(command) ||
      args.length !== (command === 'issuer' ? 2 : 0)) {
    throw new Error('Usage: npm run ens-publish -- quote|resolver|commit|register|root [--send], or issuer <label> <accreditationUid> [--send]');
  }
  // root and issuer write Base mainnet records (coin type 8453, accreditation UID): refuse another CHAIN_ID before any RPC.
  const baseChainId = baseNetwork().chainId;
  if (command === 'root' || command === 'issuer') assertEnsWritesAllowed(baseChainId);
  const rpcUrl = requireEnv('ETH_RPC_URL');
  const parent = normalizeParent(process.env.ENS_PARENT_NAME || 'licensr.eth');
  const transport = ensTransport(rpcUrl);
  const client = createPublicClient({ chain: mainnet, transport });
  if (await client.getChainId() !== mainnet.id) throw new Error('ETH_RPC_URL must point to Ethereum mainnet');
  const contract = { address: registrar, abi: registrarAbi } as const;
  const label = parent.slice(0, -4);
  const days = Number(process.env.ENS_REGISTRATION_DAYS || '365');
  if (!Number.isSafeInteger(days) || days < 28 || days > 3650) throw new Error('ENS_REGISTRATION_DAYS must be 28–3650');
  const duration = BigInt(days * 86400);

  const quote = async () => {
    const available = await client.readContract({ ...contract, functionName: 'isAvailable', args: [label] });
    const [base, premium] = available
      ? await client.readContract({ ...contract, functionName: 'getRegisterPrice', args: [label, duration, usdc] })
      : [0n, 0n];
    return { available, total: base + premium };
  };

  if (command === 'quote') {
    const { available, total } = await quote();
    console.log(JSON.stringify({ name: parent, available, days, priceUsdc: available ? formatUnits(total, 6) : null }));
    return;
  }

  const privateKey = requirePrivateKey('LICENSR_PRIVATE_KEY') as Hex;
  const account = privateKeyToAccount(privateKey);
  // ERC-8021 builder code on every Licensr transaction this script sends.
  const builderCode = loadBuilderCode();
  const dataSuffix = builderCodeSuffix(builderCode);
  const ens = createEnsNames({ rpcUrl, parent, owner: account.address, privateKey, builderCode, baseChainId });
  if (command === 'resolver') {
    // ENSv2 Permissioned Resolver owned by the Licensr key: https://docs.ens.domains/ensv2/verifiable-factory
    const factory = { address: resolverFactory, abi: factoryAbi } as const;
    const salt = BigInt(keccak256(encodeAbiParameters(
      [{ type: 'bytes32' }, { type: 'address' }, { type: 'uint256' }],
      [keccak256(stringToHex('OwnedResolver')), account.address, 0n],
    )));
    const data = encodeFunctionData({
      abi: resolverInitAbi, functionName: 'initialize', args: [[{ account: account.address, roleBitmap: allRoles }], []],
    });
    const { request, result } = await client.simulateContract({
      ...factory, account, functionName: 'deployProxy', args: [resolverImpl, salt, data],
    });
    if (!send) {
      console.log(JSON.stringify({ action: command, owner: account.address, resolver: result, dryRun: true }));
      return;
    }
    const wallet = createWalletClient({ account, chain: mainnet, transport, dataSuffix });
    const hash = await wallet.writeContract(request);
    const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 90_000 });
    if (receipt.status !== 'success') throw new Error('Resolver deployment failed');
    console.log(JSON.stringify({ resolver: result, txHash: hash }));
    return;
  }
  if (command === 'root' || command === 'issuer') {
    let name = parent;
    let address = account.address as string;
    let texts: Record<string, string> = {};
    if (command === 'issuer') {
      const [issuerLabel, uid] = args;
      name = normalizeSubname(issuerLabel + '.' + parent, parent) ?? '';
      if (!name || !/^0x[0-9a-f]{64}$/i.test(uid)) throw new Error('Expected one ENS label and an accreditation UID');
      const config = loadConfig();
      const chain = createEasChain({
        rpcUrl: config.rpcUrl, easAddress: config.easAddress, privateKey, chainId: config.chainId, builderCode: config.builderCode,
      });
      const accreditation = await chain.getAttestation(uid);
      const result = verifyChain({ accreditation }, {
        licensrAddress: config.licensrAddress, schemaUids: config.schemaUids, now: BigInt(Math.floor(Date.now() / 1000)),
      });
      if (result.status !== 'valid' || !accreditation) throw new Error(result.reason ?? 'Accreditation is not valid');
      address = accreditation.recipient;
      texts = { [ensKeys.accreditation]: accreditation.uid };
    }
    const txHash = send ? await ens.publish!(name, { address, texts }) : null;
    console.log(JSON.stringify({ name, address, texts, txHash }));
    return;
  }

  const secret = requireEnv('ENS_REGISTRATION_SECRET') as Hex;
  const resolver = requireEnv('ENS_RESOLVER_ADDRESS');
  if (!/^0x[0-9a-f]{64}$/i.test(secret) || size(secret) !== 32 || secret === zeroHash)
    throw new Error('ENS_REGISTRATION_SECRET must be a private random bytes32 value');
  if (!isAddress(resolver) || resolver === zeroAddress) throw new Error('Set ENS_RESOLVER_ADDRESS to the prepared Permissioned Resolver');
  // Check the required v2 profile before committing to this resolver.
  const defaultRecord = await client.readContract({
    address: resolver, abi: resolverAbi, functionName: 'getRecordId', args: [zeroHash],
  });
  if (defaultRecord !== 0n) throw new Error('Resolver must not have wildcard default records');
  const commitment = await client.readContract({
    ...contract, functionName: 'makeCommitment', args: [label, account.address, secret, zeroAddress, resolver, duration, zeroHash],
  });
  const { available, total } = await quote();
  if (!available) throw new Error('ENS name is unavailable');
  if (!send) {
    console.log(JSON.stringify({ action: command, name: parent, owner: account.address, resolver, days, priceUsdc: formatUnits(total, 6), commitment, dryRun: true }));
    return;
  }

  const wallet = createWalletClient({ account, chain: mainnet, transport, dataSuffix });
  const confirmed = async (hash: Hex) => {
    const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 90_000 });
    if (receipt.status !== 'success' || receipt.transactionHash !== hash) throw new Error('Transaction was not confirmed successfully');
    return hash;
  };

  if (command === 'commit') {
    const hash = await wallet.writeContract({ ...contract, functionName: 'commit', args: [commitment] });
    console.log(JSON.stringify({ name: parent, commitment, txHash: await confirmed(hash) }));
    return;
  }

  const max = parseUnits(requireEnv('ENS_REGISTRATION_MAX_USDC'), 6);
  if (max <= 0n || total > max) throw new Error('Registration price exceeds ENS_REGISTRATION_MAX_USDC');
  const [created, minimum, maximum, latest] = await Promise.all([
    client.readContract({ ...contract, functionName: 'commitmentAt', args: [commitment] }),
    client.readContract({ ...contract, functionName: 'MIN_COMMITMENT_AGE' }),
    client.readContract({ ...contract, functionName: 'MAX_COMMITMENT_AGE' }),
    client.getBlock(),
  ]);
  if (!created || latest.timestamp < created + minimum || latest.timestamp >= created + maximum)
    throw new Error('Registration commitment is missing, too recent, or expired');
  const allowance = await client.readContract({ address: usdc, abi: erc20Abi, functionName: 'allowance', args: [account.address, registrar] });
  if (allowance !== total) {
    const approval = await wallet.writeContract({ address: usdc, abi: erc20Abi, functionName: 'approve', args: [registrar, total] });
    console.log(JSON.stringify({ approvalTxHash: await confirmed(approval) }));
  }
  const { request } = await client.simulateContract({
    ...contract, account, functionName: 'register',
    args: [label, account.address, secret, zeroAddress, resolver, duration, usdc, zeroHash],
  });
  console.log(JSON.stringify({ name: parent, txHash: await confirmed(await wallet.writeContract(request)) }));
}

main().catch((error: unknown) => {
  // viem errors can include calldata containing the registration secret.
  const message = error instanceof Error
    ? ('shortMessage' in error ? error.shortMessage : error.message)
    : 'ENS command failed';
  console.error(message);
  process.exitCode = 1;
});
