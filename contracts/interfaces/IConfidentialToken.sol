// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @notice The slice of ERC-7984 (confidential fungible token) that Gorah uses.
/// @dev Signatures follow the ERC-7984 draft (https://eips.ethereum.org/EIPS/eip-7984). Handles are
/// `euint64`, which is ABI-identical to the `bytes32` used in the EIP text.
/// OPEN ITEM: confirm the ACL behaviour of the handle returned by `confidentialTransferFrom` against the
/// deployed BSC-testnet confidential token before relying on it (see docs/DESIGN.md).
interface IConfidentialToken {
    /// @notice Lets `operator` move the caller's tokens until the (plaintext) timestamp `until`.
    function setOperator(address operator, uint48 until) external;

    function isOperator(address holder, address spender) external view returns (bool);

    /// @notice Moves `amount` from `from` to `to`; the caller must be an operator of `from`.
    /// @return transferred the amount actually moved (an encrypted handle).
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64 transferred);

    function confidentialBalanceOf(address account) external view returns (euint64);
}
