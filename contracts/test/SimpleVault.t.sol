// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test, console} from "forge-std/Test.sol";
import {SimpleVault} from "../src/SimpleVault.sol";

/// @title SimpleVault 的自动化测试
/// @notice 用 Foundry 的 Test 框架验证合约的每个功能
contract SimpleVaultTest is Test {
    SimpleVault public vault;

    // 创建两个模拟用户地址
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    /// @notice 每个测试函数执行前都会先跑一遍 setUp
    function setUp() public {
        vault = new SimpleVault();

        // 给模拟用户各分配 10 ETH 的测试资金
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
    }

    // ==================== 存款测试 ====================

    function test_deposit_records_balance() public {
        vm.prank(alice); // 接下来的一次调用以 alice 身份执行
        vault.deposit{value: 1 ether}();

        assertEq(vault.balances(alice), 1 ether, "Alice balance should be 1 ETH");
        assertEq(vault.totalDeposits(), 1 ether, "Total deposits should be 1 ETH");
    }

    function test_deposit_multiple_times() public {
        vm.startPrank(alice); // 接下来的所有调用都以 alice 身份执行
        vault.deposit{value: 1 ether}();
        vault.deposit{value: 2 ether}();
        vm.stopPrank();

        assertEq(vault.balances(alice), 3 ether, "Alice should have 3 ETH total");
    }

    function test_deposit_reverts_with_zero_value() public {
        vm.prank(alice);
        vm.expectRevert("Must send ETH");
        vault.deposit{value: 0}();
    }

    // ==================== 取款测试 ====================

    function test_withdraw_sends_eth_back() public {
        // 先存入
        vm.startPrank(alice);
        vault.deposit{value: 3 ether}();

        uint256 balanceBefore = alice.balance;

        // 再提取 1 ETH
        vault.withdraw(1 ether);
        vm.stopPrank();

        assertEq(vault.balances(alice), 2 ether, "Alice vault balance should be 2 ETH");
        assertEq(alice.balance, balanceBefore + 1 ether, "Alice wallet should receive 1 ETH");
    }

    function test_withdraw_reverts_if_insufficient() public {
        vm.startPrank(alice);
        vault.deposit{value: 1 ether}();

        vm.expectRevert("Insufficient balance");
        vault.withdraw(2 ether);
        vm.stopPrank();
    }

    function test_withdraw_reverts_with_zero_amount() public {
        vm.prank(alice);
        vm.expectRevert("Amount must be > 0");
        vault.withdraw(0);
    }

    // ==================== 多用户隔离测试 ====================

    function test_users_balances_are_isolated() public {
        vm.prank(alice);
        vault.deposit{value: 5 ether}();

        vm.prank(bob);
        vault.deposit{value: 2 ether}();

        assertEq(vault.balances(alice), 5 ether, "Alice should have 5 ETH");
        assertEq(vault.balances(bob), 2 ether, "Bob should have 2 ETH");
        assertEq(vault.totalDeposits(), 7 ether, "Total should be 7 ETH");

        // Bob 提取不会影响 Alice
        vm.prank(bob);
        vault.withdraw(1 ether);

        assertEq(vault.balances(alice), 5 ether, "Alice still has 5 ETH");
        assertEq(vault.balances(bob), 1 ether, "Bob now has 1 ETH");
    }

    // ==================== 查询函数测试 ====================

    function test_getMyBalance_returns_caller_balance() public {
        vm.startPrank(alice);
        vault.deposit{value: 4 ether}();
        assertEq(vault.getMyBalance(), 4 ether);
        vm.stopPrank();
    }

    function test_getVaultBalance_matches_total() public {
        vm.prank(alice);
        vault.deposit{value: 3 ether}();

        vm.prank(bob);
        vault.deposit{value: 2 ether}();

        assertEq(vault.getVaultBalance(), 5 ether, "Vault ETH balance should be 5");
    }

    // ==================== 所有权测试 ====================

    function test_owner_is_deployer() public view {
        assertEq(vault.owner(), address(this), "Owner should be the deployer");
    }
}
