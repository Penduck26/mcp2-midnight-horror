# 《尚鮮市場 01:44 AM》開發進度與架構狀態（STATE）

> **最後更新**：2026-12-20（**畫面升級第一階段：PBR 貼圖＋離線 3-Bounce GI 烘焙＋2.5D 街市血肉資產已完成；Elevated Horror 4 階段邏輯與 HRTF 聲學維持不變**）

---

## 1. 單一事實來源檔案（Single Source of Truth）

| 檔案 | 狀態 | 內容摘要 |
| :--- | :---: | :--- |
| [docs/VISUAL_BIBLE.md](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/VISUAL_BIBLE.md) | ✅ 已定稿 | 完整歸檔 Batch 1 + Batch 2 共 19 張實景截圖、實測色碼（Hex）、實景招牌清單、6 大微區系統與「01:44 AM 深夜半關燈轉換規則」。 |
| [docs/CONTRACT.md](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/CONTRACT.md) | ✅ 已定稿 | Procedural PBR + Canvas Atlas、`dist/ < 5MB`、`Draw Calls < 120`、`DPR <= 1.5`、真・直向手機優先（`100vw × 100dvh`、動態 FOV `68° → 82°–86°`）＋電腦雙棲、嚴格 Elevated Horror（零廉價 Jump Scare、零破音尖叫）及 `tsc`/`test`/`build` 驗收門檻。 |
| [src/data/mcp-fresh-map.json](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/data/mcp-fresh-map.json) | ✅ 已驗證 | `36m × 24m` 迷宮、6 個無縫微區（`864 m²`）、29 個實景方塊、9 地標、9 互動節點、6 違常事件，全場 BFS 連通驗證通過。 |

---

## 2. 已驗證核心模組（Stage 1 + Portrait-First + Stage 2 Elevated Horror）

