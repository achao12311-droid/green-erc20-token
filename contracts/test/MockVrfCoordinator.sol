// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IRandomnessSource, IRewardRandomReceiver} from "../interfaces/IRandomnessSource.sol";
import {ChainlinkVrfAdapter} from "../rewards/ChainlinkVrfAdapter.sol";

contract MockVrfCoordinator {
    uint256 public nextId = 1;

    function requestRandomWords(bytes32, uint256, uint16, uint32, uint32) external returns (uint256 requestId) {
        requestId = nextId++;
    }

    function fulfill(ChainlinkVrfAdapter adapter, uint256 requestId, uint256 word) external {
        uint256[] memory words = new uint256[](1);
        words[0] = word;
        adapter.rawFulfillRandomWords(requestId, words);
    }
}

contract RandomSink is IRewardRandomReceiver {
    uint256 public word;

    function ask(IRandomnessSource source, uint256 campaignId) external returns (uint256) {
        return source.request(campaignId);
    }

    function onRandomness(uint256, uint256 randomness) external {
        word = randomness;
    }
}
