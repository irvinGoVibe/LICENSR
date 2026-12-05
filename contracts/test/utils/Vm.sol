// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice Minimal subset of Foundry cheatcodes used by the tests and the deploy script.
/// Signatures follow Foundry's Vm interface; forge-std is intentionally not a dependency.
interface Vm {
    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }

    function recordLogs() external;
    function getRecordedLogs() external returns (Log[] memory logs);
    function prank(address msgSender) external;
    function expectRevert(bytes4 revertData) external;
    function expectEmit() external;
    function envAddress(string calldata name) external view returns (address value);
    function envOr(string calldata name, address defaultValue) external view returns (address value);
    function setEnv(string calldata name, string calldata value) external;
    function chainId(uint256 newChainId) external;
    function startBroadcast() external;
    function stopBroadcast() external;
    function toString(uint256 value) external pure returns (string memory);
    function toString(address value) external pure returns (string memory);
}

address constant VM_ADDRESS = address(uint160(uint256(keccak256("hevm cheat code"))));
