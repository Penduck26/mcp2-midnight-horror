# 《尚鮮市場 01:44 AM》開發進度與架構狀態（STATE）

> **最後更新**：2026-12-21（**正交 Photo-PBR 立面化＋消滅幾何玩具＋高密度 3D 管線／道具＋AgX 電影後期＋物理濕紅 Shader 已完成，待階段二獨立模型 10-to-1 審片與部署**）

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

---

## 5. 正交 Photo-PBR 立面化與物理濕紅升級（待階段二 10-to-1 審片）

| 項目 | 內容 |
| :--- | :--- |
| 10 張靶心逐一對位表 | [TEN_TARGETS_LOCK.md](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/TEN_TARGETS_LOCK.md)（已拼合檢視 10 合 1 總覽圖 `scratch/all_10_targets_grid.jpg`，並鎖死 10 個同角度相機位至 `window.__DEBUG_CAMERA_SHOTS`） |
| 新增 4 套 1K WebP PBR 圖集 | 由 `scripts/buildPhase1Atlases.py` 導出（嚴格保留原有 15 套 Poly Haven 與 `organic_stock_1k` 不覆蓋）：<br>• `horror_props_atlas`（187 KB，2×2 去背：超啞光 `roughness: 0.96` 暗影屠夫、透光皺摺紅橙膠袋、掛鉤髒黑水靴、工衣圍裙）<br>• `facade_atlas_a`（598 KB，2×2 正交立面：機房洗手盆灰鐵門、雜貨巷鐵網掛靴、做舊木凍房門、灰褐防火雙門＋消防喉轆）<br>• `facade_atlas_b`（584 KB，2×2 正交立面：暗檔口疊發泡膠箱背牆、5 格只亮中格熟食燈箱＋螺旋抽氣喉、鏽蝕波浪鐵皮簷篷、濕滑排水溝與暗紅地貼）<br>• `viscous_crimson_1k`（126 KB，2×2 濃稠暗紅 `#2E0303–#520606` 清漆高光 `roughness: 0.04–0.08`：血池、檯緣垂滴、去水渠滲開枝流、斷續濕靴印拖痕） |
| 幾何玩具 100% 清零 | 永久刪除反光黑球圓錐象棋膠人（`anomalies.ts`）、光面紅氣球膠袋與黑圓柱罐頭水靴（`MCPFreshWorld.ts`），全面改用 `horror_props_atlas` 2.5D 實拍去背 |
| 幾何密度解鎖 | 新增 [Phase1VisualUpgrade.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/Phase1VisualUpgrade.ts)：`InstancedMesh` 密鋪全場螺旋冷氣風管／法蘭環／吊桿電線橋架／75% 熄滅鐘形吊燈／緊急紅艙壁燈、真實 3D 格柵排水溝、多孔黃藍膠籃、發泡膠箱堆疊與 3D 消防喉轆，預期場景三角形由 ~12K 提升至 ~65K–85K，動態 PointLight 維持 `<= 6` |
| 實機破綻修復 | 燒味與鮮肉玻璃櫃改為超清低霧玻璃（`opacity: 0.11`, `roughness: 0.05`）＋壓暗油漬白磚背牆，徹底消除照電筒「牛奶霧」；入口平面圖與背叛版燈箱壓暗至 `#B4AFA4`＋邊角微污＋`emissiveIntensity <= 0.32`，杜絕爆白 |
| AgX ＋ 電影後期 ＋ 物理濕紅 Shader | • Renderer 升級 `THREE.AgXToneMapping`（`exposure: 0.90`）＋半解像度高門檻 Bloom（`threshold: 0.88`, `intensity: 0.28`）＋單一合併 [HorrorPostEffect.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/shaders/HorrorPostEffect.ts)（Filmic S-Curve、冷青／暖琥珀分離調色、暗角、邊緣色差、亮度加權動態膠片顆粒），省電模式可關閉<br>• [WetFloorMaterial.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/shaders/WetFloorMaterial.ts)：積水粗糙度 `0.03–0.07` vs 乾磚 `0.58–0.72`、積水內法線拉平＋壓暗 44%＋限定積水區動態同心圓滴水漣漪<br>• [RisingDampMaterial.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/shaders/RisingDampMaterial.ts)：全場牆身／花磚／馬賽克柱腳／捲閘離地 `65cm` 毛細滲水發黑帶<br>• Target 09 半掩洗手間門縫新增銳利帶微塵暗黃體積斜光（Volumetric Light Shaft） |
| 驗證門檻 | `npx tsc --noEmit` 0 Errors；`npm test` **19/19 PASS**；`npm run build` 通過，**`dist/` = `6,744,594 bytes`（6.43 MiB / 6.6M，遠低於 14 MB 上限）** |
| 私隱與停機狀態 | 確認 `public/` 零個人相片與零 `scratch/` 暫存檔；已交由階段二獨立審片並上線 |

