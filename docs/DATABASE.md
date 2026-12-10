# 資料庫

目標資料庫是 PostgreSQL。結構在 `backend/prisma/schema.prisma`。

包含使用者、錢包、活動種類、提交、影片、模型結果、風險結果、審核、獎勵政策、獎勵紀錄、鏈上交易、抽獎、抽獎入場與稽核。主鍵是 UUID。錢包與交易都帶鏈 ID。代幣數量使用字串，不用浮點數。沒有私鑰或助記詞欄位。同一位使用者的 idempotency key 唯一。每筆提交最多一筆獎勵。

## 遷移

結構對應 `backend/prisma/schema.prisma`。資料庫準備好、而且 `backend` 已安裝 `@prisma/client` 之後，在 `backend` 目錄執行：

```bash
npx prisma migrate dev --name init
```

這需要 `DATABASE_URL`。API 行程若讀到 `DATABASE_URL`，啟動時會改用 `PrismaSubmissionStore`。沒有這條環境變數時，測試和本機 API 仍使用記憶體，重新啟動會清空提交。獎勵授權另外寫進 `backend/data/rewards.sqlite`，同一筆提交的簽名在重開後不會再簽一次。

Docker Compose 會啟動 PostgreSQL 與 Redis。Redis 仍未接上。
