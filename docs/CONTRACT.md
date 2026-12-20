# 《尚鮮市場 01:44 AM》可驗收技術與品質合約（CONTRACT）

> **文件狀態**：Single Source of Truth（核准後成為所有開發與驗收之硬性基準）  
> **適用範圍**：`mcp2-midnight-horror` 網頁版 3D 第一人稱心理恐怖遊戲

---

## 1. 核心技術路線與包體合約（Zero-Heavy-Asset Procedural Pipeline）

| 項目 | 硬性規定 | 驗收方式 |
| :--- | :--- | :--- |
| **3D 幾何建構** | **100% Procedural Three.js Geometry**（Box / Cylinder / Lathe / Extrude / BufferGeometry 合併），**禁止引入任何外部 Blender `.glb` / `.gltf` / `.fbx` / `.obj` 重模型**。 | 掃描 `src/` 與 `public/` 無 `.glb/.gltf/.fbx/.obj`；所有道具與建築均由程式生成。 |
| **材質與貼圖** | **100% Procedural PBR + HTML5 Canvas 動態生成貼圖**：<br>• 建築表面（坑紋鐵皮波浪法線、20×20 拼色方磚、同心圓扇形磚、灰白立體花磚、紅黃馬賽克磚、中式紅窗花格、淺橡木紋、人造草皮、拉絲不鏽鋼、潮濕地磚 Roughness Map）。<br>• 實景繁體中文招牌與印刷物（`海天堂`、`泰富海南雞 M102`、`潮興滷味`、`汕頭獅頭鵝 $90/磅`、`友信興／友誠興`、`同興鮮肉`、`明富凍肉`、`新盈`、`順發蔬菜`、`日豐豆品`、`誠信鮮菓`、`龍興`、`浩賢蔬菜`、`本店有黑毛豬出售`、`FRESH MEAT FOR SALE 新鮮肉出售`、`如需膠袋 每個$1`、`小心留意 玻璃門`、`小心地滑`、官方平面圖燈箱等）。 | 所有貼圖經 `CanvasTexture` / `DataTexture` 生成，文字清晰可辨且附帶材質快取池（Texture Cache）。 |
| **最終建置體積** | 正式打包產物 `dist/` 總體積 **嚴格 `< 5 MB`**（目標控制在 1–2 MB 內，秒開即玩）。 | `du -sb dist` < `5242880` bytes。 |
| **技術棧** | Vite + TypeScript（Strict Mode）+ Three.js（`WebGLRenderer`）+ Vitest 單元測試。 | `package.json` 依賴精簡，無冗餘框架。 |

---

## 2. 手機與跨平台效能預算（Mobile-First Performance Budget）

| 指標 | 硬性上限／規格 | 實作強制策略 |
| :--- | :--- | :--- |
| **Draw Calls** | 任何視角下 **`renderer.info.render.calls < 120`**（目標穩定在 55–95 之間）。 | 1. 全場重複構件（坑紋鐵皮板、天花吊燈罩、鐵絲籠吊燈、路軌射燈、馬賽克柱、發泡膠箱、仿藤菜籃、生肉掛鉤、天花喉管、CCTVs、鐵絲網格、貨箱、地磚區段、捲閘片等）**必須使用 `THREE.InstancedMesh` 或靜態 `mergeGeometries`**。<br>2. 相同類型表面**共用 `MeshStandardMaterial` / `MeshPhysicalMaterial` 實例**（禁止在迴圈中重複 `new Material()`）。 |
| **渲染器與 DPR** | 使用 `THREE.WebGLRenderer`（啟用 `powerPreference: 'high-performance'`、`ACESFilmicToneMapping`），**強制限制 `pixelRatio = Math.min(window.devicePixelRatio, 1.5)`**。 | 避免高 DPI 手機過熱掉幀；視窗 resize 自動同步比例。 |
| **實時動態光源上限** | 同時活躍之動態點光源／聚光燈（PointLight / SpotLight）**嚴格 `<= 8` 盞**（隨玩家所在微區與距離動態池化切換 Light Pooling），搭配手電筒聚光燈 1 盞與低成本 Emissive 發光貼圖＋假光暈面片（Fake Volumetric Glow / Decal）。 | 杜絕 Three.js Shader 編譯卡頓與手機 Fragment Shader 瓶頸。 |
| **陰影策略** | 僅核心主手電筒（或 1 盞動態主燈）開啓低解析度軟陰影（`PCFSoftShadowMap`, `512×512`），其餘微區環境光改用預烘焙式頂點／貼圖 AO 與地面反光面片。 | 保證中階手機穩定 50–60 FPS。 |
| **觸控與操作系統（Portrait-First 雙棲）** | **真・直向手機優先（絕對禁止強制橫屏提示）＋電腦完整操控**：<br>• 容器鎖定 `width: 100vw; height: 100dvh; overflow: hidden; overscroll-behavior: none; touch-action: none; user-select: none;`。<br>• **動態 FOV 防暈補償**：監聽 `resize`、`orientationchange` 與 `visualViewport`，橫屏（`aspect >= 1`）維持 `68°`，直向（`aspect < 1`）平滑自動擴張至 `82°–86°`。<br>• **手機下半部拇指區佈局**（預留 `env(safe-area-inset-bottom)`）：左下浮動虛擬搖桿（推頂自動加速慢跑）、右半屏滑動轉視角（可調靈敏度）、右下圓形 2×2 按鈕組（【互動】對準亮起、【電筒】、【放大】、【180°】瞬間轉頭）；非觸控桌面自動隱藏手機掣。<br>• **電腦瀏覽器**：`WASD` 移動、`Shift` 加速、`滑鼠／方向鍵` 轉視角、`E／左鍵` 互動、`F` 手電筒、`Q` 180° 轉頭、`Z／右鍵` 放大檢視、`M` 平面圖、`ESC／P` 暫停選單。<br>• **《十四樓》極簡開場與字幕**：即時 3D 街市緩推鏡頭作主選單背景（開始遊戲／操作說明／畫質與靈敏度設定），遊戲中底部單行當前目標字幕＋中央白點準星。 | 多點 `pointerId` 獨立追蹤，直向（`390×844`）、橫向（`844×390`）與桌面（`1440×900`）三視窗零重疊零溢出。 |