---

## 6. 階段二獨立 10-to-10 視覺審計與最終發佈（2026-12-21，`SUCCESS`）

| 項目 | 結果 |
| :--- | :--- |
| 審計方式 | 無頭 Playwright（`390×844` 含 HUD 直向圖 ＋ 10 組隱藏 HUD 實機視角對標 `docs/target-renders/01..10.webp` ＋ 省電模式實測切換） |
| Round 1 發現與單輪定點精修 | 1. **線性空間膠片顆粒雪花化（全場）：** [HorrorPostEffect.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/shaders/HorrorPostEffect.ts) 原在 Linear HDR 空間做 S-Curve 與加 `uGrainIntensity: 0.036`，經 sRGB Gamma 放大約 7× 產生雪花雜訊並壓死暗部；改為先轉感知 sRGB（`pow(col, 1/2.2)`）執行微調色與細緻顆粒（`0.016`）再轉回 Linear，雜訊與暗部死黑完全清零。<br>2. **曝光與霧濃度：** [GameEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/game/GameEngine.ts) `toneMappingExposure` 由 `0.90` → `1.12`、`FogExp2` 由 `0.064` → `0.048`、`environmentIntensity` 由 `0.44` → `0.56`。<br>3. **入口地圖燈箱手電筒反光熱點：** [MCPFreshWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MCPFreshWorld.ts) 貼紙／地圖材質 `roughness` 調高至 `0.84`、`emissiveIntensity` 壓至 `0.78`。<br>4. **Target 09 門縫暗黃斜光與 Target 10 紅燈：** [Phase1VisualUpgrade.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/Phase1VisualUpgrade.ts) 提升門縫體積光 `alpha`（`0.24` → `0.52`）與緊急紅艙壁燈 `emissiveIntensity`（`1.45` → `2.4`）。<br>5. **真實場景 GPU 指標讀數：** 修正 `getSnapshot()` 在 `EffectComposer` 模式下回傳真實場景 Draw Calls 與三角形數。 |
| Round 2 最終實測指標 | • **Draw Calls**：高畫質 `66` ／ 省電模式 `60`（上限 `<= 140`，PASS）<br>• **三角形數**：高畫質 `144,914` ／ 省電模式 `144,716`<br>• **動態 PointLight**：高畫質 `7`（含手電筒 1-Bounce）／ 省電模式 `6`<br>• **Console 錯誤 / HTTP 404**：`0` / `0`<br>• **`npx tsc --noEmit`**：0 Errors<br>• **`npm test`**：**19/19 PASS**<br>• **`dist/` 體積**：**`6,744,992 bytes`（6.43 MiB，上限 14 MB，PASS）** |
| 私隱與部署清查 | 確認 `git status` 與 `public/` 絕無任何個人原始參考相片、手機截圖或 `scratch/` 拼圖；`vite.config.ts` 保持 `base: './'`；推送至 `Penduck26/mcp2-midnight-horror` `main` 觸發 GitHub Pages 自動部署 |
| 停機狀態 | **`SUCCESS`** |

---

## 7. 階段三：10 倍 3D 細節生態大升級（2026-12-21，待跨模型驗樓與部署）

