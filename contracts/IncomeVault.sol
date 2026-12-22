// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, euint64, ebool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialToken} from "./interfaces/IConfidentialToken.sol";

/// @title IncomeVault
/// @notice Workers receive confidential-token payments through invoices. Income is added up per
/// 30-day period as encrypted values. Only the worker can decrypt their own totals; the ProofIssuer
/// contract can compute on them but cannot reveal them.
/// @dev What is public: invoice ids, worker and payer addresses, and the fact that a payment happened.
/// What is encrypted: every payment amount, the per-period totals and the distinct-payer count.
contract IncomeVault is ZamaMultiChainConfig {
    uint256 public constant PERIOD = 30 days;

    struct Invoice {
        address worker;
        bool paid;
    }

    struct PaymentRecord {
        bytes32 invoiceId;
        address payer;
        uint32 period;
        uint64 paidAt;
    }

    IConfidentialToken public immutable token;
    address public immutable deployer;
    address public issuer;

    mapping(bytes32 => Invoice) public invoices;
    mapping(address => mapping(uint32 => euint64)) private _periodIncome;
    mapping(address => euint8) private _payerCount;
    mapping(address => mapping(address => bool)) private _seenPayer;
    // Public lists so apps can read history with plain calls instead of scanning event logs.
    mapping(address => bytes32[]) private _invoicesOf;
    mapping(address => PaymentRecord[]) private _paymentsOf;

    event InvoiceCreated(bytes32 indexed invoiceId, address indexed worker);
    event InvoicePaid(bytes32 indexed invoiceId, address indexed worker, address indexed payer, uint32 period);
    event IssuerSet(address indexed issuer);

    constructor(IConfidentialToken token_) {
        token = token_;
        deployer = msg.sender;
    }

    /// @notice One-time wiring of the ProofIssuer that is allowed to compute on income totals.
    function setIssuer(address issuer_) external {
        require(msg.sender == deployer, "only deployer");
        require(issuer == address(0), "issuer already set");
        issuer = issuer_;
        emit IssuerSet(issuer_);
    }

    /// @notice The worker creates a single-use invoice. The amount is chosen by the payer and stays encrypted.
    function createInvoice(bytes32 invoiceId) external {
        require(invoices[invoiceId].worker == address(0), "invoice exists");
        invoices[invoiceId] = Invoice({worker: msg.sender, paid: false});
        _invoicesOf[msg.sender].push(invoiceId);
        emit InvoiceCreated(invoiceId, msg.sender);
    }

    /// @notice Pays an invoice with an encrypted amount. The payer must first call
    /// `token.setOperator(address(vault), until)`.
    function pay(bytes32 invoiceId, externalEuint64 encryptedAmount, bytes calldata inputProof) external {
        Invoice storage invoice = invoices[invoiceId];
        require(invoice.worker != address(0), "unknown invoice");
        require(!invoice.paid, "already paid");
        invoice.paid = true;
        address worker = invoice.worker;

        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        FHE.allowTransient(amount, address(token));
        euint64 sent = token.confidentialTransferFrom(msg.sender, worker, amount);

        // Count the income against the current 30-day period.
        uint32 period = uint32(block.timestamp / PERIOD);
        euint64 total = FHE.add(_periodIncome[worker][period], sent);
        _periodIncome[worker][period] = total;
        _grantTotal(total, worker);

        // Count each payer once, and only when something was really moved.
        if (!_seenPayer[worker][msg.sender]) {
            _seenPayer[worker][msg.sender] = true;
            ebool moved = FHE.gt(sent, FHE.asEuint64(0));
            euint8 count = FHE.add(_payerCount[worker], FHE.select(moved, FHE.asEuint8(1), FHE.asEuint8(0)));
            _payerCount[worker] = count;
            FHE.allowThis(count);
            FHE.allow(count, worker);
            if (issuer != address(0)) FHE.allow(count, issuer);
        }

        _paymentsOf[worker].push(
            PaymentRecord({invoiceId: invoiceId, payer: msg.sender, period: period, paidAt: uint64(block.timestamp)})
        );
        emit InvoicePaid(invoiceId, worker, msg.sender, period);
    }

    /// @notice Invoice ids a worker has created, oldest first.
    function invoicesOf(address worker) external view returns (bytes32[] memory) {
        return _invoicesOf[worker];
    }

    /// @notice Public payment history of a worker (who paid which invoice and when, never how much).
    function paymentsOf(address worker) external view returns (PaymentRecord[] memory) {
        return _paymentsOf[worker];
    }

    /// @notice Encrypted income handle for a worker and period. Only permitted addresses can decrypt it.
    function periodIncome(address worker, uint32 period) external view returns (euint64) {
        return _periodIncome[worker][period];
    }

    /// @notice Encrypted count of distinct payers for a worker.
    function payerCount(address worker) external view returns (euint8) {
        return _payerCount[worker];
    }

    function currentPeriod() external view returns (uint32) {
        return uint32(block.timestamp / PERIOD);
    }

    function _grantTotal(euint64 total, address worker) private {
        FHE.allowThis(total);
        FHE.allow(total, worker);
        if (issuer != address(0)) FHE.allow(total, issuer);
    }
}
