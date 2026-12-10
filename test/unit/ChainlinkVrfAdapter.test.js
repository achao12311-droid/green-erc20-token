const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("ChainlinkVrfAdapter", function () {
  it("forwards one coordinator word to the campaign receiver", async function () {
    const coordinator = await ethers.deployContract("MockVrfCoordinator");
    const adapter = await ethers.deployContract("ChainlinkVrfAdapter", [
      await coordinator.getAddress(),
      ethers.id("test-key"),
      1,
      3,
      200_000,
    ]);
    const sink = await ethers.deployContract("RandomSink");
    const requestId = await sink.ask.staticCall(await adapter.getAddress(), 7);
    await sink.ask(await adapter.getAddress(), 7);
    expect(await adapter.campaignOf(requestId)).to.equal(7n);
    await coordinator.fulfill(await adapter.getAddress(), requestId, 99);
    expect(await sink.word()).to.equal(99n);
  });

  it("rejects a fulfillment that does not come from the coordinator", async function () {
    const coordinator = await ethers.deployContract("MockVrfCoordinator");
    const adapter = await ethers.deployContract("ChainlinkVrfAdapter", [
      await coordinator.getAddress(),
      ethers.id("test-key"),
      1,
      3,
      200_000,
    ]);
    await expect(adapter.rawFulfillRandomWords(1, [4])).to.be.revertedWithCustomError(adapter, "OnlyCoordinator");
  });
});