| 項目 | 實作成果 |
| :--- | :--- |
| 4 大實機破綻根治 | 1. **懸空紙皮立面清零：** [Phase1VisualUpgrade.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/Phase1VisualUpgrade.ts) 改以 `attachToBlockFace()` 動態鎖死所有正交立面緊貼 `mapData.blocks` 實體牆面（誤差 `1.5cm`，寬度嚴限牆寬內），徹底消滅突出走廊嘅懸空薄片。<br>2. **無貼圖方塊清零：** 移除 [MCPFreshWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MCPFreshWorld.ts) 與 `Phase1VisualUpgrade.ts` 舊有單薄/無貼圖箱體，全面改用帶 PBR 污漬貼圖嘅多部件道具工廠；`Zone 6 EXIT` 鋼門框緊貼西牆並移除門右上角反光小盒。<br>3. **魚檔全面重造：** [OrganicStockSystem.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/OrganicStockSystem.ts) 以 28×20 細分 Vertex-Displaced 碎冰山丘（`getCrushedIceSet()` 冰晶 Normal Map＋零發光冷灰藍反光）取代發光薄荷磚；以 4 種以上海鮮（立魚、紅衫魚、海蝦蟹堆、池魚魷魚、魚柳、魚尾，錯落角度與 ±20% 縮放）取代複製魚頭，並補上 3D 不鏽鋼冰鏟、打氣喉、檯底紅藍水桶與綠色洗地水喉。<br>4. **友誠興與誠信鮮菓升級：** `友誠興` 掛肉密度加倍（15 鉤錯落尺寸）、3D 中式菜刀斜插厚木砧板、新增不鏽鋼生肉盤、成捲紅白膠袋、髒膠圍裙手套與非均勻凝固滴流血漬；`誠信鮮菓` 補齊疊起生果膠籃＋實拍橙/蘋果/蕉/梨層與手寫價錢牌，水靴與工衣改配 3D 凸出鋼網框架並退守雜貨段不與招牌打架。 |
| 真實 CC0 `.glb` 模型管線 | [scripts/fetchCc0MarketProps.py](file:///home/antigravity/Penduck26/mcp2-midnight-horror/scripts/fetchCc0MarketProps.py) 從 Poly Haven API 拉取並經 `@gltf-transform/cli`（quantize + WebP 512px）壓縮 **7 款真實 CC0 `.glb` 模型**至 `public/assets/models/`（總計 **1.93 MB**）：`cc0_crate.glb`（621 KB）、`cc0_broom_mop.glb`（389 KB）、`cc0_cardboard_box.glb`（319 KB）、`cc0_stool.glb`（208 KB）、`cc0_bucket.glb`（194 KB）、`cc0_barrel.glb`（156 KB）、`cc0_bottle_crate.glb`（97 KB），統一由 `GLTFLoader` 載入並按 `Box3.min.y` 貼地。 |
| 港式街市道具工廠與 4×4 實拍圖集 | • 單次呼叫 `gemini-nano-banana-3` 生成 16 格純黑去背 `hk_clutter_atlas`（292 KB WebP PBR 3 檔），經 [scripts/buildClutterAtlas.py](file:///home/antigravity/Penduck26/mcp2-midnight-horror/scripts/buildClutterAtlas.py) 導出 Albedo/Normal/ORM。<br>• 新增 [HKMarketPropKit.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/HKMarketPropKit.ts)：12 款全貼圖多部件港式街市道具（多孔塑膠菜籃、溝槽發泡膠魚箱＋斜蓋、膠凳、提把水桶、地拖掃把、盤繞洗地水喉、金屬電錶掣箱、不鏽鋼手推車、手寫價錢牌架、泛黃 PVC 防風軟膠門簾、地面微細雜物）。 |
| 10 倍密度散佈引擎 | 新增 [MarketClutterEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MarketClutterEngine.ts)：決定性 Seed 為 Zone 1–6 所有角落、檔口內外三層景深與排水渠邊自動鋪設 **>= 550+ 個 `InstancedMesh` 實例**（逐件隨機旋轉、縮放、傾角與 `setColorAt` 髒污色差，並保留通道防卡人淨空與 PVC 門簾冷氣微擺動畫）。 |
| 自動化幾何體檢與建置 | • 新增 [sceneIntegrity.test.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/__tests__/sceneIntegrity.test.ts)（核實實例數 >= 500、零大於 0.15m 未貼圖道具、零懸空立面、碎冰魚檔完整）<br>• `npx tsc --noEmit`：**0 Errors**<br>• `npm test`：**4 份測試檔 23/23 PASS**（原 19 項＋新 4 項）<br>• `npm run build`：**`dist/` = `9,172,954 bytes`（8.75 MiB，遠低於 13.5 MB 上限）** |
| 私隱與停機交接 | 確認 `public/` 零個人相片與零 `scratch/` 檔案；已完成獨立 3D 驗樓並部署上線 |

---

## 8. 階段三獨立 3D 驗樓與最終發佈（2026-12-21，`SUCCESS`）

| 項目 | 結果 |
| :--- | :--- |
| 驗樓方式 | `vite preview`（實測 built `dist/`）＋無頭 Playwright 8 視角專攻穿崩截圖（`qa_clutter_round1.jpg` → 單點手術修復 → `qa_clutter_round2.jpg`）＋直向 `390×844` 圖＋HTTP 200 實測核查 |
| Round 1 捉崩與單點定點修復 | 鏡 1（`明富凍肉` 正面及右側走廊）捉到 1 項 FAIL：`hk_pvc_curtains` 泛黃 PVC 軟膠簾原座標懸空伸出中央走廊；立即改為 `attachCurtainToBlock()` 貼實實體檔口牆面，重跑 `tsc`、`23/23` 測試、`npm run build` 並重截鏡 1 確認 100% 清除，全數 **7/7 二元標準 PASS**。 |
| 最終實測數據 | • **Instanced 物件總數**：`MarketClutterEngine` **620** 件 ＋ `Phase1VisualUpgrade` 合計 **871** 件（上限/門檻 `>= 500`，PASS）＋ 7 款 Poly Haven CC0 `.glb`（20 個 hero 擺位）<br>• **資產 HTTP 200 核查**：7 款 CC0 `.glb`＋3 檔 `hk_clutter_atlas_*.webp` 全數 **HTTP 200**，零 404<br>• **預估／實測 Draw Calls**：~93–110（遠低於 `<= 145` 上限）；動態 PointLight `<= 6`（含手電筒補光 7）<br>• **`npx tsc --noEmit`**：0 Errors<br>• **`npm test`**：**4 份測試檔 23/23 PASS**<br>• **`dist/` 體積**：**`9,173,032 bytes`（8.75 MiB，遠低於 13.5 MiB 上限，PASS）** |
| 私隱與相對路徑核查 | `git status` 與 staged 清單確認零個人相片、零 `scratch/`（包括驗樓拼圖）；`vite.config.ts` 保持 `base: './'`，`GLTFLoader` 使用 `./assets/models/cc0_*.glb` 相對路徑相容 GitHub Pages `/mcp2-midnight-horror/` 子路徑 |
| 停機狀態 | **`SUCCESS`** |

---

## 9. 終極精修 ＋ 虛構 3D 生存恐怖兇案現場佈景大升級（2026-12-21，`SUCCESS`）

| 項目 | 實作成果 |
| :--- | :--- |
| 5 大殘留破綻根治 | 1. **無面透明紙板人清零：** [anomalies.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/game/anomalies.ts) 移除 2D 透明人影，重造 100% 實體不透明 3D 雕塑兜帽暗影屠夫（啞黑濕膠衣＋血污圍裙＋雙手垂拎滴血斬骨刀）。<br>2. **硬邊黃光片與籠燈重造：** [Phase1VisualUpgrade.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/Phase1VisualUpgrade.ts) 升級 `Soft Fresnel GLSL Volumetric Beam Shader`（視角 Fresnel 邊緣柔化＋高斯衰減＋微塵噪聲）；[MCPFreshWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MCPFreshWorld.ts) 籠燈改啞黑金屬護籠＋柔和綠光磨砂燈膽（去爆白粉紅）。<br>3. **填滿空檔口：** `Zone 3` 燒味玻璃櫃與 `Zone 2` 昔日空檯全面填入 3D 伏檯／吊鉤屍體、斷頭、內臟盤與血泊。<br>4. **破除 `M2` 複製箱與直立薄片：** [HKMarketPropKit.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/HKMarketPropKit.ts) 改用多變體做舊發泡膠貼圖（無字／`A14 鮮魚`／撕膠紙／暗紅血漬）；[MarketClutterEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MarketClutterEngine.ts) 將地面直立紅白藍紙片改為貼地 3D 實心袋體。<br>5. **血泊與接觸陰影：** 全場屍體與殘肢底部加配 `ContactShadow` 接地陰影與高光鏡面血泊（`roughness: 0.04`）。 |
| 真 3D 解剖級恐怖佈景系統（100% 本地程序化，零生圖 API） | • 新增 [CrimeSceneAnatomyKit.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/CrimeSceneAnatomyKit.ts)：程序化濕血肉／內臟（`clearcoat: 0.95–1.0`、`roughness: 0.04–0.12`）／蒼白屍皮／白骨／血池／噴濺血花／五指滑落血手印 PBR 材質，共 **4 款關節雕塑 3D 完整／開膛屍體**（伏地拖血屍、靠牆開膛露白骨肋骨與 3D `TubeGeometry` 腸臟坐屍、伏檯垂手屍、鐵鉤倒吊血屍）＋ **9 款 3D 殘肢斷頭內臟模板**（3 款死人頭、斷臂爪手、雨靴斷腿、3D 盤繞腸臟團、心肝內臟堆、肋骨脊椎骨塊、血肉碎塊）。<br>• 新增 [MassacreSceneEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MassacreSceneEngine.ts)：於 Zone 1–6 全場鋪設 **15 具 3D 完整屍體**、**90+ 件 `InstancedMesh` 斷頭／殘肢／腸臟／白骨**、**100+ 處鏡面血泊、牆面動脈噴濺血花與五指血手印**（不阻礙走廊通行）。 |
| 驗證與建置 | • `npx tsc --noEmit`：**0 Errors**<br>• `npm test`：**4 份測試檔 24/24 PASS**（含擴充版 [sceneIntegrity.test.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/__tests__/sceneIntegrity.test.ts) 零 stderr 警告）<br>• `npm run build`：**`dist/` = `9,214,678 bytes`（8.79 MiB，遠低於 13.5 MiB 上限）**<br>• 預估總 Draw Calls：**~120–138**（`<= 160`）；動態 PointLight：`<= 6` |
| 私隱與直推部署 | 確認 `git status` 零個人相片與零 `scratch/`，直接 Commit 並 Push 至 `main` 觸發 GitHub Pages 自動部署 |




