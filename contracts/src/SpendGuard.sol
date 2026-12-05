// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @title SpendGuard
/// @notice On-chain spending rules for Bloxchain Accounts (LICENSR STORY-0003).
/// Requirement 1: payee allowlist. Requirement 2: per-payment limit. Requirement 3: total budget.
/// One contract serves every application. The immutable Licensr owner configures each Account once
/// and then funds it once with exactly its budget (`fund`, owner approves this contract beforehand).
/// Only the configured and funded Account calls `pay`; USDC moves from that Account (msg.sender) via
/// `transferFrom`, so the Account approves this contract once during setup.
/// @dev `pay` first rejects an unknown Account (`NotConfigured`) and then one not yet funded (`NotFunded`);
/// after that, checks run in requirement order 1 -> 2 -> 3 and the first violation is the revert reason.
/// Limits are inclusive: `amount == perPaymentLimit` and `spent + amount == budget` are allowed.
contract SpendGuard {
    struct Rules {
        bool configured;
        uint256 perPaymentLimit;
        uint256 budget;
        uint256 spent;
    }

    /// @notice Token moved by `pay` (USDC on Base mainnet).
    address public immutable usdc;
    /// @notice The only address that may call `configure`.
    address public immutable licensrOwner;

    /// @notice Rules and spent total per Account.
    mapping(address account => Rules) public rules;
    /// @notice Allowlisted payees per Account.
    mapping(address account => mapping(address payee => bool)) public isPayee;
    /// @notice True once `fund` has moved the Account's budget from the owner. Set at most once.
    mapping(address account => bool) public funded;

    event Configured(address indexed account, address[] payees, uint256 perPaymentLimit, uint256 budget);
    event Paid(address indexed account, address indexed payee, uint256 amount, uint256 spent);
    event Funded(address indexed account, uint256 amount);

    /// @notice Requirement 1: payee is not on the Account's allowlist.
    error PayeeNotAllowed();
    /// @notice Requirement 2: amount is above the per-payment limit.
    error OverPaymentLimit();
    /// @notice Requirement 3: amount would take the spent total above the budget.
    error OverBudget();
    error NotOwner();
    error NotConfigured();
    /// @notice The Account is configured but `fund` has not succeeded for it yet.
    error NotFunded();
    error AlreadyConfigured();
    error AlreadyFunded();
    error ZeroAddress();
    error ZeroAmount();
    error InvalidRules();
    error InvalidToken();
    /// @notice The token reverted or did not report success; nothing was spent.
    error TransferFailed();

    constructor(address usdc_, address licensrOwner_) {
        if (usdc_ == address(0) || licensrOwner_ == address(0)) revert ZeroAddress();
        // The token is immutable, so a one-time code check keeps the no-return-data branch
        // of `_transferFrom` from accepting a call to an empty address.
        if (usdc_.code.length == 0) revert InvalidToken();
        usdc = usdc_;
        licensrOwner = licensrOwner_;
    }

    /// @notice Writes the rules of one Account. Allowed once per Account, so the spent total cannot be reset.
    function configure(address account, address[] calldata payees, uint256 perPaymentLimit, uint256 budget) external {
        if (msg.sender != licensrOwner) revert NotOwner();
        if (account == address(0)) revert ZeroAddress();
        Rules storage r = rules[account];
        if (r.configured) revert AlreadyConfigured();
        if (payees.length == 0 || perPaymentLimit == 0 || budget == 0) revert InvalidRules();

        for (uint256 i; i < payees.length; ++i) {
            if (payees[i] == address(0)) revert ZeroAddress();
            isPayee[account][payees[i]] = true;
        }
        r.configured = true;
        r.perPaymentLimit = perPaymentLimit;
        r.budget = budget;
        emit Configured(account, payees, perPaymentLimit, budget);
    }

    /// @notice Moves exactly the Account's budget of USDC from the owner to the Account. Succeeds once per Account:
    /// the flag is set before the transfer, so a second call (also a concurrent one, which the chain serializes)
    /// reverts `AlreadyFunded` without moving tokens. A failed transfer reverts the flag and the event.
    function fund(address account) external {
        if (msg.sender != licensrOwner) revert NotOwner();
        Rules storage r = rules[account];
        if (!r.configured) revert NotConfigured();
        if (funded[account]) revert AlreadyFunded();

        funded[account] = true;
        emit Funded(account, r.budget);
        _transferFrom(msg.sender, account, r.budget);
    }

    /// @notice Pays `amount` of USDC from the calling Account to `payee` if the Account's rules allow it.
    function pay(address payee, uint256 amount) external {
        Rules storage r = rules[msg.sender];
        if (!r.configured) revert NotConfigured();
        if (!funded[msg.sender]) revert NotFunded();
        if (!isPayee[msg.sender][payee]) revert PayeeNotAllowed();
        if (amount == 0) revert ZeroAmount();
        if (amount > r.perPaymentLimit) revert OverPaymentLimit();
        // spent <= budget always holds, so the subtraction cannot underflow and the sum cannot overflow.
        if (amount > r.budget - r.spent) revert OverBudget();

        uint256 spent = r.spent + amount;
        // Effects and the event before the external call. A failed transfer reverts the whole call,
        // which also reverts this write and the event.
        r.spent = spent;
        emit Paid(msg.sender, payee, amount, spent);
        _transferFrom(msg.sender, payee, amount);
    }

    /// @dev Accepts a call that succeeds and returns either nothing or a first word equal to 1 (`true`).
    /// Reverts with `TransferFailed` on a token revert, a `false` return or malformed return data.
    function _transferFrom(address from, address to, uint256 amount) private {
        (bool ok, bytes memory ret) = usdc.call(abi.encodeCall(IERC20TransferFrom.transferFrom, (from, to, amount)));
        bool success = ok && (ret.length == 0 || (ret.length >= 32 && abi.decode(ret, (uint256)) == 1));
        if (!success) revert TransferFailed();
    }
}

interface IERC20TransferFrom {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}
