"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAccount, useConnect, useDisconnect } from "wagmi";
import { injected } from "@wagmi/core";
import { sepolia } from "wagmi/chains";

const links = [
  ["/", "首頁"],
  ["/dashboard", "儀表板"],
  ["/submit", "提交"],
  ["/history", "紀錄"],
  ["/wallet", "錢包"],
  ["/staking", "質押"],
  ["/rewards", "月度活動"],
  ["/profile", "個人"],
  ["/admin", "審核"],
];

export function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const account = useAccount();
  const { connect, connectors, error, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const connected = ready && account.isConnected;
  const wrongChain = connected && account.chainId !== sepolia.id;
  const eco = connectors.find((connector) => connector.id === "ecoWallet");
  const shortAddress = account.address ? account.address.slice(0, 6) + "…" + account.address.slice(-4) : "";

  return (
    <div className="mx-auto grid min-h-screen max-w-6xl grid-cols-1 gap-6 px-4 py-5 md:grid-cols-[240px_1fr] md:px-6 md:py-6">
      <aside className="flex flex-col rounded-3xl border border-white/10 bg-moss/80 p-4 shadow-[0_20px_60px_rgba(0,0,0,0.28)] md:sticky md:top-6 md:h-[calc(100vh-3rem)]">
        <div className="flex items-center gap-3 px-1">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-leaf text-lg font-semibold text-white">E</span>
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-sap/60">Green Eco</p>
            <p className="text-lg font-semibold">ECO</p>
          </div>
        </div>
        <nav className="mt-6 grid grid-cols-2 gap-1 md:grid-cols-1">
          {links.map(([href, label]) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={
                  active
                    ? "rounded-2xl bg-leaf px-3 py-2 text-sm text-white"
                    : "rounded-2xl px-3 py-2 text-sm text-sap/80 hover:bg-white/5"
                }
              >
                {label}
              </Link>
            );
          })}
        </nav>
        <p className="mt-auto hidden px-2 pt-6 text-xs leading-5 text-sap/50 md:block">Sepolia 測試網</p>
      </aside>
      <main className="min-w-0">
        <div className="mb-6 rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>
            {connected ? (
              <button className="flex w-fit items-center gap-2 border border-sap/30 bg-moss px-3 py-2 text-sm" onClick={() => disconnect()} type="button">
                <span className="h-2 w-2 rounded-full bg-emerald-300" />
                {shortAddress}
              </button>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button className="bg-leaf px-4 py-2 text-sm font-medium text-white" disabled={!eco || isPending} onClick={() => eco && connect({ connector: eco })} type="button">
                  ECO Wallet
                </button>
                <button className="border border-white/15 bg-black/20 px-4 py-2 text-sm" disabled={isPending} onClick={() => connect({ connector: injected() })} type="button">
                  Chrome 錢包
                </button>
              </div>
            )}
          </div>
          {connected ? null : (
            <p className="mt-3 max-w-xl text-sm leading-6 text-sap/60">桌面上的程式用 ECO Wallet。Chrome 錢包會打開瀏覽器擴充功能，例如 MetaMask。</p>
          )}
        </div>
        {error ? <p className="mb-4 rounded-2xl border border-amber-300/40 bg-amber-950/30 p-3 text-sm">{error.message}</p> : null}
        {wrongChain ? <p className="mb-4 rounded-2xl border border-amber-300/40 bg-amber-950/30 p-3 text-sm">請切換到 Sepolia（鏈 ID 11155111）。這個網站不會送出其他網路的交易。</p> : null}
        {children}
      </main>
    </div>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-white/10 bg-black/25 p-4 text-sm leading-6 text-sap/90">{children}</p>;
}
