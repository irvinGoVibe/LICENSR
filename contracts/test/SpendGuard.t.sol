// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SpendGuard} from "../src/SpendGuard.sol";
import {DeploySpendGuard} from "../script/DeploySpendGuard.s.sol";
import {TestBase} from "./utils/TestBase.sol";
import {
    MockERC20,
    MockNoReturnERC20,
    MockOddReturnERC20,
    SpyERC20,
    SpyFundERC20,
    OwnerBatcher
} from "./mocks/MockTokens.sol";
import {Vm} from "./utils/Vm.sol";

contract SpendGuardTest is TestBase {
    // Demo thresholds from the methodology, USDC has 6 decimals.
    uint256 internal constant LIMIT = 50_000; // 0.05 USDC
    uint256 internal constant BUDGET = 200_000; // 0.20 USDC
    uint256 internal constant CENT = 10_000; // 0.01 USDC

    address internal owner = makeAddr("licensrOwner");
    address internal accountA = makeAddr("accountA");
    address internal accountB = makeAddr("accountB");
    address internal service1 = makeAddr("service1");
    address internal service2 = makeAddr("service2");
    address internal stranger = makeAddr("stranger");

    MockERC20 internal token;
    SpendGuard internal guard;

    function setUp() public {
        token = new MockERC20();
        guard = new SpendGuard(address(token), owner);
    }

    // ---------------------------------------------------------------- helpers

    function _payees(address a) internal pure returns (address[] memory list) {
        list = new address[](1);
        list[0] = a;
    }

    function _payees(address a, address b) internal pure returns (address[] memory list) {
        list = new address[](2);
        list[0] = a;
        list[1] = b;
    }

    function _configure(address account, address[] memory payees, uint256 limit, uint256 budget) internal {
        vm.prank(owner);
        guard.configure(account, payees, limit, budget);
    }

    function _configureDemo(address account) internal {
        _configure(account, _payees(service1, service2), LIMIT, BUDGET);
    }

    /// @dev Gives the owner `amount` more USDC and a standing allowance for the guard.
    function _fundOwner(uint256 amount) internal {
        token.mint(owner, amount);
        vm.prank(owner);
        token.approve(address(guard), type(uint256).max);
    }

    /// @dev The owner funds a configured Account with its budget (the owner must hold it).
    function _ownerFund(address account) internal {
        vm.prank(owner);
        guard.fund(account);
    }

    function _approveGuard(address account) internal {
        vm.prank(account);
        token.approve(address(guard), type(uint256).max);
    }

    /// @dev Normal setup after `configure`: the owner funds the Account with its budget, the Account approves the guard.
    function _setup(address account) internal {
        (,, uint256 budget,) = guard.rules(account);
        _fundOwner(budget);
        _ownerFund(account);
        _approveGuard(account);
    }

    function _pay(address account, address payee, uint256 amount) internal {
        vm.prank(account);
        guard.pay(payee, amount);
    }

    function _expectPayRevert(address account, address payee, uint256 amount, bytes4 err) internal {
        vm.prank(account);
        vm.expectRevert(err);
        guard.pay(payee, amount);
    }

    function _spent(address account) internal view returns (uint256 spent) {
        (,,, spent) = guard.rules(account);
    }

    function _countFunded(Vm.Log[] memory logs) internal view returns (uint256 n) {
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == address(guard) && logs[i].topics[0] == SpendGuard.Funded.selector) ++n;
        }
    }

    // ------------------------------------------------------------ constructor

    function test_constructor_setsImmutables() public view {
        assertEq(guard.usdc(), address(token), "usdc");
        assertEq(guard.licensrOwner(), owner, "licensrOwner");
    }

    function test_constructor_revertsOnZeroUsdc() public {
        vm.expectRevert(SpendGuard.ZeroAddress.selector);
        new SpendGuard(address(0), owner);
    }

    function test_constructor_revertsOnZeroOwner() public {
        vm.expectRevert(SpendGuard.ZeroAddress.selector);
        new SpendGuard(address(token), address(0));
    }

    function test_constructor_revertsOnTokenWithoutCode() public {
        vm.expectRevert(SpendGuard.InvalidToken.selector);
        new SpendGuard(stranger, owner);
    }

    // -------------------------------------------------------------- configure

    function test_configure_storesRulesAndPayees() public {
        vm.expectEmit();
        emit SpendGuard.Configured(accountA, _payees(service1, service2), LIMIT, BUDGET);
        _configureDemo(accountA);

        (bool configured, uint256 limit, uint256 budget, uint256 spent) = guard.rules(accountA);
        assertTrue(configured, "configured");
        assertEq(limit, LIMIT, "perPaymentLimit");
        assertEq(budget, BUDGET, "budget");
        assertEq(spent, 0, "spent");
        assertTrue(guard.isPayee(accountA, service1), "service1 allowed");
        assertTrue(guard.isPayee(accountA, service2), "service2 allowed");
        assertTrue(!guard.isPayee(accountA, stranger), "stranger not allowed");
        assertTrue(!guard.funded(accountA), "not funded by configure");
    }

    function test_configure_revertsForNonOwner() public {
        vm.prank(stranger);
        vm.expectRevert(SpendGuard.NotOwner.selector);
        guard.configure(accountA, _payees(service1), LIMIT, BUDGET);
    }

    function test_configure_revertsWhenAccountConfiguresItself() public {
        vm.prank(accountA);
        vm.expectRevert(SpendGuard.NotOwner.selector);
        guard.configure(accountA, _payees(stranger), LIMIT, BUDGET);
    }

    function test_configure_revertsOnZeroAccount() public {
        vm.prank(owner);
        vm.expectRevert(SpendGuard.ZeroAddress.selector);
        guard.configure(address(0), _payees(service1), LIMIT, BUDGET);
    }

    function test_configure_revertsOnEmptyPayees() public {
        vm.prank(owner);
        vm.expectRevert(SpendGuard.InvalidRules.selector);
        guard.configure(accountA, new address[](0), LIMIT, BUDGET);
    }

    function test_configure_revertsOnZeroPayee() public {
        vm.prank(owner);
        vm.expectRevert(SpendGuard.ZeroAddress.selector);
        guard.configure(accountA, _payees(service1, address(0)), LIMIT, BUDGET);
    }

    function test_configure_revertsOnZeroPerPaymentLimit() public {
        vm.prank(owner);
        vm.expectRevert(SpendGuard.InvalidRules.selector);
        guard.configure(accountA, _payees(service1), 0, BUDGET);
    }

    function test_configure_revertsOnZeroBudget() public {
        vm.prank(owner);
        vm.expectRevert(SpendGuard.InvalidRules.selector);
        guard.configure(accountA, _payees(service1), LIMIT, 0);
    }

    function test_configure_onlyOnce_spentCannotBeReset() public {
        _configureDemo(accountA);
        _setup(accountA);
        _pay(accountA, service1, LIMIT);

        vm.prank(owner);
        vm.expectRevert(SpendGuard.AlreadyConfigured.selector);
        guard.configure(accountA, _payees(service1, stranger), LIMIT * 10, BUDGET * 10);

        (, uint256 limit, uint256 budget, uint256 spent) = guard.rules(accountA);
        assertEq(limit, LIMIT, "limit unchanged");
        assertEq(budget, BUDGET, "budget unchanged");
        assertEq(spent, LIMIT, "spent kept");
        assertTrue(!guard.isPayee(accountA, stranger), "payees unchanged");
    }

    // ---------------------------------------------------------- authorization

    function test_pay_revertsForUnconfiguredCaller() public {
        _configureDemo(accountA);
        _setup(accountA);
        // unknown and unfunded: NotConfigured keeps priority over NotFunded
        _expectPayRevert(stranger, service1, CENT, SpendGuard.NotConfigured.selector);
        assertEq(token.balanceOf(accountA), BUDGET, "account untouched");
    }

    function test_pay_revertsForOwner() public {
        _configureDemo(accountA);
        _setup(accountA);
        _expectPayRevert(owner, service1, CENT, SpendGuard.NotConfigured.selector);
    }

    function test_pay_revertsForConfiguredButUnfundedAccount() public {
        _configureDemo(accountA);
        token.mint(accountA, BUDGET);
        _approveGuard(accountA);

        _expectPayRevert(accountA, service1, CENT, SpendGuard.NotFunded.selector);
        // NotFunded comes before the requirement checks
        _expectPayRevert(accountA, stranger, LIMIT + 1, SpendGuard.NotFunded.selector);
        _expectPayRevert(accountA, service1, 0, SpendGuard.NotFunded.selector);
        assertEq(_spent(accountA), 0, "spent");
        assertEq(token.balanceOf(accountA), BUDGET, "balance");
    }

    function test_pay_beforeFund_rejectedThenFundMovesFullBudget() public {
        _configureDemo(accountA);
        token.mint(accountA, BUDGET); // the Account's own USDC and allowance, before setup funds it
        _approveGuard(accountA);
        _fundOwner(10 * BUDGET);

        _expectPayRevert(accountA, service1, CENT, SpendGuard.NotFunded.selector);
        assertEq(_spent(accountA), 0, "spent not increased");
        assertEq(token.balanceOf(service1), 0, "no transfer");
        assertEq(token.balanceOf(accountA), BUDGET, "own balance untouched");

        vm.expectEmit();
        emit SpendGuard.Funded(accountA, BUDGET);
        _ownerFund(accountA);
        assertEq(token.balanceOf(accountA), 2 * BUDGET, "full budget added to own balance");
        assertEq(token.balanceOf(owner), 9 * BUDGET, "owner charged exactly the budget");

        _pay(accountA, service1, CENT);
        assertEq(_spent(accountA), CENT, "pay works after fund");
        assertEq(token.balanceOf(service1), CENT, "payee received");

        vm.prank(owner);
        vm.expectRevert(SpendGuard.AlreadyFunded.selector);
        guard.fund(accountA);
        assertEq(token.balanceOf(owner), 9 * BUDGET, "second fund moved nothing");
    }

    function test_pay_pullsOnlyFromCallingAccount() public {
        _configureDemo(accountA);
        _configureDemo(accountB);
        _fundOwner(2 * BUDGET);
        _ownerFund(accountA); // A funded but has not approved the guard
        _ownerFund(accountB);
        _approveGuard(accountB); // B funded and approved

        _expectPayRevert(accountA, service1, CENT, SpendGuard.TransferFailed.selector);
        assertEq(token.balanceOf(accountB), BUDGET, "B untouched");
        assertEq(token.balanceOf(accountA), BUDGET, "A untouched");
        assertEq(_spent(accountA), 0, "A spent");
        assertEq(_spent(accountB), 0, "B spent");
    }

    // ----------------------------------------------------- requirements 1-3

    function test_pay_allowedPayment_transfersAndRecords() public {
        _configureDemo(accountA);
        _setup(accountA);

        vm.expectEmit();
        emit SpendGuard.Paid(accountA, service1, CENT, CENT);
        _pay(accountA, service1, CENT);

        assertEq(token.balanceOf(service1), CENT, "payee received");
        assertEq(token.balanceOf(accountA), BUDGET - CENT, "account debited");
        assertEq(_spent(accountA), CENT, "spent");
    }

    function test_pay_revertsOnPayeeNotAllowed() public {
        _configureDemo(accountA);
        _setup(accountA);
        _expectPayRevert(accountA, stranger, CENT, SpendGuard.PayeeNotAllowed.selector);
        assertEq(token.balanceOf(stranger), 0, "no transfer");
        assertEq(_spent(accountA), 0, "spent");
    }

    function test_pay_revertsOnZeroPayee() public {
        _configureDemo(accountA);
        _setup(accountA);
        _expectPayRevert(accountA, address(0), CENT, SpendGuard.PayeeNotAllowed.selector);
    }

    function test_pay_revertsOnZeroAmount() public {
        _configureDemo(accountA);
        _setup(accountA);
        _expectPayRevert(accountA, service1, 0, SpendGuard.ZeroAmount.selector);
    }

    function test_pay_perPaymentLimitIsInclusive() public {
        _configureDemo(accountA);
        _setup(accountA);
        _pay(accountA, service1, LIMIT);
        assertEq(token.balanceOf(service1), LIMIT, "paid at limit");
    }

    function test_pay_revertsOverPaymentLimit() public {
        _configureDemo(accountA);
        _setup(accountA);
        _expectPayRevert(accountA, service1, LIMIT + 1, SpendGuard.OverPaymentLimit.selector);
        _expectPayRevert(accountA, service1, 2 * LIMIT, SpendGuard.OverPaymentLimit.selector); // 0.10 USDC
        assertEq(token.balanceOf(service1), 0, "no transfer");
    }

    function test_pay_budgetIsInclusive() public {
        _configureDemo(accountA);
        _setup(accountA);
        for (uint256 i; i < BUDGET / LIMIT; ++i) {
            _pay(accountA, i % 2 == 0 ? service1 : service2, LIMIT);
        }
        assertEq(_spent(accountA), BUDGET, "spent equals budget");
        assertEq(token.balanceOf(service1) + token.balanceOf(service2), BUDGET, "paid out");
    }

    function test_pay_revertsOverBudget() public {
        _configureDemo(accountA);
        _setup(accountA);
        token.mint(accountA, BUDGET); // extra USDC on the Account: the balance is not the limit, the budget is
        for (uint256 i; i < BUDGET / LIMIT; ++i) {
            _pay(accountA, service1, LIMIT);
        }
        _expectPayRevert(accountA, service1, CENT, SpendGuard.OverBudget.selector);
        _expectPayRevert(accountA, service2, 1, SpendGuard.OverBudget.selector);
        assertEq(_spent(accountA), BUDGET, "spent");
        assertEq(token.balanceOf(accountA), BUDGET, "rest stays on account");
    }

    function test_pay_checksRunInRequirementOrder() public {
        _configureDemo(accountA);
        _setup(accountA);
        // wrong payee and over limit -> requirement 1
        _expectPayRevert(accountA, stranger, LIMIT + 1, SpendGuard.PayeeNotAllowed.selector);
        // spend 0.17, then over limit and over budget -> requirement 2
        _pay(accountA, service1, LIMIT);
        _pay(accountA, service1, LIMIT);
        _pay(accountA, service1, LIMIT);
        _pay(accountA, service1, 2 * CENT);
        _expectPayRevert(accountA, service1, LIMIT + 1, SpendGuard.OverPaymentLimit.selector);
    }

    // ------------------------------------------------------- token handling

    function test_pay_recordsSpentBeforeTransferFrom() public {
        SpyERC20 spy = new SpyERC20();
        SpendGuard spyGuard = new SpendGuard(address(spy), owner);
        vm.prank(owner);
        spyGuard.configure(accountA, _payees(service1), LIMIT, BUDGET);
        vm.prank(owner);
        spyGuard.fund(accountA);

        vm.prank(accountA);
        spyGuard.pay(service1, CENT);
        assertTrue(spy.called(), "transferFrom called");
        assertEq(spy.spentSeen(), CENT, "spent already stored when token runs");

        vm.prank(accountA);
        spyGuard.pay(service1, 2 * CENT);
        assertEq(spy.spentSeen(), 3 * CENT, "cumulative spent stored before second transfer");
    }

    function test_pay_withoutAllowance_revertsAndKeepsSpent() public {
        _configureDemo(accountA);
        _fundOwner(BUDGET);
        _ownerFund(accountA); // funded, but the Account has not approved the guard
        _expectPayRevert(accountA, service1, CENT, SpendGuard.TransferFailed.selector);
        assertEq(_spent(accountA), 0, "spent rolled back");
        assertEq(token.balanceOf(accountA), BUDGET, "balance");
    }

    function test_pay_insufficientAllowance_reverts() public {
        _configureDemo(accountA);
        _fundOwner(BUDGET);
        _ownerFund(accountA);
        vm.prank(accountA);
        token.approve(address(guard), CENT - 1);
        _expectPayRevert(accountA, service1, CENT, SpendGuard.TransferFailed.selector);
        assertEq(_spent(accountA), 0, "spent rolled back");
    }

    function test_pay_insufficientBalance_revertsAndKeepsSpent() public {
        _configureDemo(accountA);
        _setup(accountA);
        token.burn(accountA, BUDGET - (CENT - 1)); // USDC left the Account by other means
        _expectPayRevert(accountA, service1, CENT, SpendGuard.TransferFailed.selector);
        assertEq(_spent(accountA), 0, "spent rolled back");
        assertEq(token.balanceOf(service1), 0, "no transfer");
    }

    function test_pay_tokenReturnsFalseOnFailure_reverts() public {
        _configureDemo(accountA);
        _fundOwner(BUDGET);
        _ownerFund(accountA);
        token.setReturnFalse(true, false); // no Account approve -> token returns false
        _expectPayRevert(accountA, service1, CENT, SpendGuard.TransferFailed.selector);
        assertEq(_spent(accountA), 0, "spent rolled back");
    }

    function test_pay_tokenReturnsFalseWithoutMoving_reverts() public {
        _configureDemo(accountA);
        _setup(accountA);
        token.setReturnFalse(true, true); // funds and allowance exist, token still says false
        _expectPayRevert(accountA, service1, CENT, SpendGuard.TransferFailed.selector);
        assertEq(_spent(accountA), 0, "spent rolled back");
        assertEq(token.balanceOf(accountA), BUDGET, "balance");
    }

    function test_pay_noReturnToken_succeeds() public {
        MockNoReturnERC20 t = new MockNoReturnERC20();
        SpendGuard g = new SpendGuard(address(t), owner);
        vm.prank(owner);
        g.configure(accountA, _payees(service1), LIMIT, BUDGET);
        t.mint(owner, BUDGET);
        vm.prank(owner);
        t.approve(address(g), BUDGET);
        vm.prank(owner);
        g.fund(accountA);
        assertEq(t.balanceOf(accountA), BUDGET, "funded through no-return token");
        vm.prank(accountA);
        t.approve(address(g), BUDGET);

        vm.prank(accountA);
        g.pay(service1, CENT);
        assertEq(t.balanceOf(service1), CENT, "payee received");
        (,,, uint256 spent) = g.rules(accountA);
        assertEq(spent, CENT, "spent");
    }

    function test_pay_noReturnToken_failure_reverts() public {
        MockNoReturnERC20 t = new MockNoReturnERC20();
        SpendGuard g = new SpendGuard(address(t), owner);
        vm.prank(owner);
        g.configure(accountA, _payees(service1), LIMIT, BUDGET);
        t.mint(owner, BUDGET);
        vm.prank(owner);
        t.approve(address(g), BUDGET);
        vm.prank(owner);
        g.fund(accountA); // the Account does not approve

        vm.prank(accountA);
        vm.expectRevert(SpendGuard.TransferFailed.selector);
        g.pay(service1, CENT);
        (,,, uint256 spent) = g.rules(accountA);
        assertEq(spent, 0, "spent rolled back");
    }

    function test_pay_returnDataMustBeTrue() public {
        MockOddReturnERC20 t = new MockOddReturnERC20();
        SpendGuard g = new SpendGuard(address(t), owner);
        vm.prank(owner);
        g.configure(accountA, _payees(service1), LIMIT, BUDGET);
        t.setReturnData(abi.encode(true));
        vm.prank(owner);
        g.fund(accountA);

        bytes[4] memory bad = [abi.encode(uint256(0)), abi.encode(uint256(2)), hex"01", new bytes(31)];
        for (uint256 i; i < bad.length; ++i) {
            t.setReturnData(bad[i]);
            vm.prank(accountA);
            vm.expectRevert(SpendGuard.TransferFailed.selector);
            g.pay(service1, CENT);
        }
        (,,, uint256 spent) = g.rules(accountA);
        assertEq(spent, 0, "nothing recorded");

        t.setReturnData(abi.encode(true));
        vm.prank(accountA);
        g.pay(service1, CENT);
        (,,, spent) = g.rules(accountA);
        assertEq(spent, CENT, "true accepted");
    }

    // ------------------------------------------- rejection does not block

    function test_pay_rejectionsDoNotBlockNextAllowedPayment() public {
        _configureDemo(accountA);
        _fundOwner(BUDGET);

        _expectPayRevert(accountA, service1, CENT, SpendGuard.NotFunded.selector);
        _ownerFund(accountA); // allowance still missing
        _expectPayRevert(accountA, stranger, CENT, SpendGuard.PayeeNotAllowed.selector);
        _expectPayRevert(accountA, service1, 2 * LIMIT, SpendGuard.OverPaymentLimit.selector);
        _expectPayRevert(accountA, service1, 0, SpendGuard.ZeroAmount.selector);
        _expectPayRevert(accountA, service1, CENT, SpendGuard.TransferFailed.selector);

        _approveGuard(accountA);
        _pay(accountA, service1, CENT);

        assertEq(_spent(accountA), CENT, "only the successful payment counts");
        assertEq(token.balanceOf(service1), CENT, "payee received");
    }

    function test_pay_afterOverBudget_paymentWithinRemainderSucceeds() public {
        _configureDemo(accountA);
        _setup(accountA);
        _pay(accountA, service1, LIMIT);
        _pay(accountA, service1, LIMIT);
        _pay(accountA, service1, LIMIT);
        _pay(accountA, service1, 2 * CENT); // spent 0.17

        _expectPayRevert(accountA, service2, LIMIT, SpendGuard.OverBudget.selector);
        _pay(accountA, service2, 3 * CENT); // exactly the remaining 0.03

        assertEq(_spent(accountA), BUDGET, "spent equals budget");
        assertEq(token.balanceOf(service2), 3 * CENT, "payee received");
    }

    // ------------------------------------------------------------ isolation

    function test_isolation_twoAccounts() public {
        _configure(accountA, _payees(service1), LIMIT, BUDGET);
        _configure(accountB, _payees(service2), 2 * LIMIT, 2 * BUDGET);
        _setup(accountA);
        _setup(accountB);

        // A exhausts its own budget
        for (uint256 i; i < BUDGET / LIMIT; ++i) {
            _pay(accountA, service1, LIMIT);
        }
        _expectPayRevert(accountA, service1, CENT, SpendGuard.OverBudget.selector);

        // B's rules, payees and budget are untouched by A
        assertEq(_spent(accountB), 0, "B spent");
        _expectPayRevert(accountA, service2, CENT, SpendGuard.PayeeNotAllowed.selector);
        _expectPayRevert(accountB, service1, CENT, SpendGuard.PayeeNotAllowed.selector);
        _pay(accountB, service2, 2 * LIMIT); // allowed only by B's larger limit

        assertEq(_spent(accountA), BUDGET, "A spent");
        assertEq(_spent(accountB), 2 * LIMIT, "B spent");
        assertEq(token.balanceOf(accountA), 0, "A debited only by A");
        assertEq(token.balanceOf(accountB), 2 * BUDGET - 2 * LIMIT, "B debited only by B");
        assertEq(token.balanceOf(service1), BUDGET, "service1");
        assertEq(token.balanceOf(service2), 2 * LIMIT, "service2");
    }

    // ------------------------------------------------------------------ fund

    function test_fund_movesExactlyBudgetOnce() public {
        _configureDemo(accountA);
        _fundOwner(10 * BUDGET);

        vm.expectEmit();
        emit SpendGuard.Funded(accountA, BUDGET);
        _ownerFund(accountA);

        assertTrue(guard.funded(accountA), "funded");
        assertEq(token.balanceOf(accountA), BUDGET, "account got budget");
        assertEq(token.balanceOf(owner), 9 * BUDGET, "owner paid budget");
    }

    function test_fund_secondSequentialCallRevertsWithoutMovingTokens() public {
        _configureDemo(accountA);
        _fundOwner(10 * BUDGET);
        _ownerFund(accountA);

        // Two setups racing on one Account: the chain orders them, the later one sees the flag.
        vm.prank(owner);
        vm.expectRevert(SpendGuard.AlreadyFunded.selector);
        guard.fund(accountA);

        assertEq(token.balanceOf(accountA), BUDGET, "account");
        assertEq(token.balanceOf(owner), 9 * BUDGET, "owner charged once");
    }

    function test_fund_twoCallsInOneTransactionMoveBudgetOnce() public {
        OwnerBatcher batcher = new OwnerBatcher();
        SpendGuard g = new SpendGuard(address(token), address(batcher));
        batcher.exec(address(g), abi.encodeCall(SpendGuard.configure, (accountA, _payees(service1), LIMIT, BUDGET)));
        token.mint(address(batcher), 10 * BUDGET);
        batcher.exec(address(token), abi.encodeCall(MockERC20.approve, (address(g), type(uint256).max)));

        (bool firstOk, bytes memory secondRevert) = batcher.fundTwice(address(g), accountA);

        assertTrue(firstOk, "first fund succeeded");
        assertTrue(
            keccak256(secondRevert) == keccak256(abi.encodeWithSelector(SpendGuard.AlreadyFunded.selector)),
            "second AlreadyFunded"
        );
        assertEq(token.balanceOf(accountA), BUDGET, "account got budget once");
        assertEq(token.balanceOf(address(batcher)), 9 * BUDGET, "owner charged once");
    }

    function test_fund_afterSpendDoesNotRefill() public {
        _configureDemo(accountA);
        _fundOwner(10 * BUDGET);
        _ownerFund(accountA);
        _approveGuard(accountA);
        _pay(accountA, service1, LIMIT);

        vm.prank(owner);
        vm.expectRevert(SpendGuard.AlreadyFunded.selector);
        guard.fund(accountA);

        assertEq(token.balanceOf(accountA), BUDGET - LIMIT, "not refilled");
        assertEq(token.balanceOf(owner), 9 * BUDGET, "owner charged once");
        assertEq(_spent(accountA), LIMIT, "spent kept");
    }

    function test_fund_thenSpendWholeBudget() public {
        _configureDemo(accountA);
        _fundOwner(BUDGET);
        _ownerFund(accountA);
        vm.prank(accountA);
        token.approve(address(guard), BUDGET);

        for (uint256 i; i < BUDGET / LIMIT; ++i) {
            _pay(accountA, service1, LIMIT);
        }
        _expectPayRevert(accountA, service1, 1, SpendGuard.OverBudget.selector);
        assertEq(token.balanceOf(accountA), 0, "budget spent");
        assertEq(token.balanceOf(service1), BUDGET, "payee");
    }

    function test_fund_withoutOwnerAllowance_rollsBackAndCanRetry() public {
        _configureDemo(accountA);
        token.mint(owner, 10 * BUDGET); // no approve

        vm.prank(owner);
        vm.expectRevert(SpendGuard.TransferFailed.selector);
        guard.fund(accountA);

        assertTrue(!guard.funded(accountA), "flag rolled back");
        assertEq(token.balanceOf(owner), 10 * BUDGET, "owner untouched");
        assertEq(token.balanceOf(accountA), 0, "account not credited");

        // recordLogs includes LOG opcodes from reverted calls. Record only the successful retry.
        vm.prank(owner);
        token.approve(address(guard), type(uint256).max);
        vm.recordLogs();
        _ownerFund(accountA);
        assertEq(_countFunded(vm.getRecordedLogs()), 1, "one Funded event on success");
        assertTrue(guard.funded(accountA), "funded after retry");
        assertEq(token.balanceOf(accountA), BUDGET, "account got budget");

        vm.prank(owner);
        vm.expectRevert(SpendGuard.AlreadyFunded.selector);
        guard.fund(accountA);
        assertEq(token.balanceOf(owner), 9 * BUDGET, "owner charged once");
    }

    function test_fund_ownerBalanceTooLow_rollsBack() public {
        _configureDemo(accountA);
        _fundOwner(BUDGET - 1);
        vm.prank(owner);
        vm.expectRevert(SpendGuard.TransferFailed.selector);
        guard.fund(accountA);
        assertTrue(!guard.funded(accountA), "flag rolled back");
        assertEq(token.balanceOf(owner), BUDGET - 1, "owner untouched");
    }

    function test_fund_tokenReturnsFalse_rollsBackAndCanRetry() public {
        _configureDemo(accountA);
        _fundOwner(10 * BUDGET);
        token.setReturnFalse(true, true);

        vm.prank(owner);
        vm.expectRevert(SpendGuard.TransferFailed.selector);
        guard.fund(accountA);

        assertTrue(!guard.funded(accountA), "flag rolled back");
        assertEq(token.balanceOf(owner), 10 * BUDGET, "owner untouched");
        assertEq(token.balanceOf(accountA), 0, "account not credited");

        token.setReturnFalse(false, false);
        vm.recordLogs();
        _ownerFund(accountA);
        assertEq(_countFunded(vm.getRecordedLogs()), 1, "one Funded event on success");
        assertTrue(guard.funded(accountA), "funded after retry");
        assertEq(token.balanceOf(owner), 9 * BUDGET, "owner charged once");
        assertEq(token.balanceOf(accountA), BUDGET, "account got budget");
    }

    function test_fund_setsFlagBeforeTransferFrom() public {
        SpyFundERC20 spy = new SpyFundERC20();
        SpendGuard g = new SpendGuard(address(spy), owner);
        vm.prank(owner);
        g.configure(accountA, _payees(service1), LIMIT, BUDGET);

        vm.prank(owner);
        g.fund(accountA);
        assertTrue(spy.called(), "transferFrom called");
        assertTrue(spy.fundedSeen(), "flag already set when token runs");
    }

    function test_fund_revertsForNonOwner() public {
        _configureDemo(accountA);
        _fundOwner(10 * BUDGET);
        vm.prank(stranger);
        vm.expectRevert(SpendGuard.NotOwner.selector);
        guard.fund(accountA);
        vm.prank(accountA);
        vm.expectRevert(SpendGuard.NotOwner.selector);
        guard.fund(accountA);
        assertTrue(!guard.funded(accountA), "not funded");
    }

    function test_fund_revertsBeforeConfigure() public {
        _fundOwner(10 * BUDGET);
        vm.prank(owner);
        vm.expectRevert(SpendGuard.NotConfigured.selector);
        guard.fund(accountA);
        vm.prank(owner);
        vm.expectRevert(SpendGuard.NotConfigured.selector);
        guard.fund(address(0));
        assertEq(token.balanceOf(owner), 10 * BUDGET, "owner untouched");
    }

    function test_fund_isolatedPerAccount() public {
        _configure(accountA, _payees(service1), LIMIT, BUDGET);
        _configure(accountB, _payees(service2), LIMIT, 3 * BUDGET);
        _fundOwner(10 * BUDGET);

        _ownerFund(accountA);
        assertTrue(!guard.funded(accountB), "B not funded by A");
        _expectPayRevert(accountB, service2, CENT, SpendGuard.NotFunded.selector);
        _ownerFund(accountB);

        assertEq(token.balanceOf(accountA), BUDGET, "A got its budget");
        assertEq(token.balanceOf(accountB), 3 * BUDGET, "B got its budget");
        assertEq(token.balanceOf(owner), 6 * BUDGET, "owner charged each budget once");
    }

    // ----------------------------------------------------------------- fuzz

    function testFuzz_pay_singlePaymentFollowsRules(uint256 amount, uint256 alreadySpent) public {
        amount = bound(amount, 0, 2 * BUDGET);
        alreadySpent = bound(alreadySpent, 0, BUDGET);
        _configure(accountA, _payees(service1), LIMIT, BUDGET);
        _setup(accountA);

        // reach `alreadySpent` with allowed payments
        uint256 left = alreadySpent;
        while (left > 0) {
            uint256 step = left > LIMIT ? LIMIT : left;
            _pay(accountA, service1, step);
            left -= step;
        }

        bytes4 expected;
        if (amount == 0) expected = SpendGuard.ZeroAmount.selector;
        else if (amount > LIMIT) expected = SpendGuard.OverPaymentLimit.selector;
        else if (alreadySpent + amount > BUDGET) expected = SpendGuard.OverBudget.selector;

        if (expected == bytes4(0)) {
            _pay(accountA, service1, amount);
            assertEq(_spent(accountA), alreadySpent + amount, "spent");
        } else {
            _expectPayRevert(accountA, service1, amount, expected);
            assertEq(_spent(accountA), alreadySpent, "spent unchanged");
        }
        assertEq(token.balanceOf(service1), _spent(accountA), "payee balance equals spent");
    }

    function testFuzz_fund_repeatedCallsMoveBudgetOnce(uint256 budget, uint256 calls) public {
        budget = bound(budget, 1, 1e15);
        calls = bound(calls, 1, 8);
        _configure(accountA, _payees(service1), LIMIT, budget);
        _fundOwner(2 * budget);

        uint256 successes;
        for (uint256 i; i < calls; ++i) {
            vm.prank(owner);
            (bool ok,) = address(guard).call(abi.encodeCall(SpendGuard.fund, (accountA)));
            if (ok) ++successes;
        }
        assertEq(successes, 1, "exactly one success");
        assertEq(token.balanceOf(accountA), budget, "account got budget once");
        assertEq(token.balanceOf(owner), budget, "owner charged once");
    }

    function testFuzz_pay_spentNeverExceedsBudget(uint256[12] memory amounts) public {
        _configure(accountA, _payees(service1), LIMIT, BUDGET);
        _setup(accountA);

        uint256 expectedSpent;
        for (uint256 i; i < amounts.length; ++i) {
            uint256 amount = bound(amounts[i], 1, 2 * LIMIT);
            vm.prank(accountA);
            (bool ok,) = address(guard).call(abi.encodeCall(SpendGuard.pay, (service1, amount)));
            bool allowed = amount <= LIMIT && expectedSpent + amount <= BUDGET;
            assertTrue(ok == allowed, "outcome matches rules");
            if (ok) expectedSpent += amount;
            assertEq(_spent(accountA), expectedSpent, "spent");
        }
        assertTrue(_spent(accountA) <= BUDGET, "spent <= budget");
        assertEq(token.balanceOf(service1), expectedSpent, "payee balance");
    }
}

