import assert from "node:assert/strict";
import test from "node:test";
import { steamTradeUrl } from "./steam.ts";

test("accepts a Steam trade offer link and drops anything else", () => {
  const url = steamTradeUrl("https://steamcommunity.com/tradeoffer/new/?partner=123456&token=Ab12cd_-");
  assert.equal(url, "https://steamcommunity.com/tradeoffer/new/?partner=123456&token=Ab12cd_-");
  assert.equal(steamTradeUrl("http://steamcommunity.com/tradeoffer/new/?partner=123456&token=Ab12cd_-"), null);
  assert.equal(steamTradeUrl("https://example.com/tradeoffer/new/?partner=123456&token=Ab12cd_-"), null);
  assert.equal(steamTradeUrl("https://steamcommunity.com/tradeoffer/new/?partner=0&token=Ab12cd_-"), null);
  assert.equal(steamTradeUrl("https://steamcommunity.com/profiles/1"), null);
});