---

## 3. 空間還原與六大微區驗收標準

1. **單一事實地圖驅動**：整個 `36m × 24m` 場景牆壁、島檔、門眉招牌、捲閘、六大微區邊界、光源配置、碰撞體與互動節點，**必須全部由 `src/data/mcp-fresh-map.json` 驅動**，禁止將地圖座標硬編碼散落於渲染程式中。
2. **六大微區高辨識度**：
   * 玩家從 Zone 1 → Zone 2 → Zone 3 → Zone 4 → Zone 5 → Zone 6 移動時，每一區必須有**明確不同的主導燈光色溫、天花／地磚細節、實景商戶招牌與專屬道具**，完全符合 [VISUAL_BIBLE.md](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/VISUAL_BIBLE.md) 第三、四節規格。
3. **碰撞與通行驗證**：
   * 玩家半徑 `0.32m`、視線高度 `1.62m`（附微幅呼吸與腳步律動）；所有六大微區必須連通無死鎖（可經由單元測試以 Grid BFS/Flood-Fill 驗證從起點可到達全部關鍵互動節點與西南角緊急出口）。

---

## 4. 心理恐怖美學紅線（Strict Elevated Horror Contract）

> 靈感來源：《十四樓》、P.T.、Backrooms Liminal Space。

* **【絕對禁止】廉價 Jump Scare**：
  * 禁止任何全螢幕鬼臉貼圖彈出（Pop-up Face）。
  * 禁止任何強制奪取鏡頭轉向貼臉驚嚇（Forced Camera Snap Scare）。
  * 禁止任何超過正常動態範圍的刺耳爆音尖叫（Web Audio 必須接上 `DynamicsCompressorNode` 與 Master Gain 軟限幅，峰值 `<= -3 dBFS`）。
* **【核心恐怖手段】環境違常、空間孤立與心理暗示**：
  * **聲景設計（100% Web Audio API 程式合成）**：60Hz 凍櫃壓縮機嗡鳴、冷氣機房遠處機械共振、洗手盆每 9 秒水滴迴響、偶發空肉鉤輕碰金屬聲、日光燈管微弱鎮流器電流聲、不同地磚材質之真實腳步回音。
  * **微細視覺違常（P.T. 式「唔係好對路」）**：
    * 官方平面圖燈箱上的紅星 `★ 閣下在此` 在收集線索後悄悄多出一粒追蹤紅星；
    * 入口右屏 Android 時間定格並跳回 `01:44`；
    * 三連藍屏 TCL 偶爾閃過 1 秒無聲信號干擾；
    * 肉檔電子磅無人時背身再轉頭顯示異常重量讀數（如 `58.40 kg`）；
    * 高身玻璃隔牆與暗黃洗手間門縫製造空間延伸與餘光視錯覺；
    * 雜貨窄巷懸掛底衫與巨型膠袋在手電筒移動時拉出人形長影。

---

## 5. 核心玩法循環（Core Loop — 01:44 AM 脫出流程）

1. **受困開場（Zone 1）**：玩家於 `01:44 AM` 醒來於鎖死的商場接駁入口，檢視發光的官方平面圖燈箱，發現所有出入口捲閘與玻璃門已落鎖，唯有西南角 `緊急出口` 仍亮綠燈但被電子保安鎖鎖死。
2. **線索與保安斷路器探索（Zones 1–6）**：探索 6 個微區，透過互動調查實景物件（如：Zone 1 升降台求助通告／三連屏、Zone 2 三連藍屏 TCL 下方保安日誌、Zone 3 泰富海南雞 M102 後廚配電箱／潮興滷味月曆、Zone 4 友信興沾漬砧板與電子磅異常讀數、Zone 5 雜貨窄巷深處鋁梯旁鎖匙／字條、Zone 6 管理處窗口保安記錄與冷氣機房總掣），拼湊 4 位數逃生密碼並恢復西南角緊急出口供電。
3. **終局逃脫（Zone 6 緊急出口）**：避開心理幻覺干擾，返回 Zone 6 灰色鋼門與青綠籠燈暗廊，輸入密碼解鎖西南角 `緊急出口 Emergency exit`，推開逃生門迎接結局。

---

## 6. 品質與自動化驗收門檻（CI / Gate Checks）

在宣布任何里程碑完成前，以下三項指令**必須全部 EXIT CODE 0（全數 PASS）**：

1. **`npx tsc --noEmit`**：零 TypeScript 型別錯誤（Strict mode 通過）。
2. **`npm test`**：Vitest 單元測試全數通過，至少涵蓋：
   * `mcp-fresh-map.json` Schema 完整性、6 個微區邊界完整覆蓋 `36×24` 無縫重疊檢測；
   * 迷宮可通行性（BFS 驗證玩家起點可無障礙抵達全部 6 微區核心點與所有互動節點及緊急出口）；
   * 碰撞系統（圓形滑牆碰撞不穿牆、不卡死）；
   * 謎題狀態機與結局解鎖流程邏輯驗證；
   * Draw Call 預算靜態／模擬檢查。
3. **`npm run build`**：Vite 正式打包零錯誤，且 `dist/` 總容量 `< 5 MB`。