| 模組路徑 | 狀態 | 核心功能與實作重點 |
| :--- | :---: | :--- |
| [src/textures/TextureFactory.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/textures/TextureFactory.ts) | ✅ PASS | 100% Procedural Canvas PBR（潮濕格仔方磚 `roughness ~0.24`、中央扇形磚、四色坑紋鐵皮 Atlas、灰白立體花磚、紅黃馬賽克、中式紅窗花格、捲閘、24 商戶繁中招牌 Atlas 1 Draw Call、海報／價錢牌／三連藍屏／平面圖 Atlas 1 Draw Call）。 |
| [src/world/MCPFreshWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MCPFreshWorld.ts) | ✅ PASS | 6 大微區與 `InstancedMesh` 高密度道具、嚴格 **6 盞動態 PointLight 池化**，並支援 Phase 1 走廊吊燈依次無聲熄滅、Phase 2 豬肉燈轉死寂青綠 `#2DE1C2` 及 Phase 3 全場紅線緊急照明／最後一盞燈熄滅。 |
| [src/physics/BVHCollision.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/physics/BVHCollision.ts) | ✅ PASS | `three-mesh-bvh` 膠囊滑牆防穿牆碰撞＋[`hasLineOfSight`](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/physics/BVHCollision.ts#L133-L141) 高速視線遮擋射線檢測（驅動雨衣黑影凝視凍結機制）。 |
| [src/game/marketDirector.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/game/marketDirector.ts) | ✅ PASS | 純確定性 4 階段心理異變狀態機（Phase 0 死寂入口 → Phase 1 地圖背叛 `★` 移入冷氣機房＋`泰富海南雞 M102` 背對 >2 秒無聲落閘 → Phase 2 三連黑白俯視 CCTV＋`友誠興` 右耳斬骨刀＋豬肉燈轉青綠＋`日豐豆品` 雨衣黑影視線推進 → Phase 3 `管理處` 鑰匙卡＋紅線逃生＋慢 0.35s 濕地水靴腳步聲＋回頭 >2 秒最後一盞燈熄滅 → Phase 4 清晨寶琳微光通關）。 |
| [src/game/anomalies.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/game/anomalies.ts) | ✅ PASS | 實時 3D 異變視覺層：背叛版 3D 入口水牌、`M102` 動態落閘、低幀率（~4 FPS）黑白俯視 Canvas CCTV 貼圖（畫出街市格仔巷、玩家白點與身後緩慢跟隨紅點）、`日豐豆品` 模糊雨衣黑影與 BVH 視線判定、`InstancedMesh` 地面紅色箭咀逃生路線及清晨微光。 |
| [src/game/audioEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/game/audioEngine.ts) | ✅ PASS | 零外部 MP3 之純 Web Audio API 空間聲學：`PannerNode`（`panningModel = 'HRTF'`）3D 精準定位＋程式化街市短混響 `ConvolverNode`＋`DynamicsCompressorNode` Limiter 防破音；合成 55Hz 冷氣機房轟鳴、100Hz 光管微鳴、去水渠規律滴水、遠處捲閘低鳴、右耳斬骨刀落木砧板瞬態聲、潮濕地磚腳步聲與慢 0.35s 濕地水靴跟隨腳步聲。 |
| [src/controls/PlayerController.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/controls/PlayerController.ts) & [src/ui/HUDManager.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/ui/HUDManager.ts) | ✅ PASS | 直向手機優先（`100vw × 100dvh`、動態 FOV `68° → 82°–86°`、下半部拇指搖桿＋圓形 2×2 掣含 `180°` 轉頭／放大／電筒／互動）＋電腦雙棲（`WASD`／方向鍵／滑鼠／`Q`／`Z`／`M`／`ESC`），完整相容 Phase 1 背叛版 `M` 鍵平面圖、Phase 3 回頭判定與清晨寶琳微光通關結局。 |
| [tests/marketLoop.test.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/tests/marketLoop.test.ts) & [src/__tests__/mapAndCollision.test.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/__tests__/mapAndCollision.test.ts) | ✅ PASS | **2 份測試檔共 13/13 PASS**：完整驗證 Phase 0→1→2→3→Escape 無死鎖、所有互動點與雨衣黑影路徑點皆位於連通可行走網格、`three-mesh-bvh` 視線遮擋與滑牆碰撞、6 微區覆蓋及直向動態 FOV。 |

---

## 3. 效能、打包與自動化驗收數據

| 驗收指標 | 合約標準 | 實測結果 | 狀態 |
| :--- | :--- | :--- | :---: |
| **`npx tsc --noEmit`** | 0 Errors | `0 Errors`（涵蓋 `src/` 與 `tests/`） | ✅ PASS |
| **`npm test`** | 全數 PASS | **`2 test files, 13 passed (13)`**（Vitest 3.2.7） | ✅ PASS |
| **`npm run build`** | 0 Errors | `built in 4.28s`（74 modules） | ✅ PASS |
| **`dist/` 總體積** | `< 5 MB` | **`747,374 bytes`（~748 KB / 0.71 MB，gzip ~200 KB）** | ✅ PASS |
| **Draw Calls 結構估算** | `< 120` | **約 58 個合併 Mesh / InstancedMesh 批次**（嚴格鎖定 6 盞動態 PointLight） | ✅ PASS |
| **三視窗實機排版驗證** | 零重疊零溢出 | 直向 `390×844`、橫向 `844×390`、桌面 `1440×900` 全數通過 | ✅ PASS |

---

## 4. 畫面升級第一階段（Graphics Upgrade Phase 1）

| 項目 | 內容 |
| :--- | :--- |
| 合約與靶心圖 | [GRAPHICS_UPGRADE_CONTRACT.md](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/GRAPHICS_UPGRADE_CONTRACT.md)、`docs/target-renders/01..10.webp`（`gemini-nano-banana-3` 生成） |
| PBR 貼圖 | 15 套 1024px WebP（Albedo＋OpenGL Normal＋ORM）共 45 檔 ≈ 4.0 MB，Poly Haven CC0 掃描＋Nano Banana 3 去背肉類／燒味／魚類（`organic_stock_1k`）＋暗紅濕漬／逃生地貼 Decal（`butcher_decals_1k`）；由 `npm run build:pbr` 重建 |
| 離線 GI 烘焙 | `npm run bake:lightmaps`：3-Bounce Radiosity `market_gi_lm.webp`（2048², 75 KB）＋18-Ray Contact AO `market_ao.webp`（2048², 60 KB），`uv1` 通道，烘焙耗時 ~101 s |
| 即時著色器 | `WetFloorMaterial`（乾磚／鏡面水窪、8 個面光源反射）、`VolumetricConeMaterial`、`MidnightIBL`（PMREM）、手電筒 Cookie＋BVH 1-Bounce 補光；省電模式可關閉 |
| Phase 2 連動 | `cleaver_chop_heard` → 掛肉擺幅 1.0× → 3.8×（14 秒衰減至 1.65×）＋濕漬高光增強 |
| 已清除舊破綻 | 死魚報紙天花、`wireframe` 籠燈／車架、懸浮白碗、`精肉 SELECTED` 穿模、空黑盒檔口、卡通紅箭咀、管理處黑洞 |
| `npx tsc --noEmit` | 0 Errors |
| `npm test` | **3 份測試檔 19/19 PASS**（新增 [graphicsUpgradeContract.test.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/__tests__/graphicsUpgradeContract.test.ts)） |
| `dist/` 總體積 | **5,195,348 bytes（≈ 4.95 MiB，上限 12 MB）** |
| 實機模擬（Playwright，`390×844`，SwiftShader） | 7 個視角＋省電模式開關：0 console 錯誤、0 個 4xx/5xx。省電模式（直接渲染）實測 **24 Draw Calls／12,194 三角形**；高畫質模式 `renderer.info` 只反映最後後製 pass（讀數 1），非場景真實數字 |
| 動態光源 | 最多 6 盞池化 PointLight＋手電筒 SpotLight＋1 盞補光 PointLight ≤ 8 |
| 私隱 | 用戶 4 張街市參考相只存於臨時上傳區，未入倉庫；`.gitignore` 排除 `upload/`、`raw-refs/`、`tmp-refs/` |
| 未做／待實機回饋 | 暗紅血水濕漬濃度、水窪覆蓋率、肉類貼圖細節，待手機實機試玩後微調 |
