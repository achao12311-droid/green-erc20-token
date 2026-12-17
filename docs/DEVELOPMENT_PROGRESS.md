# 開發進度

日期：2026-12-10。這次補上持久化介面、影片雜湊核對、管理端讀取影片、重開後不重複簽名，以及 Chainlink VRF 介面。沒有部署到 Sepolia 或主網。

## 這次完成

- 提交儲存保持 `MemoryStore` 介面。設定 `DATABASE_URL` 時，API 改走 `PrismaSubmissionStore`。測試仍注入記憶體實作。
- 獎勵帳本可以寫入 SQLite 檔。同一筆提交完成鑄幣後，重開檔案不會再簽第二次。
- 上傳影片若帶 `x-sha256`，必須和伺服器算出的雜湊一致。管理員可以讀取已存的影片檔。
- 管理員核准且 `MINT_REWARDS=1` 時，後端用環境變數裡的證明人私鑰呼叫 `mintWithAttestation`。私鑰不寫進程式。
- `ChainlinkVrfAdapter` 實作 `IRandomnessSource`。現有部署與測試預設仍是會失敗的 `UnconfiguredRandomness`。
- GitHub Actions 會跑 Hardhat、後端測試、Python 測試和 solhint。

## 尚未完成

- 這台機器沒有 PostgreSQL，也還沒安裝 `@prisma/client`，所以沒有執行 Prisma 遷移。沒有 `DATABASE_URL` 時，提交仍在記憶體。
- 管理員核准後的鏈上鑄幣只在 `MINT_REWARDS=1`、而且 RPC 是 Sepolia 時會送出。沒有對本機 Hardhat 節點做這條測試，因為鑄幣函式拒絕 chain id 不是 11155111 的網路，也不該拿測試去打公開的 Sepolia。
- 公開 Render 的 `MINT_REWARDS` 仍是 0。
- CI 還沒有 eslint 和 Slither。這兩個工具原先都不在專案裡，直接加進去會讓現有檢查失敗。
- Chainlink 訂閱和 LINK 還沒有建立。適配器只在本機測試，沒有部署。
- 公開抽獎預設關閉。要開放時把 `GIVEAWAY_ENABLED` 設成 `1`。
- 登入狀態寫在簽過名的 cookie 裡。提交和獎勵帳本寫進 SQLite，並同步到私人資料集 `achao12311/eco-server-state`。公開站健康檢查的 `stateSync` 已是 `ok`。影片檢查改在 CPU 上跑，不再預留 ZeroGPU 額度。公開鑄幣仍要 Render 上有證明人私鑰，而且 `MINT_REWARDS` 要是 `1`。

## 先前已經修過

- 部署者會自動成為證明人。所有權移交後，舊擁有者仍能簽名鑄幣。
- 抽獎回呼只檢查目前設定的隨機來源。換來源之後，舊請求可能被新來源回答，或原本的來源被拒絕。
- 管理員可以核准還沒有影片、也沒有驗證結果的草稿。
- 同一筆提交若換算已確認，重複呼叫領取會各自產生一筆授權。
- 近似重複被決策函式直接退件，而且和 SHA-256 完全相同混在同一個原因裡。

## 已修改

- `contracts/core/EcoToken.sol`：擁有者與初始證明人分開。所有權被接受後，舊擁有者的鑄幣權會移除。
- `contracts/rewards/EcoRewardManager.sol`：每個請求記住發出它的來源，回呼必須來自該地址。
- `contracts/test/TestRandomnessSource.sol`：測試可以指定回呼目標。
- `backend/src/server.ts`：審核資格、影片紀錄、SHA-256 完全相同檢查、單一獎勵授權。
- `backend/src/rewards/ledger.ts`：用行程內的 SQLite 交易與主鍵避免重複授權。這不是 PostgreSQL。
- `ai/verification/decision.py`：近似重複改為人工審核。
- 對應的合約、後端與模型測試。

## 測試

- `npx hardhat test`：21 通過。包含所有權移交、證明人撤銷、舊簽名失效、隨機來源更換，以及本機 Hardhat 鑄幣與重複提交拒絕。
- `npm test --prefix backend`：11 通過。包含 SIWE 登入、提交、影片紀錄、驗證、管理員審核、政策拒絕、單一授權與完全相同的 SHA-256。
- `python -m unittest discover -s ai/tests -v`：7 通過。

這些測試沒有連上 Sepolia，也沒有連上 PostgreSQL。後端流程測試裡的換算率只存在該測試，沒有寫進 `records/reward-policy.json`。

## 目前的使用方式

提交頁會把影片存到伺服器，MobileNetV2 看影格裡的物件。相符就自動核准並準備 ECO，不相符或重複就拒絕，沒有人工審核。獎勵是撿垃圾 0.5、回收 0.3、公園清理 1、海灘清理 1.5、種樹 2、環境活動 3。用 ECO 買抽獎券。活動取消才退票。CS2 皮膚由主辦者在鏈下發給得主。

## 尚未完成

- 影片端點只保存客戶端送來的類型、大小與 SHA-256，沒有保存影片本身。審核仍要人看。
- 畫面雜湊、動作辨識與鑑識模型都是 `not_configured`。
- PostgreSQL 遷移還沒執行。獎勵去重目前只活在 API 行程的 SQLite 記憶體資料庫，重啟會消失。
- Chainlink VRF 與 CS2 皮膚發放都沒有實作。
- 舊 Sepolia 合約 `0x444696e8926BBfce3B04B288D7983F286EC8B814` 仍是舊介面。

## 仍需人工判斷

- 被明確授權、而且不是舊擁有者的證明人，在所有權移交後仍可鑄幣。這是預期行為，但證明人依然是受信任角色，不是多簽。
- 管理員看到的影片證據目前只是一組由客戶端申報的雜湊。伺服器還沒有核對實際檔案。
- 測試用隨機來源不是 VRF。公開部署仍使用會直接失敗的 `UnconfiguredRandomness`。
