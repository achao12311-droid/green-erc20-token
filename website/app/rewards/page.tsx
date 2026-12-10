"use client";

import { FormEvent, useEffect, useState } from "react";
import { formatUnits } from "viem";
import { sepolia } from "wagmi/chains";
import { useAccount, useSignMessage, useWriteContract } from "wagmi";
import { waitForTransactionReceipt } from "wagmi/actions";
import { Notice, Shell } from "../../components/Shell";
import { apiUrl, isAddress, tokenAddress } from "../../lib/config";
import { config } from "../../lib/wagmi";

type Campaign = {
  id: string;
  skinName: string;
  skinNote: string;
  ticketWei: string;
  token: `0x${string}`;
  treasury: `0x${string}`;
  winnerCount: number;
  endsAt: string;
  status: "open" | "drawn";
  entryCount: number;
  winners: string[];
  joined: boolean;
  myTradeUrl: string | null;
  drawMethod: string | null;
};

const transferAbi = [
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
] as const;

export default function RewardsPage() {
  const account = useAccount();
  const { signMessageAsync } = useSignMessage();
  const { writeContractAsync } = useWriteContract();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [message, setMessage] = useState("本月抽獎還沒開放。");
  const [trades, setTrades] = useState<Record<string, { wallet: string; steamTradeUrl: string }[]>>({});
  const [host, setHost] = useState(false);

  async function load() {
    const response = await fetch(apiUrl + "/api/v1/giveaways", { credentials: "include" });
    if (!response.ok) {
      setMessage("抽獎清單沒有讀到。免費主機剛醒來時要等一下，然後重新整理。");
      return;
    }
    const body = await response.json();
    const items = body.items || [];
    setCampaigns(items);
    if (items.length === 0) setMessage("本月抽獎還沒開放。");
  }

  useEffect(() => {
    load();
    fetch(apiUrl + "/api/v1/admin/host", { credentials: "include" })
      .then((response) => response.json())
      .then((body) => setHost(Boolean(body.host)))
      .catch(() => setHost(false));
  }, []);

  async function unlockHost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = String(new FormData(event.currentTarget).get("key") || "");
    const response = await fetch(apiUrl + "/api/v1/admin/host", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key }),
    });
    setHost(response.ok);
    setMessage(response.ok ? "管理鑰匙正確。現在可以建立本月抽獎。" : "管理鑰匙不對。");
  }

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account.address) {
      setMessage("請先連接錢包。");
      return;
    }
    const form = new FormData(event.currentTarget);
    const signedIn = await signIn(account.address, signMessageAsync);
    if (!signedIn) {
      setMessage("請先連接錢包並簽名。票款會轉進這個錢包。");
      return;
    }
    const typed = String(form.get("ticketEco") || "").trim();
    const ticketEco = typed || "1";
    if (!/^\d+(\.\d{1,18})?$/.test(ticketEco) || Number(ticketEco) <= 0) {
      setMessage("票價要填大於 0 的數字，例如 1。");
      return;
    }
    const response = await fetch(apiUrl + "/api/v1/giveaways", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ticketEco,
        token: String(form.get("token") || (isAddress(tokenAddress) ? tokenAddress : "")),
      }),
    });
    const body = await response.json();
    if (!response.ok) {
      const reason = body.error === "month_open"
        ? "這個月已經有一場抽獎。"
        : body.error === "invalid_ticket"
          ? "票價要填大於 0 的數字，例如 1。"
          : body.error || response.status;
      setMessage(response.status === 403 ? "要先輸入管理鑰匙才能建立抽獎。" : "沒有建立：" + reason);
      return;
    }
    setMessage("已建立本月抽獎，會抽出 2 人。參加者付的 ECO 會轉進你的錢包。");
    await load();
  }

  async function buy(campaign: Campaign, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const steamTradeUrl = String(form.get("steam") || "").trim();
    if (!account.address) {
      setMessage("請先連接錢包。");
      return;
    }
    if (!/^https:\/\/steamcommunity\.com\/tradeoffer\/new\/\?partner=[1-9]\d{0,15}&token=[A-Za-z0-9_-]{6,32}$/.test(steamTradeUrl)) {
      setMessage("請貼上 Steam 的交易連結，網址要包含 partner 和 token。");
      return;
    }
    const signedIn = await signIn(account.address, signMessageAsync);
    if (!signedIn) {
      setMessage("錢包登入沒有成功。");
      return;
    }
    setMessage("請在錢包裡確認這筆 ECO 轉帳。");
    try {
      const hash = await writeContractAsync({
        address: campaign.token,
        abi: transferAbi,
        functionName: "transfer",
        args: [campaign.treasury, BigInt(campaign.ticketWei)],
        chainId: sepolia.id,
      });
      await waitForTransactionReceipt(config, { hash, chainId: sepolia.id });
      const response = await fetch(apiUrl + "/api/v1/giveaways/" + campaign.id + "/entries", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ steamTradeUrl, txHash: hash }),
      });
      const body = await response.json();
      if (!response.ok) {
        setMessage("ECO 已送出，但登記沒有成功：" + (body.error || response.status) + "。交易 " + hash);
        return;
      }
      setMessage("已買票。主辦者只在開獎後看得到你的 Steam 交易連結。");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "轉帳沒有送出。");
    }
  }

  async function draw(id: string) {
    if (!account.address) return;
    const signedIn = await signIn(account.address, signMessageAsync);
    if (!signedIn) return;
    const response = await fetch(apiUrl + "/api/v1/giveaways/" + id + "/draw", { method: "POST", credentials: "include" });
    const body = await response.json();
    setMessage(response.ok ? "已抽出得主。請用下面的 Steam 交易連結送出皮膚。" : "不能開獎：" + drawReason(body.error));
    await load();
    if (response.ok) await showTrades(id);
  }

  async function showTrades(id: string) {
    const response = await fetch(apiUrl + "/api/v1/giveaways/" + id + "/entries", { credentials: "include" });
    if (!response.ok) {
      setMessage("交易連結只有主辦者看得到。");
      return;
    }
    const body = await response.json();
    setTrades((current) => ({ ...current, [id]: body.entries || [] }));
  }

  return (
    <Shell title="用 ECO 買抽獎券">
      <div className="grid gap-4">
        <Notice>
          {campaigns.length === 0
            ? "本月抽獎還沒開放。設定完成之後才會開始賣票。"
            : "每月一場，固定抽出 2 人。一張票是一筆 ECO，直接轉給主辦者。請先貼上 Steam 交易連結。主辦者隨時按開獎就抽，不用等到月底。皮膚由主辦者自己用 Steam 送出。"}
        </Notice>
        {campaigns.map((campaign) => (
          <article key={campaign.id} className="rounded-3xl border border-white/10 bg-moss/60 p-5">
            <h3 className="text-xl font-semibold">{campaign.skinName}</h3>
            {campaign.skinNote ? <p className="mt-1 text-sm text-sap/75">{campaign.skinNote}</p> : null}
            <p className="mt-3 text-sm leading-6 text-sap/80">
              票價 {formatUnits(BigInt(campaign.ticketWei), 18)} ECO · {campaign.entryCount} 人參加 · 抽出 {campaign.winnerCount} 人 · 截止 {new Date(campaign.endsAt).toLocaleString()}
            </p>
            <p className="mt-1 break-all text-xs text-sap/50">收款 {campaign.treasury} · 代幣 {campaign.token}</p>
            {campaign.status === "drawn" ? (
              <p className="mt-3 text-sm">得主：{campaign.winners.join("、") || "沒有"}</p>
            ) : campaign.joined ? (
              <p className="mt-3 text-sm">你已買票。交易連結已記錄。</p>
            ) : (
              <form className="mt-4 grid max-w-xl gap-3" onSubmit={(event) => buy(campaign, event)}>
                <label className="grid gap-2 text-sm">
                  Steam 交易連結
                  <input name="steam" placeholder="https://steamcommunity.com/tradeoffer/new/?partner=…&token=…" spellCheck={false} />
                </label>
                <button className="w-fit bg-leaf px-4 py-2 text-sm text-white" type="submit">付 ECO 並買票</button>
              </form>
            )}
            {host ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {campaign.status === "open" ? <button className="border border-white/15 px-3 py-2 text-sm" onClick={() => draw(campaign.id)} type="button">現在開獎</button> : null}
                <button className="border border-white/15 px-3 py-2 text-sm" onClick={() => showTrades(campaign.id)} type="button">查看交易連結</button>
              </div>
            ) : null}
            {trades[campaign.id] ? (
              <ul className="mt-3 grid gap-2 text-sm">
                {trades[campaign.id].map((entry) => (
                  <li key={entry.wallet} className="break-all rounded-2xl bg-black/25 p-3">
                    {entry.wallet}<br />{entry.steamTradeUrl}
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
        {host ? (
          <form className="grid max-w-xl gap-3 rounded-3xl border border-white/10 p-5" onSubmit={createCampaign}>
            <h3 className="text-lg font-semibold">建立本月抽獎</h3>
            <p className="text-sm text-sap/70">抽出 2 人。你想開的時候按「現在開獎」，不用等到月底。開獎後用 Steam 交易連結自己送皮膚。</p>
            <label className="grid gap-2 text-sm">
              票價（ECO）
              <input name="ticketEco" inputMode="decimal" autoComplete="off" defaultValue="1" placeholder="1" required />
            </label>
            {isAddress(tokenAddress) ? (
              <input name="token" type="hidden" value={tokenAddress} />
            ) : (
              <input name="token" placeholder="ECO 合約地址" required spellCheck={false} />
            )}
            <button className="w-fit bg-sap px-4 py-2 text-sm font-medium text-ink" type="submit">建立</button>
          </form>
        ) : (
          <form className="grid max-w-xl gap-3 rounded-3xl border border-white/10 p-5" onSubmit={unlockHost}>
            <h3 className="text-lg font-semibold">主辦抽獎</h3>
            <p className="text-sm text-sap/70">只有管理鑰匙能建立抽獎、開獎，以及查看 Steam 交易連結。</p>
            <input name="key" type="password" placeholder="管理鑰匙" required />
            <button className="w-fit bg-sap px-4 py-2 text-sm font-medium text-ink" type="submit">進入</button>
          </form>
        )}
        <Notice>{message}</Notice>
      </div>
    </Shell>
  );
}

function drawReason(error: unknown) {
  const code = String(error || "");
  if (code === "not_ended") return "還沒到這個月結束，現在不能開獎。";
  if (code === "no_entries") return "還沒有人買票。";
  if (code === "already_drawn") return "這一場已經開過。";
  if (code === "forbidden") return "要先輸入管理鑰匙。";
  return code || "失敗";
}

async function signIn(address: string, signMessageAsync: (args: { message: string }) => Promise<string>) {
  const nonceResponse = await fetch(apiUrl + "/api/v1/auth/nonce", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ address }),
  });
  if (!nonceResponse.ok) return false;
  const nonce = (await nonceResponse.json()).nonce as string;
  const me = await fetch(apiUrl + "/api/v1/auth/me", { credentials: "include" });
  const current = me.ok ? await me.json() : { address: null };
  if (typeof current.address === "string" && current.address.toLowerCase() === address.toLowerCase()) return true;
  const message = [
    window.location.host + " wants you to sign in with your Ethereum account:",
    address,
    "",
    "Sign in to ECO",
    "",
    "URI: " + window.location.origin,
    "Version: 1",
    "Chain ID: 11155111",
    "Nonce: " + nonce,
    "Issued At: " + new Date().toISOString(),
  ].join("\n");
  const signature = await signMessageAsync({ message });
  const verified = await fetch(apiUrl + "/api/v1/auth/verify", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, signature }),
  });
  return verified.ok;
}
