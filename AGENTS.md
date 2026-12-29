## 本機預覽

用 `npm run dev -- --mode production-play` 預覽評選版。臨時測試也請沿用 `vite.config.ts`。
若測試需要 `createServer({ configFile: false })`，請明確指定對應的 `optimizeDeps.entries`（例如 `['src/play/main.tsx']`），並在不需要熱更新時設 `server.watch: null`。只設定 `server.fs.deny` 仍會讓 Vite 掃描 `private/` 裡的大型 HTML，可能耗盡主機記憶體。
