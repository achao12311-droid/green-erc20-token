// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IRandomnessSource, IRewardRandomReceiver} from "../interfaces/IRandomnessSource.sol";

interface IVrfCoordinatorV2 {
    function requestRandomWords(
        bytes32 keyHash,
        uint256 subId,
        uint16 minimumRequestConfirmations,
        uint32 callbackGasLimit,
        uint32 numWords
    ) external returns (uint256 requestId);
}

/// @notice Chainlink VRF v2 adapter. Deploy only after a subscription and LINK are funded.
///         Local tests and the current Sepolia deploy keep using UnconfiguredRandomness.
contract ChainlinkVrfAdapter is IRandomnessSource {
    IVrfCoordinatorV2 public immutable coordinator;
    bytes32 public immutable keyHash;
    uint256 public immutable subscriptionId;
    uint16 public immutable minimumRequestConfirmations;
    uint32 public immutable callbackGasLimit;

    mapping(uint256 requestId => address receiver) public receiverOf;
    mapping(uint256 requestId => uint256 campaignId) public campaignOf;

    error OnlyCoordinator();
    error UnknownRequest(uint256 requestId);

    event RandomnessRequested(uint256 indexed campaignId, uint256 indexed requestId, address indexed receiver);

    constructor(
        IVrfCoordinatorV2 coordinator_,
        bytes32 keyHash_,
        uint256 subscriptionId_,
        uint16 minimumRequestConfirmations_,
        uint32 callbackGasLimit_
    ) {
        coordinator = coordinator_;
        keyHash = keyHash_;
        subscriptionId = subscriptionId_;
        minimumRequestConfirmations = minimumRequestConfirmations_;
        callbackGasLimit = callbackGasLimit_;
    }

    function request(uint256 campaignId) external returns (uint256 requestId) {
        requestId = coordinator.requestRandomWords(keyHash, subscriptionId, minimumRequestConfirmations, callbackGasLimit, 1);
        receiverOf[requestId] = msg.sender;
        campaignOf[requestId] = campaignId;
        emit RandomnessRequested(campaignId, requestId, msg.sender);
    }

    function rawFulfillRandomWords(uint256 requestId, uint256[] calldata randomWords) external {
        if (msg.sender != address(coordinator)) revert OnlyCoordinator();
        address receiver = receiverOf[requestId];
        if (receiver == address(0) || randomWords.length == 0) revert UnknownRequest(requestId);
        IRewardRandomReceiver(receiver).onRandomness(requestId, randomWords[0]);
    }
}
