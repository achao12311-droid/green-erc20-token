import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { steamTradeUrl } from "./steam.ts";

export type GiveawayEntry = {
  wallet: string;
  steamTradeUrl: string;
  txHash: string;
  at: string;
};

export type Giveaway = {
  id: string;
  skinName: string;
  skinNote: string;
  ticketWei: string;
  token: string;
  treasury: string;
  winnerCount: number;
  endsAt: string;
  status: "open" | "drawn";
  entries: GiveawayEntry[];
  winners: string[];
  drawnAt: string | null;
  drawMethod: string | null;
};

export function monthlyWindow(now = new Date()): { label: string; endsAt: string } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric" }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const endsAt = new Date(Date.UTC(nextYear, nextMonth - 1, 1) - 8 * 60 * 60 * 1000).toISOString();
  return { label: `${year}年${month}月抽獎`, endsAt };
}

export function ensureMonthlyGiveaway(store: GiveawayStore, input: { token: string; treasury: string; ticketWei: string }): Giveaway {
  const month = monthlyWindow();
  const existing = store.list().find((row) => row.endsAt === month.endsAt);
  if (existing) return existing;
  return store.create({
    skinName: month.label,
    skinNote: "",
    ticketWei: input.ticketWei,
    token: input.token,
    treasury: input.treasury,
    winnerCount: 2,
    endsAt: month.endsAt,
  });
}

export function ecoToWei(text: string): bigint | null {
  if (!/^\d+(\.\d{1,18})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const wei = BigInt(whole) * 10n ** 18n + BigInt(fraction.padEnd(18, "0"));
  return wei > 0n ? wei : null;
}

export class GiveawayStore {
  private rows: Giveaway[] = [];
  private readonly file: string | undefined;

  constructor(file?: string) {
    this.file = file;
    if (!file) return;
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8")) as Giveaway[];
      if (Array.isArray(parsed)) this.rows = parsed;
    } catch {
      this.rows = [];
    }
  }

  list(): Giveaway[] {
    return this.rows.map((row) => structuredClone(row));
  }

  get(id: string): Giveaway | undefined {
    const found = this.rows.find((row) => row.id === id);
    return found ? structuredClone(found) : undefined;
  }

  create(input: Omit<Giveaway, "id" | "status" | "entries" | "winners" | "drawnAt" | "drawMethod">): Giveaway {
    const created: Giveaway = {
      ...input,
      id: randomUUID(),
      status: "open",
      entries: [],
      winners: [],
      drawnAt: null,
      drawMethod: null,
    };
    this.rows.unshift(created);
    this.save();
    return structuredClone(created);
  }

  entryUsed(txHash: string): boolean {
    const hash = txHash.toLowerCase();
    return this.rows.some((row) => row.entries.some((entry) => entry.txHash.toLowerCase() === hash));
  }

  addEntry(id: string, entry: Omit<GiveawayEntry, "at">): Giveaway | "closed" | "duplicate" | "missing" | "bad_steam" {
    const steam = steamTradeUrl(entry.steamTradeUrl);
    if (!steam) return "bad_steam";
    const found = this.rows.find((row) => row.id === id);
    if (!found) return "missing";
    if (found.status !== "open" || Date.parse(found.endsAt) <= Date.now()) return "closed";
    const wallet = entry.wallet.toLowerCase();
    if (found.entries.some((item) => item.wallet === wallet)) return "duplicate";
    if (this.entryUsed(entry.txHash)) return "duplicate";
    found.entries.push({ wallet, steamTradeUrl: steam, txHash: entry.txHash.toLowerCase(), at: new Date().toISOString() });
    this.save();
    return structuredClone(found);
  }

  draw(id: string): Giveaway | "missing" | "empty" | "drawn" {
    const found = this.rows.find((row) => row.id === id);
    if (!found) return "missing";
    if (found.status === "drawn") return "drawn";
    if (found.entries.length === 0) return "empty";
    const pool = [...found.entries];
    const want = Math.min(found.winnerCount, pool.length);
    const winners: string[] = [];
    while (winners.length < want) {
      const index = randomInt(pool.length);
      winners.push(pool.splice(index, 1)[0].wallet);
    }
    found.winners = winners;
    found.status = "drawn";
    found.drawnAt = new Date().toISOString();
    found.drawMethod = "server_csprng";
    this.save();
    return structuredClone(found);
  }

  private save() {
    if (!this.file) return;
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.rows));
  }
}
