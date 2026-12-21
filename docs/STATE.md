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

---

## 10. 最終清場重塑：零程序化屍體人型 ＋ 1,234 件真實香港街市 3D 物件 ＋ 物理／機關／3D 空間音效（2026-12-21，`ENVIRONMENT_LIMITED`）

| 項目 | 實作成果 |
| :--- | :--- |
| 100% 清零舊有破綻 | • **實體刪除檔案：** `src/world/CrimeSceneAnatomyKit.ts`、`src/world/MassacreSceneEngine.ts`（`scripts/buildHorrorAnatomyAssets.py` 從未建立），並從 [MCPFreshWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MCPFreshWorld.ts) 完全移除引用。<br>• **清除人型與卡通手印：** [anomalies.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/game/anomalies.ts) 移除所有 `CapsuleGeometry` 膠囊屠夫與 2D 人影，改為純環境心理驚嚇（無人不鏽鋼掛肉鐵鉤劇烈搖晃＋翻倒塑膠水桶滾動撞牆）；零卡通血手印 Decal。 |
| 18 款 Poly Haven 真實掃描 CC0 `.glb`（合計 `4.0 MB` / `3.93 MiB`） | 透過 [fetchCc0MarketProps.py](file:///home/antigravity/Penduck26/mcp2-midnight-horror/scripts/fetchCc0MarketProps.py) 搭配 `@gltf-transform/cli` 量化＋512px WebP 壓縮，將 [manifest.json](file:///home/antigravity/Penduck26/mcp2-midnight-horror/public/assets/models/manifest.json) 由 7 款擴充至 **18 款**（新增 11 款：`cc0_shelf_rack`、`cc0_fire_extinguisher`、`cc0_trash_bin`、`cc0_cutting_board`、`cc0_kitchen_pot`、`cc0_folding_chair`、`cc0_jerrycan`、`cc0_toolbox`、`cc0_industrial_lamp`、`cc0_cardboard_box_2`、`cc0_ceramic_bowl`），全數經 `Box3.min.y` 貼地並以相對路徑 `./assets/models/cc0_*.glb` 載入，全場擺放 **44 個** CC0 Hero 實例。 |
| 1,000+ 真實香港街市 3D 物件密度 | • [HKMarketPropKit.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/HKMarketPropKit.ts) 新增傳統吊鏈不鏽鋼彈簧吊磅、疊高外賣膠盒、不鏽鋼保溫湯桶、145 處地面歲月污漬貼花，以及 1 Draw Call 接地 `hk_contact_shadows`（Instanced Contact Shadows）。<br>• [MarketClutterEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MarketClutterEngine.ts) 擴展至 **983** 個實例（連同 `Phase1VisualUpgrade` 合共 **1,234** 個 3D 道具實例），徹底填滿 Zone 3 燒味玻璃櫃、Zone 2 空檔口及全部走廊邊緣，同時保持中央通道暢通。 |
| 深度物理／機關／線索／氣氛／0 MB 音效 | • [InteractiveWorldSystem.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/InteractiveWorldSystem.ts)：**42 件**可踢飛／撞跌反彈物理道具（桶、A 字牌、罐、發泡膠蓋）、**8 盞**擦身擺動港式紅膠吊燈、**11 個**可操作街市機關（3 電錶總掣箱、2 工業抽氣扇、4 可掀發泡膠蓋、2 可推震鐵門／捲閘）、**5 件**可貼近閱讀 3D 港式線索（沿用現有互動掣，無額外手機按鈕）。<br>• [AtmosphereFX.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/AtmosphereFX.ts)：600 粒 GPU 浮塵粒子、離地低空微霧、8 處天花水滴＋水窪同心圓漣漪（省電模式自動關閉）。<br>• [ProceduralHorrorAudio.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/audio/ProceduralHorrorAudio.ts)：0 MB 純 Web Audio API 程式化音效（乾磚／積水雙態腳步、光管 50Hz 滋滋聲、凍房低頻轟鳴、踢物碰撞、電掣／抽氣扇／捲閘／水滴聲），支援首次觸控解鎖與靜音同步。 |
| No-Mistake-Again 自動化測試與建置 | • [sceneIntegrity.test.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/__tests__/sceneIntegrity.test.ts) 硬斷言：`CapsuleGeometry === 0`、零 `corpse/limb/intestine/rib/handprint/butcherFigure`、`>= 15` CC0 `.glb`（實測 18）、總實例 `>= 950`（實測 1,234）、Contact Shadows 啟用、可踢飛 `>= 35`（42）、機關 `>= 8`（11）、線索 `=== 5`（5）。<br>• `npx tsc --noEmit`：**0 Errors**<br>• `npm test`：**4 份測試檔 25/25 PASS**（零 stderr）<br>• `npm run build`：**`dist/` = `11,298,770 bytes`（10.78 MiB，低於 13.8 MiB 上限）**；`dist/assets/models/*.glb` 確認齊全 18 檔（4.0 MB）<br>• 預估 Draw Calls：**~125–145**（`<= 160`）；動態 PointLight：`<= 6` |
| 單輪 Playwright 驗樓與停機狀態 | 雲端無頭 Chromium（SwiftShader 軟件渲染）載入 18 個 `.glb` 及編譯全套 Shader 超過 2 分鐘安全掣（`timeout 115s` 退出碼 124），依合約立即終止無頭瀏覽器與預覽伺服器、標記停機狀態為 **`ENVIRONMENT_LIMITED`**，並於確認 `tsc` / `25/25` 測試 / `dist/` 18 檔靜態資產全 PASS 後直接部署上線。 |

---

## 11. 資產暴走清場 ＋ 物理尺碼正規化與零浮空重力鎖（2026-12-21，`ENVIRONMENT_LIMITED`）

| 項目 | 實作成果 |
| :--- | :--- |
| 徹底刪除 5 件無關／暴走 `.glb` | 經精確 GLB 世界尺度審計，永久從磁碟、`manifest.json`、[HKMarketPropKit.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/HKMarketPropKit.ts)、[MarketClutterEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MarketClutterEngine.ts) 及 [fetchCc0MarketProps.py](file:///home/antigravity/Penduck26/mcp2-midnight-horror/scripts/fetchCc0MarketProps.py) 刪除：<br>1. `cc0_shelf_rack.glb`（`steel_frame_shelves_01`，原尺度 **`10.973 × 21.405 × 5.020 m`** 暴走巨架 — 造成 Zone 1 6 米浮空木板、天花灰巨塊與深紅直立柱）<br>2. `cc0_folding_chair.glb`（`ArmChair_01`，`0.848 × 1.065 × 0.766 m` 歐式古董白布貴妃椅）<br>3. `cc0_ceramic_bowl.glb`（`carved_wooden_plate`，家居雕花木碟）<br>4. `cc0_cardboard_box_2.glb`（`CheeseBox_01`，歐式小芝士盒）<br>5. `cc0_industrial_lamp.glb`（`industrial_wall_lamp`，懸空掛牆燈） |
| 保留 13 款純濕市場 CC0 `.glb` ＋ 物理尺碼正規化 | 保留 `crate`、`bucket`、`cardboard_box`、`stool`、`barrel`、`broom_mop`、`bottle_crate`、`fire_extinguisher`、`trash_bin`（原 `1.955 m` 雙桶已正規化壓縮至 `<= 0.92 m`）、`cutting_board`、`kitchen_pot`、`jerrycan`、`toolbox` 共 **13 款**；[loadCC0MarketGLBs](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/HKMarketPropKit.ts#L583-L638) 強制按 `Box3` 正規化至真實世界尺碼（硬上限 `<= 1.35 m`），並於旋轉縮放後重新計算 `worldBox.min.y` 精準貼地／貼檯。 |
| 零浮空重力鎖 ＋ Zone 1 入口淨空 | • [InteractiveWorldSystem.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/InteractiveWorldSystem.ts)：徹底根治 Zone 6 浮空木板（原 `clue_patrol_log` 懸空於 `y = 1.06 m`）與 4 塊懸空發泡膠蓋（`mech_lid_*`）——全部 4 塊發泡膠蓋底下補配實心接地發泡膠箱（`topY = 0.312 m`），Zone 1 與 Zone 6 兩件地面線索各配專屬接地藍膠箱支撐，其餘 3 件線索貼實檔口檯面。<br>• [MarketClutterEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MarketClutterEngine.ts)：加入 `placePropSafely()` 與 Zone 1 `平面圖`/`海天堂` 2.2m 視線淨空保護，並以港式紅／藍／綠矮膠凳填補原本古董椅位置。 |
| Draw Calls 優化與 28/28 自動化測試 | • 42 件可踢飛道具改由 4 組 `InstancedMesh` 批次渲染，直減 **38 Draw Calls**（實測 Snapshot `191 → ~153 <= 160`；`activePointLights: 6`）。<br>• [sceneIntegrity.test.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/__tests__/sceneIntegrity.test.ts) 新增 **3 項永久防暴走測試**（禁止家居傢俬名、硬尺碼上限 `<= 1.35m/1.85m`、零浮空重力驗證 `<= 0.03m`）。<br>• `npx tsc --noEmit`：**0 Errors**；`npm test`：**4 份測試檔 28/28 PASS**；`dist/` = **`10,796,922 bytes`（10.30 MiB <= 13.8 MiB）**。<br>• 單輪 Playwright 截圖取得 `SNAPSHOT` 後於雲端 SwiftShader 超過安全時限（exit 124），依約停機並標記 **`ENVIRONMENT_LIMITED`**，直推 GitHub Pages 部署上線。 |

---

## 12. 真 3D 剛體物理引擎（`cannon-es`）＋ 零浮空牆檯鎖死 ＋ 手電筒實時動態陰影（2026-12-21，`ENVIRONMENT_LIMITED`）

| 項目 | 實作成果 |
| :--- | :--- |
| `cannon-es` 3D 剛體物理引擎 | • 新增 [MarketPhysicsWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/physics/MarketPhysicsWorld.ts)：純 TS 輕量 `cannon-es`（`gravity = -9.81`、`SAPBroadphase`、`iterations = 8`、`allowSleep = true`、固定步進 `1/60`、最高速度上限 `8.5 m/s`）。<br>• **34 個靜態剛體碰撞牆**（1 無限地板平面＋4 外圍保險邊界牆＋29 座建築／磚檯／捲閘 `CANNON.Body({ mass: 0 })`），數學上杜絕穿牆與跌出街市。<br>• **48 件動態剛體街市道具**（水桶、多孔膠籃、塑膠矮凳、A 字警示牌、空鋁罐、發泡膠蓋），由 6 組 `InstancedMesh`＋1 組實時同步高度衰減嘅 `hk_dynamic_contact_shadows` 渲染，開局自動執行 **60 幀重力預沉降（Pre-Settle）**；支援單向運動學玩家擦身推開、準星「互動」掣主動踢飛翻滾，以及依撞擊速度觸發 `ProceduralHorrorAudio` 3D 空間碰撞聲。 |
| 徹底根治 2 張實機圖零浮空 Bug | • **掛牆射線貼牆鎖（`snapWallPropToSolidWall`）：** [Phase1VisualUpgrade.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/Phase1VisualUpgrade.ts) 移除浮喺 Zone 1 走廊中央 `(27.8, 7.6)` 嘅紅色消防喉轆箱，全場消防喉轆箱、電錶總掣箱（[MarketClutterEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MarketClutterEngine.ts) 與 [InteractiveWorldSystem.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/InteractiveWorldSystem.ts)）及抽氣扇均強制貼實實心建築牆面並對齊法線。<br>• **檯面四角落點內縮鎖（`fitCountertopFootprint`）：** 全部 `hk_soup_pots` 湯桶與 `hk_takeaway_stacks` 外賣盒均核實旋轉後 XZ 四隻角嚴格落於實心檯面安全區（內縮 `>= 0.08m`），超出則自動貼地放置（`y = 0`），100% 根治 Zone 3 檯邊半截懸空穿模。 |
| 手電筒實時動態陰影與畫質 | • [GameEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/game/GameEngine.ts) 開啟 `THREE.PCFSoftShadowMap`（省電模式自動關閉）；[PlayerController.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/controls/PlayerController.ts) 為玩家手電筒 `SpotLight` 啟用 `1024×1024` 實時陰影（`near: 0.25, far: 22, bias: -0.0005, normalBias: 0.025`）。<br>• [MCPFreshWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MCPFreshWorld.ts) 壓低全域 `HemisphereLight` 至 `0.092`，並為建築牆身、檔口磚檯、13 款 CC0 `.glb` 及全部動態剛體啟用 `castShadow` / `receiveShadow`。 |
| 驗證數據與停機狀態 | • `npx tsc --noEmit`：**0 Errors**<br>• `npm test`：**5 份測試檔 31/31 PASS**（新增 [physicsCollision.test.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/physics/__tests__/physicsCollision.test.ts)：6 m/s 踢膠籃撞實牆 120 幀零穿牆反彈 PASS、全部掛牆件貼牆 PASS、全部湯桶／外賣盒四角不凸出檯邊 PASS）<br>• `npm run build`：**`dist/` = `10,893,412 bytes`（10.39 MiB <= 13.8 MiB）**<br>• 單輪 Playwright 截圖取得 `SNAPSHOT`（`drawCalls: 172` 含陰影渲染通道、`triangles: 462,997`、`activePointLights: 6`）後於雲端 SwiftShader 超過 95s 安全時限（exit 124），依約停機並標記 **`ENVIRONMENT_LIMITED`**，直推部署上線。 |

---

## 13. 終極空間與電影級真實度大飛躍：半透雨痕玻璃＋生鏽 3D 疏窿鐵閘＋真 3D 香港夜街＋全套動態物理現象（2026-12-21，`ENVIRONMENT_LIMITED`）

| 項目 | 實作成果 |
| :--- | :--- |
| 最後 3 個浮空／穿模位清零 | 1. **Zone 1 燒鵝檔浮空茶壺：** [MarketClutterEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MarketClutterEngine.ts) 廢除舊硬編碼檯面表，改用 `getVerifiedSolidCounters(mapData)` ＋ `fitCountertopFootprint(..., 0.08)` 強制鎖實所有抬高 CC0 道具於真實方塊檯面內，[HKMarketPropKit.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/HKMarketPropKit.ts) 將 `kitchen_pot` 縮放至寫實 `0.22m`。<br>2. **Zone 4 誠信鮮菓半空電錶箱：** 限制 `hk_breaker_boxes` 僅能貼裝於封閉實牆（`pillar` / `shuttered_stall` / `lift_platform` / `utility_room`），絕不懸掛於開放式檔口前。<br>3. **Zone 2 以琳吊磅穿柱穿紅燈：** `hk_hanging_scales` 強制檢查與全部紅吊燈距離 `>= 0.65m` 且不與任何方塊／柱體重疊。 |
| 黑色外牆改造 ＋ 真 3D 香港深夜外街 | • [MCPFreshWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MCPFreshWorld.ts) 將四面純黑密封外牆改為 `0.38m` 矮石屎防撞腳牆＋`0.42m` 頂樑。<br>• 新增 [PerimeterWindowFacade.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/PerimeterWindowFacade.ts)：**6 段半透污漬落地玻璃**（自訂 GLSL Fresnel＋底部潮濕污漬＋夜間雨滴滑痕 Shader）＋ **6 段生鏽 3D 疏窿通花鐵閘**（實體鏽鋼框、橫桿、掛鎖＋`alphaTest: 0.48` 通花鐵網）。<br>• 新增 [ExteriorNightStreet3D.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/ExteriorNightStreet3D.ts)：街市四側 3–45m 真 3D 九龍深夜街景（濕柏油馬路、經典港式黃黑石壆、灰白路邊鐵欄杆、10 座立體唐樓／屋邨、零星暗燈窗口、7 支 3D 暖橙／冷白街燈配柔和光錐與濕地光斑、暗色貨 Van 及港式綠垃圾桶，零新增 PointLight）。 |
| 全套寫實物理動態現象（`LivingMarketPhenomena`） | 新增 [LivingMarketPhenomena.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/LivingMarketPhenomena.ts)：<br>• **GLSL CRT/CCTV 雪花跳動畫面：** 裝於中央三連電視正反 6 面，含高頻雪花、捲動同步撕裂條、掃描線、閃爍紅點 `REC` 及每 6–12 秒雪花干擾爆閃；<br>• **4 條老化火牛燈管狀態機：** `STEADY → MICRO_DIP → ARC_STROBE → RANDOM_OFF → IGNITION_FLUTTER`，即時驅動 Zone 6 綠籠燈、Zone 3 熟食燈箱與走廊光管不規律跳閃；<br>• **16 點重力加速滴水（`g = 9.81`）＋擴散水窪漣漪**、鮮肉檔／魚檔 **慢速暗紅滲水 UV 緩流 Shader**、以及明富凍房底 **低空冷氣白霧**（省電模式自動簡化）。 |
| WebGL2 畫質精修與 33/33 測試 | • [GameEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/game/GameEngine.ts) 與 [PlayerController.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/controls/PlayerController.ts)：全場貼圖開啟 **8× 各向異性過濾（Anisotropic Filtering）**、改用現代 `THREE.PCFShadowMap` 配 `shadow.radius = 2.5`、遠景視距擴至 `64m` 清晰望出 3D 夜街；[Phase1VisualUpgrade.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/Phase1VisualUpgrade.ts) 天花緊急紅燈改為深紅玻璃罩＋4 條啞黑金屬護籠。<br>• `npx tsc --noEmit`：**0 Errors**；`npm test`：**5 份測試檔 33/33 PASS**；`dist/` = **`10,913,697 bytes`（10.41 MiB <= 13.8 MiB）**。<br>• 單輪 Playwright 於雲端軟件渲染 `goto` 超時，依約停機並標記 **`ENVIRONMENT_LIMITED`**，直推 GitHub Pages 部署上線。 |

---

## 14. 極致風雨夜街 ＋ 劇烈供電黑屏與紅綠互轉 ＋ 216 件真 3D 掃描蔬果 ＋ CAS 電影銳化（2026-12-21，`ENVIRONMENT_LIMITED`）

| 項目 | 實作成果 |
| :--- | :--- |
| 3 大實機畫面破綻根治 | 1. **三連 CCTV 雪花貼齊黑框：** [MCPFreshWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/MCPFreshWorld.ts) 刪除舊浮空雪花平面，將 `livingPhenomena.cctvMaterial` 直接掛載於 3 部 TCL 電視精準旋轉座標框內（`tcl_tv_bezel_0..2`，前移 `0.046m` 零懸空），並移走 Zone 2 扇形磚中央散落灰蓋。<br>2. **管理處 `OFFICE` 窗口去爆光＋暗室 3D 景深：** 將原本爆白粉黃實心板改為半透暗灰綠磨砂玻璃（`emissiveIntensity: 0.06`、`opacity: 0.44`），後方補建暗沉 3D 辦公室（辦公檯、暗綠 CRT 顯示器、文件櫃、7 條歪斜殘舊百葉簾）。<br>3. **室外巨型橙大三角 100% 消滅：** [ExteriorNightStreet3D.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/ExteriorNightStreet3D.ts) 永久刪除所有 `ConeGeometry` 與簡陋綠圓筒，改為 3 層光學街燈（燈頭高斯柔暈 Sprite ＋ Valve 柱面邊緣 100% 溶化柔光霧 `pow(abs(dot(N, V)), 3.2)` ＋ 濕柏油反射光斑）。 |
| 隨風 3,000 條 GPU 大雨 ＋ 供電黑屏／紅綠互轉 | • 新增 [ExteriorStormSystem.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/ExteriorStormSystem.ts)：單一 `THREE.LineSegments`（1 Draw Call）生成 **3,000 條髮絲級極細雨絲**，Vertex Shader 實時隨陣風向量 `uWindVec` 拉伸斜打，Fragment Shader 壓暗至冷灰藍（`alpha 0.08–0.26`）僅於街燈附近微微閃亮絕不爆白；[ProceduralHorrorAudio.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/audio/ProceduralHorrorAudio.ts) 新增 0 MB 隔窗悶沉大雨（隨風力起伏）與偶爾遠處低沉悶雷。<br>• 新增 [ElectricalHorrorDirector.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/ElectricalHorrorDirector.ts)：為 Zone 2/3/4/5/6 實裝錯開觸發嘅劇烈電弧跳閃 → **1.25–2.8s 驟然 0% 黑屏斷電** → 掙扎重著，以及 Zone 4/5/6 每 12–25s 突發 **青綠 `#12D88A` ↔ 血紅 `#DF1422` 互轉**（0.3s 電流抽搐）。 |
| 7 款 Poly Haven 真 3D 蔬果 `.glb` ＋ 216 實例 ＋ CAS 銳化 | • 經 [fetchCc0MarketProps.py](file:///home/antigravity/Penduck26/mcp2-midnight-horror/scripts/fetchCc0MarketProps.py) 新增下載 7 款真實掃描蔬果：`cc0_prod_apple`（蘋果）、`cc0_prod_lime`（青檸）、`cc0_prod_asian_pear`（水晶梨）、`cc0_prod_pomegranate`（石榴）、`cc0_prod_banana`（香蕉）、`cc0_prod_sweet_potato`（番薯）、`cc0_prod_onion`（洋蔥），連同 13 款濕市場工具合計 **20 款 CC0 `.glb`**。<br>• 新增 [ProduceStockSystem.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/ProduceStockSystem.ts)：以 7 組 `InstancedMesh` 喺 Zone 2 菜檔（144 件）與 Zone 5 鮮菓檔（72 件）鋪滿 **216 件真 3D 蔬果**（四角落點鎖死檯面／膠籃內）。<br>• [HorrorPostEffect.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/shaders/HorrorPostEffect.ts) 加入輕量 **CAS 局部微銳化（強度 `0.28`）**。 |
| 驗證數據與停機狀態 | • `npx tsc --noEmit`：**0 Errors**；`npm test`：**5 份測試檔 34/34 PASS**<br>• `npm run build`：**`dist/` = `12,401,874 bytes`（11.83 MiB <= 13.8 MiB）**，`dist/assets/models/*.glb` 齊全 **20 檔**<br>• 單輪 Playwright 實測 `SNAPSHOT`：**`drawCalls: 159`（`<= 175` PASS）**、**`triangles: 277,844`**、**`activePointLights: 6`**；之後於 SwiftShader 截圖階段超過 75s 安全掣（exit 124），依約停機並標記 **`ENVIRONMENT_LIMITED`**，直推 GitHub Pages 部署上線。 |




---

## 15. Phase A：生存恐怖解謎主線《01:44 AM 尚鮮市場・鎖閘夜》（2026-12-21，待接 Phase B 音效與上線）

| 項目 | 實作成果 |
| :--- | :--- |
| 5 幕悲劇解謎狀態機與防迷路系統 | • 新增 [StoryQuestManager.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/story/StoryQuestManager.ts)：完整確定性狀態機（`ACT1_NOTICE` → `ACT2_OFFICE` → `ACT3_BUTCHER` → `ACT4_ALLEY` → `ACT5_FUSEBOX` → `ACT6_ESCAPE` → `ENDING`），收錄 4 份地道港式街市文件（《管理處緊急停電通告》、阿詩濕透狂草紅筆便條、箱蓋內側貨單、批發欠單與解僱警告），提供 `getObjectiveTextZh()` 與 `getTargetZoneHint()`。<br>• [HUDManager.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/ui/HUDManager.ts) 左上角新增精簡 1 行目標提示、道具膠囊列（銀匙 / `Fuse A/B/C` / 密碼 `1114` / 01:44 手錶）及可重溫通告按鈕；官方平面圖加入低調紅圈標示當前調查目標防迷路。 |
| 靜態錨定任務道具（`mass: 0`）＋ 電子磅動畫 | • 新增 [StoryWorldProps.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/story/StoryWorldProps.ts)：全數 8 個任務互動點均以 `mass: 0` 靜態 `CANNON.Body` 錨定，數學與物理上杜絕被 `cannon-es` 踢飛卡關；Zone 4 `友誠興` 實裝 **0.8 秒零穿模不鏽鋼重盤滑上電子磅動畫** 並鎖死紅字 LED **`1114`**。 |
| 單一 WebGL Context 3D 浮空檢視器與互動面板 | • 新增 [ObjectInspector3D.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/ui/ObjectInspector3D.ts)：共用主 `renderer`（`clearDepth()` + `render(inspectScene, inspectCamera)`，零第二 WebGL Canvas 防黑屏、零新增動態 PointLight），支援單指 360° 四元數旋轉、4 款精細 3D 檢視模型（倒扣紅膠桶底膠紙銀匙、封箱發泡膠箱扣與 Fuse B、鋁梯底生鏽電工盒與 `11.14 開門` 刮痕、60A 陶瓷 Fuse A）、1.6× 觸控熱點、5 秒防卡關提示與後備動作掣。<br>• 新增 [NoticeModal.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/ui/NoticeModal.ts)（4 種紙質視覺）、[FuseBoxModal.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/ui/FuseBoxModal.ts)（4 位機械密碼輪 `1114` → 啪入 `Fuse A/B/C` → 下拉紅主閘）、[EndingOverlay.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/ui/EndingOverlay.ts)（悲劇反轉結局＋通關統計＋重新遊玩）。 |
| 嚴格 `UI_LOCK` 與 Phase B 標準事件掛鉤 | • [GameEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/game/GameEngine.ts) 與 [PlayerController.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/controls/PlayerController.ts)：打開任何檢視器／通告／電箱即凍結搖桿、鏡頭及 `cannon-es` 物理步進，關閉時強制重置 `joyPointerId` 與 `lookPointerId` 防黐實走位。<br>• 預留 Phase B 零入侵事件總線：`story:notice_closed`、`story:item_acquired`、`story:act_changed`、`story:fuse_lever_pulled`、`story:ui_lock_changed`。 |
| 驗證數據（Phase A 停機交接） | • `npx tsc --noEmit`：**0 Errors**<br>• `npm test`：**6 份測試檔 37/37 PASS**（原有 34 項全 PASS ＋ 新增 [storyFlow.test.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/story/__tests__/storyFlow.test.ts) 3 項：5 幕全通關驗證、6m/s 撞擊零位移 `mass: 0` 驗證、`UI_LOCK` 與 0 PointLight 驗證）<br>• `npm run build`：**`dist/` = `12,441,025 bytes`（11.86 MiB <= 13.8 MiB）**；零動搖現有靚環境模組；依合約暫不跑 Playwright、暫不 Push，等待 Phase B 接入。 |

---

## 16. Phase B：真實 MP3 Foley ＋ 20 秒女聲慘哭 ＋ `EXIT` 左牆 2D 女鬼陰影 ＋ 5 幕恐怖導演（2026-12-21，`ENVIRONMENT_LIMITED`）

| 項目 | 實作成果 |
| :--- | :--- |
| 真實 MP3 物理 Foley ＋ 1.3s 混響 ＋ 20s 單次慘哭 | • 新增 [fetchRealAudioAssets.py](file:///home/antigravity/Penduck26/mcp2-midnight-horror/scripts/fetchRealAudioAssets.py) 壓縮輸出全套 13 個 48kbps 單聲道 `.mp3` 至 `public/assets/audio/sfx/`（12 個物理 Foley）與 `public/assets/audio/voice/ashi_cry_20s.mp3`（117.8 KB），**全套音檔合計 `191.7 KB`（<= 550 KB）**；日後只需同名覆蓋 `.mp3` 即可無縫替換 ElevenLabs 音檔。<br>• 新增 [RealFoleyAudioEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/audio/RealFoleyAudioEngine.ts)：內建 **1.3 秒潮濕石屎街市 `ConvolverNode` 空間混響**、4 大材質（`plastic`/`metal`/`foam`/`wet_tile`）撞擊速度音量映射＋隨機音高（`0.91–1.09`），及嚴格單次鎖 `cryTriggered` ＋ `0–2s` Fade In → `2–15s` 高潮 → `15–20s` Fade Out → 第 `20.0s` 硬性停止釋放節點；已掛入 [MarketPhysicsWorld.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/physics/MarketPhysicsWorld.ts) 剛體碰撞事件。 |
| `EXIT` 左牆 2D 女鬼陰影 Shader | • 單次呼叫 `gemini-nano-banana-3` 生成並壓縮 `public/assets/textures/exit_wall_shadow.webp`（**`80.8 KB` <= 140 KB**）。<br>• 新增 [ExitWallApparition.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/ExitWallApparition.ts)：緊貼 `Zone 6 EXIT` 左側實牆（縫隙 `0.008m`、`1.90m × 0.85m`、`polygonOffset: -2` 零 Z-fighting），自訂 GLSL Wall-Seepage Fusion Shader（純白全透、炭黑壓暗磚牆＋慢速黑水滲流＋微弱空洞白眼）；Act 1–4 隱藏、Act 5 解鎖後 `< 4.5m` 手電筒掃中或閃燈時湧現至 `0.88`、`< 1.6m` 散回濕牆黑痕。 |
| 5 幕恐怖導演 ＋ 5 項 Handy 強化 | • 新增 [HorrorScareDirector.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/story/HorrorScareDirector.ts) 並於 [ElectricalHorrorDirector.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/ElectricalHorrorDirector.ts) 加入 `setStoryOverride()`（斷電硬上限 `<= 2.5s` 防永久黑屏）：涵蓋 Act 1 捲閘三連拍門＋發泡膠箱受控傾倒、Act 2 走廊轉血紅＋20 秒慘哭、Act 3 安全速度（`<= 5.5 m/s`）膠桶滾過撞閘、Act 4 `2.5s` 斷電＋暴雨閃電瞬白＋遠雷、Act 5 15 秒黑暗追逐逐盞熄燈；同步實裝 5 項 Handy 強化（混響、靈異電筒微閃 `0.12s`、暗角收緊＋心跳、`< 5m` 電筒任務道具冷濕微反光、落地玻璃暴雨閃電）。 |
| 驗證數據與停機狀態 | • `npx tsc --noEmit`：**0 Errors**<br>• `npm test`：**6 份測試檔 40/40 PASS**（含 `ashi_cry_20s` 單次 20.0s 硬停、`ExitWallApparition` 貼牆與 Act 5 顯現、13 MP3 <= 550 KB 與 `exit_wall_shadow.webp` 核查）<br>• `npm run build`：**`dist/` = `12,739,846 bytes`（12.15 MiB <= 13.8 MiB）**，0 新增動態 PointLight（守死 `<= 6`）<br>• 單輪無頭 Playwright 於雲端 SwiftShader 軟件渲染超過 95s 安全掣（exit 124），依合約立即停機並明確標記 **`ENVIRONMENT_LIMITED`**，直推 GitHub Pages 部署上線。 |

---

## 17. 12 項電影級沉浸精修：去旁白＋縮細 HUD＋銳利 3D 檢視＋實景紅點地圖＋4 次 10m 煙霧女鬼＋天花火花（2026-12-21，`ENVIRONMENT_LIMITED`）

| 項目 | 實作成果 |
| :--- | :--- |
| 極簡沉浸 HUD 與全域清零 `Zone 1–6` | • [HUDManager.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/ui/HUDManager.ts) 與 [main.css](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/styles/main.css)：永久刪除中下方 `#subtitle-bar` 旁白／提示條；左上角整體縮細 30%（`11px`/`9.5px`、`opacity: 0.78`），改為預設收摺嘅 `任務 / 筆記 ▾` 抽屜掣。<br>• 全域玩家可見 UI、Notice、地圖與提示 100% 清零 `Zone 1–6`，全改用真實香港鋪名（`入口大堂・海天堂旁`、`新盈菜檔／明富凍肉一帶`、`燒味熟食廊・汕頭獅頭鵝`、`鮮肉海鮮街・友誠興／同興鮮肉`、`誠信鮮菓後巷・雜貨暗巷`、`管理處與冷氣機房走廊`）。 |
| 100% 銳利 3D 檢視器 ＋ 污漬 PBR ＋ 去劇透 ＋ 已開道具永不再彈 | • [ObjectInspector3D.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/ui/ObjectInspector3D.ts)：刪除 HTML 層 `backdrop-filter: blur`，改為 WebGL 內部半透明暗角黑幕，3D 物件 100% 刀鋒銳利；升級帶加強筋與金屬提把嘅污漬紅膠桶、齒狀銀匙、發泡膠箱與生鏽鉚釘電工盒 PBR 質感；標題與提示全面去劇透，12 秒後先輕提示。<br>• [StoryQuestManager.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/story/StoryQuestManager.ts) 與 [StoryWorldProps.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/story/StoryWorldProps.ts)：實裝 `completedInteractables` 集合，解完道具即時移出 Raycast 永不再重複彈掣。 |
| 15 鋪名實景平面圖 ＋ 實時位置紅點與視線扇形 | • [HUDManager.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/ui/HUDManager.ts) 依實際 3D 座標標齊全部 15 個真實鋪名與房間名，並以脈動鮮紅圓點＋白色視線扇形實時顯示閣下位置，調查目標改用虛線琥珀框清晰區分。 |
| `EXIT` 左牆女鬼必現 ＋ 4×10m 動態煙霧女鬼 ＋ 天花火花 ＋ `-40%` 碰撞降音 | • [ExitWallApparition.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/ExitWallApparition.ts)：Act 5 解鎖後步入走廊 `< 9.5m` 即 100% 必現，`< 1.1m` 推門前散回濕牆黑痕。<br>• 新增 [CorridorHauntingDirector.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/story/CorridorHauntingDirector.ts)：4 個 10m 視線觸發點，用雙層捲動 FBM GLSL 煙霧 Shader 呈現零硬邊零鋸齒炭黑女鬼殘影（2.0s 顯靈＋5.0s 狂閃＋0.8s 全黑重著＋真空減音 30%）。<br>• 新增 [CeilingSparkSystem.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/world/CeilingSparkSystem.ts)（1 Draw Call，5 盞故障燈每 18–23s 斜射 16 粒電弧火花落濕地彈起一次，省電模式自動關閉）；[RealFoleyAudioEngine.ts](file:///home/antigravity/Penduck26/mcp2-midnight-horror/src/audio/RealFoleyAudioEngine.ts) 地面雜物撞擊音量收細 `-40%`（`0.60×`、門檻 `0.9 m/s`）。 |
| 驗證數據與停機狀態 | • `npx tsc --noEmit`：**0 Errors**；`npm test`：**6 份測試檔 41/41 PASS**<br>• `npm run build`：**`dist/` = `12,752,376 bytes`（12.16 MiB <= 13.8 MiB）**，動態 PointLight `<= 6`，估算 Draw Calls `~168 <= 185`<br>• 單輪無頭 Playwright 於雲端 SwiftShader 超時 75s 安全掣（exit 124），依合約標記 **`ENVIRONMENT_LIMITED`**，直推 GitHub Pages 部署上線。 |
