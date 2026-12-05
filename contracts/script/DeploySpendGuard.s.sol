// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SpendGuard} from "../src/SpendGuard.sol";
import {Vm, VM_ADDRESS} from "../test/utils/Vm.sol";

/// @notice Deploys SpendGuard.
/// Env (addresses only, no keys):
/// - LICENSR_OWNER: required, the immutable address allowed to call `configure`.
/// - USDC_ADDRESS: optional on Base mainnet (8453), where it must be unset or equal official USDC;
///   required on any other chain.
/// The deployer key comes from forge CLI signer flags (--account, --ledger, --interactive), never from env.
contract DeploySpendGuard {
    Vm private constant vm = Vm(VM_ADDRESS);

    uint256 public constant BASE_CHAIN_ID = 8453;
    address public constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

    error UsdcAddressRequired();
    error NotBaseUsdc();

    function run() external returns (SpendGuard guard) {
        address owner = vm.envAddress("LICENSR_OWNER");
        address usdc = usdcFor(block.chainid, vm.envOr("USDC_ADDRESS", address(0)));

        vm.startBroadcast();
        guard = new SpendGuard(usdc, owner);
        vm.stopBroadcast();
    }

    /// @notice Token address for the chain; `fromEnv` is address(0) when USDC_ADDRESS is unset.
    function usdcFor(uint256 chainId, address fromEnv) public pure returns (address) {
        if (chainId == BASE_CHAIN_ID) {
            if (fromEnv != address(0) && fromEnv != BASE_USDC) revert NotBaseUsdc();
            return BASE_USDC;
        }
        if (fromEnv == address(0)) revert UsdcAddressRequired();
        return fromEnv;
    }
}
