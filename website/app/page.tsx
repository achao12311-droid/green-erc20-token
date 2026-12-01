"use client";

import Link from "next/link";
import { Shell } from "../components/Shell";

const steps = [
  ["01", "拍下行為", "上傳清理、回收或種樹的影片。"],
  ["02", "模型查看", "畫面裡有相符的物件就自動通過，沒有就拒絕。"],
  ["03", "準備 ECO", "通過後準備獎勵。進錢包仍要證明人簽名。"],
];

export default function HomePage() {
  return (
    <Shell title="用實際的環境行動取得 ECO">
      <div className="grid gap-5">
        <p className="max-w-2xl text-lg leading-8 text-sap/85">
          這個網站看你做了什麼，再準備 ECO。ECO 是 Sepolia 上的代幣，可以轉給任何人。鎖進質押合約不會變成以太坊驗證者，也沒有利息。
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          {steps.map(([index, title, copy]) => (
            <article key={index} className="rounded-3xl border border-white/10 bg-moss/70 p-5">
              <p className="text-xs tracking-[0.2em] text-sap/50">{index}</p>
              <h3 className="mt-3 text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-sap/75">{copy}</p>
            </article>
          ))}
        </div>
        <Link href="/submit" className="w-fit rounded-full bg-sap px-5 py-2.5 font-medium text-ink">
          開始提交
        </Link>
      </div>
    </Shell>
  );
}
