# Green Eco Token（ECO）

ECO 是上限 1,000,000 枚的 ERC-20，部署在 Ethereum Sepolia（鏈 ID `11155111`）。使用者登入錢包、上傳短片，模型判斷畫面像不像所申報的環境行為。通過之後，公開主機會用證明人簽名鑄出固定數量的 ECO。

這些數量是獎勵，不是碳排、垃圾重量或任何科學測量。模型只比較畫面和文字描述，不能證明影片是真的，也不能證明這個人做了這件事。

公開網站：https://green-erc20-token.onrender.com

免費主機閒置後會睡著，第一個請求可能要等約一分鐘。

## 獎勵

| 行為 | Eco Points | ECO |
| --- | --- | --- |
| 撿垃圾 | 50 | 0.5 |
| 回收 | 30 | 0.3 |
| 公園清理 | 100 | 1 |
| 海灘清理 | 150 | 1.5 |
| 種樹 | 200 | 2 |
| 環境活動 | 300 | 3 |

1 點等於 0.01 ECO。Eco Points 只是內部記分。

## 合約

Sepolia 上的合約：

| 合約 | 地址 |
| --- | --- |
| EcoToken | `0x457ce8C8A9687d29bbb64A81590E817553A86Cab` |
| EcoStaking | `0xC7458bD357363e995Fcba142c705CD166b78e006` |
| EcoRewardManager | `0xc07eBeE01ddCeb6C72F94431692f7928075cd09D` |
| UnconfiguredRandomness | `0xeA2B3b5A1c2123E8decB5E56E98C016520c2B437` |

不要使用舊合約 `0x444696e8926BBfce3B04B288D7983F286EC8B814`。那一版用已廢止的克數規則。

鑄幣使用 EIP-712，網域名稱是 `Green Eco Token`，版本 `1`。同一筆提交和同一個 nonce 不能再用。總量到上限後不能再鑄。可以暫停鑄幣，轉帳仍然開放，但不能把幣直接轉進代幣合約。

質押只是把 ECO 鎖在應用合約裡，之後原數取回。它不是以太坊驗證者質押，也沒有利息。

## 現在怎麼運作

1. 用瀏覽器錢包或本機 ECO Wallet 簽入。
2. 選擇行為、寫說明、上傳 `mp4` 或 `webm`（最大 100MB）。
3. 公開影片檢查在 Hugging Face Space [achao12311/eco-video-check](https://huggingface.co/spaces/achao12311/eco-video-check)。比對使用量化的 CLIP ViT-B/32，在 CPU 上執行。畫面要夠像所申報的行為才會通過。
4. 通過後領取獎勵。公開主機已設定 `MINT_REWARDS=1` 和證明人私鑰，會在 Sepolia 送出 `mintWithAttestation`。私鑰不在 git 裡。
5. 登入寫在簽過名的 cookie。提交和獎勵帳本寫進 SQLite，並加密同步到私人資料集，免費主機睡著後還在。

抽獎程式在，但本月活動還沒開。票是真的 ECO 轉帳。取消才退票。CS2 皮膚用 Steam 交易在鏈下交付。公開抽獎用伺服器亂數，不是 Chainlink。`ChainlinkVrfAdapter` 只有本機測試，沒有部署。

## 本機

```bash
npm install
npx hardhat test
npm install --prefix backend
npm test --prefix backend
python -m unittest discover -s ai/tests -v
npm install --prefix website
npm run dev --prefix website
npm run wallet
```

Windows 上請用有 numpy 的 Python 3.12 跑模型測試。先打開桌面錢包並解鎖，再在網站按 ECO Wallet。錢包只聽 `127.0.0.1:3939`。

`.env` 不要提交。沒有明確指示時，不要部署到 Sepolia 或主網。部署腳本遇到鏈 ID `1` 會拒絕。

## 還沒做

- 沒有接上 PostgreSQL。正式環境用 SQLite 加遠端加密副本。
- 本月抽獎沒有開放。要開時把 `GIVEAWAY_ENABLED` 設成 `1`。
- Chainlink VRF 沒有訂閱，也沒有部署。

詳細說明見 [docs/](docs/)。
