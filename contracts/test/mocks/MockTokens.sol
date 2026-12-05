// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice USDC-like ERC-20: returns true on success, reverts on missing balance or allowance.
/// `returnFalse` switches failures (and, when `alwaysFalse` is set, every transferFrom) to `return false`.
contract MockERC20 {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    bool public returnFalse;
    bool public alwaysFalse;

    event Transfer(address indexed from, address indexed to, uint256 value);

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    /// @dev Models USDC leaving an address by other means (e.g. the owner withdrawing from the Account).
    function burn(address from, uint256 amount) external {
        balanceOf[from] -= amount;
    }

    function setReturnFalse(bool onFailure, bool always) external {
        returnFalse = onFailure;
        alwaysFalse = always;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        if (alwaysFalse) return false;
        if (allowance[from][msg.sender] < amount || balanceOf[from] < amount) {
            if (returnFalse) return false;
            revert("MockERC20: insufficient balance or allowance");
        }
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
        return true;
    }
}

/// @notice Token whose transferFrom returns no data (USDT-style); reverts on failure.
contract MockNoReturnERC20 {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external {
        allowance[msg.sender][spender] = amount;
    }

    function transferFrom(address from, address to, uint256 amount) external {
        require(allowance[from][msg.sender] >= amount && balanceOf[from] >= amount, "no funds");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }
}

/// @notice Token whose transferFrom succeeds with return data that is not a single `true` word.
contract MockOddReturnERC20 {
    bytes public returnData;

    function setReturnData(bytes calldata data) external {
        returnData = data;
    }

    function transferFrom(address, address, uint256) external view {
        bytes memory data = returnData;
        assembly {
            return(add(data, 32), mload(data))
        }
    }
}

interface ISpendGuardRules {
    function rules(address account)
        external
        view
        returns (bool configured, uint256 perPaymentLimit, uint256 budget, uint256 spent);
    function funded(address account) external view returns (bool);
}

/// @notice Records the Account's spent total that SpendGuard has stored at the moment transferFrom runs.
contract SpyERC20 {
    uint256 public spentSeen;
    bool public called;

    function transferFrom(address from, address, uint256) external returns (bool) {
        (,,, uint256 spent) = ISpendGuardRules(msg.sender).rules(from);
        spentSeen = spent;
        called = true;
        return true;
    }
}

/// @notice Records whether SpendGuard had already marked the recipient Account as funded when transferFrom runs.
contract SpyFundERC20 {
    bool public fundedSeen;
    bool public called;

    function transferFrom(address, address to, uint256) external returns (bool) {
        fundedSeen = ISpendGuardRules(msg.sender).funded(to);
        called = true;
        return true;
    }
}

/// @notice Contract used as licensrOwner to send two `fund` calls inside one transaction.
contract OwnerBatcher {
    function exec(address target, bytes calldata data) external returns (bytes memory ret) {
        bool ok;
        (ok, ret) = target.call(data);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
    }

    function fundTwice(address guard, address account) external returns (bool firstOk, bytes memory secondRevert) {
        (firstOk,) = guard.call(abi.encodeWithSignature("fund(address)", account));
        bool secondOk;
        (secondOk, secondRevert) = guard.call(abi.encodeWithSignature("fund(address)", account));
        require(!secondOk, "second fund succeeded");
    }
}
