// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, ebool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialToken} from "../interfaces/IConfidentialToken.sol";

/// @notice TEST ONLY. A minimal stand-in for an ERC-7984 token so Gorah can be tested locally.
/// It is not audited and does not implement the full standard. On testnet, Gorah uses Zama's mock token.
contract MockConfidentialToken is ZamaMultiChainConfig, IConfidentialToken {
    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;

    function mint(address to, externalEuint64 amount, bytes calldata proof) external {
        euint64 value = FHE.fromExternal(amount, proof);
        _balances[to] = FHE.add(_balances[to], value);
        FHE.allowThis(_balances[to]);
        FHE.allow(_balances[to], to);
    }

    function setOperator(address operator, uint48 until) external {
        _operators[msg.sender][operator] = until;
    }

    function isOperator(address holder, address spender) public view returns (bool) {
        return holder == spender || _operators[holder][spender] >= block.timestamp;
    }

    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64 transferred) {
        require(isOperator(from, msg.sender), "not operator");
        require(FHE.isAllowed(amount, msg.sender), "amount not allowed for caller");

        // Move only what the sender can cover; an overdraft transfers zero instead of reverting.
        ebool enough = FHE.le(amount, _balances[from]);
        transferred = FHE.select(enough, amount, FHE.asEuint64(0));

        _balances[from] = FHE.sub(_balances[from], transferred);
        _balances[to] = FHE.add(_balances[to], transferred);

        FHE.allowThis(_balances[from]);
        FHE.allow(_balances[from], from);
        FHE.allowThis(_balances[to]);
        FHE.allow(_balances[to], to);

        // The caller (the vault) needs to read the result, so it gets transient access.
        FHE.allowTransient(transferred, msg.sender);
    }
}