contract DeploySpendGuardTest is TestBase {
    DeploySpendGuard internal script = new DeploySpendGuard();
    address internal constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

    function test_usdcFor_baseDefaultsToOfficialUsdc() public view {
        assertEq(script.usdcFor(8453, address(0)), BASE_USDC, "base default");
        assertEq(script.usdcFor(8453, BASE_USDC), BASE_USDC, "base explicit");
    }

    function test_usdcFor_baseRejectsOtherToken() public {
        vm.expectRevert(DeploySpendGuard.NotBaseUsdc.selector);
        script.usdcFor(8453, makeAddr("fakeUsdc"));
    }

    function test_usdcFor_otherChainRequiresAddress() public {
        vm.expectRevert(DeploySpendGuard.UsdcAddressRequired.selector);
        script.usdcFor(84532, address(0));
        assertEq(script.usdcFor(84532, makeAddr("token")), makeAddr("token"), "explicit token");
    }

    function test_run_deploysWithEnvAddresses() public {
        MockERC20 token = new MockERC20();
        address owner = makeAddr("licensrOwner");
        vm.setEnv("LICENSR_OWNER", vm.toString(owner));
        vm.setEnv("USDC_ADDRESS", vm.toString(address(token)));

        SpendGuard guard = script.run();
        assertEq(guard.usdc(), address(token), "usdc");
        assertEq(guard.licensrOwner(), owner, "owner");
    }
}
