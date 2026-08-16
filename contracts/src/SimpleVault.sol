// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title SimpleVault — 你的第一个智能合约
/// @notice 一个最简单的 ETH 存取金库，用于学习 Solidity 基础概念
/// @dev 仅供教学使用，不要在主网上存入真实资金
contract SimpleVault {
    // ==================== 状态变量 ====================

    /// @notice 记录每个地址的存款余额（单位: wei）
    mapping(address => uint256) public balances;

    /// @notice 记录金库的总存款额
    uint256 public totalDeposits;

    /// @notice 合约部署者（管理员）
    address public immutable owner;

    // ==================== 事件 ====================
    // 事件就像"日志"，前端可以监听这些事件来更新 UI

    event Deposit(address indexed user, uint256 amount);
    event Withdraw(address indexed user, uint256 amount);

    // ==================== 构造函数 ====================
    // 只在合约部署时执行一次

    constructor() {
        owner = msg.sender; // 部署合约的人就是 owner
    }

    // ==================== 核心功能 ====================

    /// @notice 存入 ETH 到金库
    /// @dev 调用时需要附带 ETH（msg.value > 0）
    function deposit() external payable {
        require(msg.value > 0, "Must send ETH");

        balances[msg.sender] += msg.value;
        totalDeposits += msg.value;

        emit Deposit(msg.sender, msg.value);
    }

    /// @notice 从金库中提取指定数量的 ETH
    /// @param amount 要提取的金额（单位: wei）
    function withdraw(uint256 amount) external {
        require(amount > 0, "Amount must be > 0");
        require(balances[msg.sender] >= amount, "Insufficient balance");

        // 先更新余额，再转账（防止重入攻击）
        balances[msg.sender] -= amount;
        totalDeposits -= amount;

        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "Transfer failed");

        emit Withdraw(msg.sender, amount);
    }

    /// @notice 查询调用者的存款余额
    /// @return 调用者的余额（单位: wei）
    function getMyBalance() external view returns (uint256) {
        return balances[msg.sender];
    }

    /// @notice 查询金库中 ETH 的实际余额
    /// @return 合约持有的 ETH 总量（单位: wei）
    function getVaultBalance() external view returns (uint256) {
        return address(this).balance;
    }
}
