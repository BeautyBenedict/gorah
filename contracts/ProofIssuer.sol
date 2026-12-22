// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IncomeVault} from "./IncomeVault.sol";

/// @title ProofIssuer
/// @notice Turns a worker's encrypted income into a result for ONE chosen verifier (a lender, landlord
/// or bank). The verifier can decrypt two values: whether the criteria are met, and an approved limit.
/// They never see monthly totals, individual payment amounts or the income pattern.
/// @dev The criteria are public inputs, so the verifier and worker agree on them in the open.
/// LIMITS (also in docs/DESIGN.md): decryption permission on a result cannot be revoked or expire on-chain.
/// `issuedAt` is a record the verifier should check against its own freshness policy. Distinct-payer
/// counting reduces, but does not stop, self-payment from many wallets.
contract ProofIssuer is ZamaMultiChainConfig {
    uint8 public constant MAX_MONTHS = 12;
    /// @notice The approved limit is this many times the average monthly income.
    uint64 public constant LIMIT_MULTIPLIER = 3;

    /// @param months how many recent 30-day periods to look at (1 to 12)
    /// @param minAvgMonthly smallest average monthly income that counts as approved (token base units)
    /// @param minPayers smallest number of distinct payers
    /// @param minActiveMonths months in the window that must show any income (consistency)
    struct Criteria {
        uint8 months;
        uint8 minPayers;
        uint8 minActiveMonths;
        uint64 minAvgMonthly;
    }

    struct Attestation {
        address worker;
        address verifier;
        uint64 issuedAt;
        Criteria criteria;
        ebool approved;
        euint64 limit;
    }

    IncomeVault public immutable vault;
    uint256 public attestationCount;
    mapping(address => uint256[]) private _forVerifier;
    mapping(uint256 => Attestation) private _attestations;

    event AttestationIssued(uint256 indexed id, address indexed worker, address indexed verifier);

    constructor(IncomeVault vault_) {
        vault = vault_;
    }

    /// @notice The worker asks for a result for `verifier` over their most recent periods.
    function issue(address verifier, Criteria calldata criteria) external returns (uint256 id) {
        require(verifier != address(0), "no verifier");
        require(criteria.months > 0 && criteria.months <= MAX_MONTHS, "bad window");
        require(criteria.minActiveMonths <= criteria.months, "bad consistency");
        require(vault.currentPeriod() + 1 >= criteria.months, "window too long");

        (ebool approved, euint64 limit) = _evaluate(msg.sender, criteria);

        id = ++attestationCount;
        _forVerifier[verifier].push(id);
        Attestation storage a = _attestations[id];
        a.worker = msg.sender;
        a.verifier = verifier;
        a.issuedAt = uint64(block.timestamp);
        a.criteria = criteria;
        a.approved = approved;
        a.limit = limit;

        FHE.allowThis(approved);
        FHE.allowThis(limit);
        FHE.allow(approved, verifier);
        FHE.allow(limit, verifier);
        FHE.allow(approved, msg.sender);
        FHE.allow(limit, msg.sender);

        emit AttestationIssued(id, msg.sender, verifier);
    }

    /// @notice Public record of what was asked, plus encrypted results only the worker and verifier can decrypt.
    /// @notice Ids of the results shared with a verifier, oldest first.
    function attestationsFor(address verifier) external view returns (uint256[] memory) {
        return _forVerifier[verifier];
    }

    function getAttestation(uint256 id) external view returns (Attestation memory) {
        return _attestations[id];
    }

    function _evaluate(
        address worker,
        Criteria calldata criteria
    ) private returns (ebool approved, euint64 limit) {
        (euint64 total, euint8 active) = _sumWindow(worker, criteria.months);

        // Public criteria against encrypted totals: only comparisons with plain scalars are needed.
        ebool incomeOk = FHE.ge(total, uint64(criteria.minAvgMonthly) * uint64(criteria.months));
        ebool payersOk = FHE.ge(vault.payerCount(worker), criteria.minPayers);
        ebool consistentOk = FHE.ge(active, criteria.minActiveMonths);
        approved = FHE.and(incomeOk, FHE.and(payersOk, consistentOk));

        euint64 rawLimit = FHE.div(FHE.mul(total, LIMIT_MULTIPLIER), uint64(criteria.months));
        limit = FHE.select(approved, rawLimit, FHE.asEuint64(0));
    }

    function _sumWindow(address worker, uint8 months) private returns (euint64 total, euint8 active) {
        uint32 current = vault.currentPeriod();
        total = FHE.asEuint64(0);
        active = FHE.asEuint8(0);
        for (uint8 i = 0; i < months; i++) {
            euint64 income = vault.periodIncome(worker, current - i);
            total = FHE.add(total, income);
            ebool hasIncome = FHE.gt(income, FHE.asEuint64(0));
            active = FHE.add(active, FHE.select(hasIncome, FHE.asEuint8(1), FHE.asEuint8(0)));
        }
    }
}
