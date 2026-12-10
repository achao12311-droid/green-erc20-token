import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { Wallet } from "ethers";
import { buildServer } from "../server.ts";
import { GiveawayStore, ensureMonthlyGiveaway, monthlyWindow } from "./store.ts";

const admin = new Wallet("0x" + "0".repeat(63) + "1");
const player = new Wallet("0x" + "0".repeat(63) + "2");
const token = "0x00000000000000000000000000000000000000aa";

test("a paid entry keeps the Steam trade URL for the organizer only", async () => {
  process.env.ADMIN_KEY = "test-admin-key";
  const store = new GiveawayStore();
  const seen: string[] = [];
  const app = await buildServer({
    giveaways: store,
    verifyTicketPayment: async (input) => {
      seen.push(input.txHash);
      return input.txHash.endsWith("ab");
    },
  });
  const adminCookie = await signIn(app, admin);
  const locked = await app.inject({
    method: "POST",
    url: "/api/v1/giveaways",
    headers: { cookie: adminCookie },
    payload: { ticketEco: "1.5", token },
  });
  assert.equal(locked.statusCode, 403);
  const wrong = await app.inject({ method: "POST", url: "/api/v1/admin/host", payload: { key: "nope" } });
  assert.equal(wrong.statusCode, 403);
  const unlocked = await app.inject({ method: "POST", url: "/api/v1/admin/host", payload: { key: "test-admin-key" } });
  assert.equal(unlocked.statusCode, 200, unlocked.body);
  const hostCookie = String(unlocked.headers["set-cookie"]).split(";")[0];
  const cookie = adminCookie + "; " + hostCookie;
  const created = await app.inject({
    method: "POST",
    url: "/api/v1/giveaways",
    headers: { cookie },
    payload: { ticketEco: "1.5", token },
  });
  assert.equal(created.statusCode, 201, created.body);
  assert.equal(created.json().winnerCount, 2);
  assert.match(created.json().skinName, /月抽獎$/);
  const again = await app.inject({
    method: "POST",
    url: "/api/v1/giveaways",
    headers: { cookie },
    payload: { ticketEco: "1.5", token },
  });
  assert.equal(again.statusCode, 409);
  const id = created.json().id as string;
  assert.equal(created.json().treasury, admin.address);
  const playerCookie = await signIn(app, player);
  const unpaid = await app.inject({
    method: "POST",
    url: "/api/v1/giveaways/" + id + "/entries",
    headers: { cookie: playerCookie },
    payload: { steamTradeUrl: "https://steamcommunity.com/tradeoffer/new/?partner=99&token=secret1", txHash: "0x" + "11".repeat(32) },
  });
  assert.equal(unpaid.statusCode, 402);
  const badSteam = await app.inject({
    method: "POST",
    url: "/api/v1/giveaways/" + id + "/entries",
    headers: { cookie: playerCookie },
    payload: { steamTradeUrl: "https://example.com/trade", txHash: "0x" + "ab".repeat(32) },
  });
  assert.equal(badSteam.statusCode, 400);
  const entered = await app.inject({
    method: "POST",
    url: "/api/v1/giveaways/" + id + "/entries",
    headers: { cookie: playerCookie },
    payload: { steamTradeUrl: "https://steamcommunity.com/tradeoffer/new/?partner=99&token=secret1", txHash: "0x" + "ab".repeat(32) },
  });
  assert.equal(entered.statusCode, 201, entered.body);
  assert.equal(entered.json().myTradeUrl.includes("partner=99"), true);
  const publicList = await app.inject({ method: "GET", url: "/api/v1/giveaways" });
  assert.equal(publicList.json().items[0].myTradeUrl, null);
  assert.equal(JSON.stringify(publicList.json()).includes("secret1"), false);
  const hidden = await app.inject({ method: "GET", url: "/api/v1/giveaways/" + id + "/entries", headers: { cookie: playerCookie } });
  assert.equal(hidden.statusCode, 403);
  const visible = await app.inject({ method: "GET", url: "/api/v1/giveaways/" + id + "/entries", headers: { cookie } });
  assert.equal(visible.statusCode, 200);
  assert.equal(visible.json().entries[0].steamTradeUrl.includes("token=secret1"), true);
  assert.equal(seen.length, 2);
  await app.close();
});

test("this month's lottery is opened once", () => {
  const store = new GiveawayStore();
  const month = monthlyWindow();
  const first = ensureMonthlyGiveaway(store, { token, treasury: admin.address, ticketWei: "1000000000000000000" });
  const second = ensureMonthlyGiveaway(store, { token, treasury: admin.address, ticketWei: "1000000000000000000" });
  assert.equal(first.id, second.id);
  assert.equal(first.winnerCount, 2);
  assert.equal(first.endsAt, month.endsAt);
  assert.equal(store.list().length, 1);
});

test("drawing picks two different wallets", () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "eco-draw-")), "giveaways.json");
  const store = new GiveawayStore(file);
  const created = store.create({
    skinName: "2026年11月抽獎",
    skinNote: "",
    ticketWei: "1",
    token,
    treasury: admin.address,
    winnerCount: 2,
    endsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  });
  for (const n of ["1", "2", "3"]) {
    const saved = store.addEntry(created.id, {
      wallet: "0x" + n.padStart(40, "0"),
      steamTradeUrl: "https://steamcommunity.com/tradeoffer/new/?partner=99&token=secret1",
      txHash: "0x" + n.padStart(64, "a"),
    });
    assert.equal(typeof saved, "object");
  }
  const rows = JSON.parse(readFileSync(file, "utf8")) as { endsAt: string }[];
  rows[0].endsAt = new Date(Date.now() - 1000).toISOString();
  writeFileSync(file, JSON.stringify(rows));
  const drawn = new GiveawayStore(file).draw(created.id);
  assert.equal(typeof drawn, "object");
  if (typeof drawn === "string") return;
  assert.equal(drawn.winners.length, 2);
  assert.equal(new Set(drawn.winners).size, 2);
});

async function signIn(app: Awaited<ReturnType<typeof buildServer>>, wallet: Wallet): Promise<string> {
  const nonce = await app.inject({ method: "POST", url: "/api/v1/auth/nonce", payload: { address: wallet.address } });
  const issued = nonce.json().nonce as string;
  const message = [
    "localhost wants you to sign in with your Ethereum account:",
    wallet.address,
    "",
    "Sign in to ECO",
    "",
    "URI: http://localhost",
    "Version: 1",
    "Chain ID: 11155111",
    "Nonce: " + issued,
    "Issued At: 2026-11-03T00:00:00.000Z",
  ].join("\n");
  const signature = await wallet.signMessage(message);
  const verified = await app.inject({ method: "POST", url: "/api/v1/auth/verify", payload: { message, signature } });
  assert.equal(verified.statusCode, 200, verified.body);
  return String(verified.headers["set-cookie"]).split(";")[0];
}
