# 《尚鮮市場 01:44 AM》2026 *Afterlight* / *P.T.* 級別架構與視覺資產升級合約（GRAPHICS_UPGRADE_CONTRACT）

> **文件狀態**：Single Source of Truth（視覺與 3D 渲染管線升級最高基準，覆蓋舊版 `docs/CONTRACT.md` 第 1 節之純 Canvas 表面限制，並 100% 繼承其直向手機操控、4 階段心理恐怖狀態機、BVH 碰撞與純 Web Audio HRTF 空間聲學合約）  
> **視覺靶心**：2026 年底《Afterlight》（GPT-6.3 Astra）×《P.T.》× 真實香港將軍澳寶琳「尚鮮市場（MCP Fresh）」深夜 01:44 AM 潮濕寫實心理恐怖畫質  
> **效能與包體紅線**：`dist/` 總體積 **嚴格 `< 12 MB`**（目標 `5.5 – 7.5 MB`，手機 4G/5G/Wi-Fi 3–5 秒載入）、任何視角 **`Draw Calls < 120`**、`DPR <= 1.5`、中階手機穩定 `50–60 FPS`。

---

## 0. 雲端開發環境工具實測報告（Environment Verification）

在制定本合約前，已完成本雲端建置環境之實機探測與連通驗證：

| 管線能力 | 實測結果 | 用途與技術定位 |
| :--- | :---: | :--- |
| **Nano Banana 3 原生圖像生成（`gemini-nano-banana-3`）** | ✅ **直接可用** | 已完成 **10 張 `1024×1024`（1:1）電影級 Target Reference Renders** 生成，並用於生成香港街市專屬無縫 1024px 正射材質基底（潮濕 20×20cm 拼色方磚、同心圓扇形石磚、2.5cm 紅黃油漬馬賽克、灰白立體壓花瓷磚、深紅中式雕花木櫃、亞加力舊燈箱底材）。 |
| **Poly Haven CC0 1K 實拍 PBR 資產庫（`dl.polyhaven.org`）** | ✅ **HTTP/2 200 直連** | 直接拉取具備真實光學法線（OpenGL Tangent Normal `nor_gl_1k`）、粗糙度（`rough_1k`）與環境遮蔽（`ao_1k`）之 CC0 寫實工業材質（帶水漬裸露石屎天花、拉絲磨損不鏽鋼、氧化波浪捲閘／鐵皮、刀痕原木砧板／橡木冷櫃）。 |
| **Python 3.12 `Pillow`（`webp: True`）+ Node.js v22 + `npm` Registry** | ✅ **直接可用** | 執行環面無縫化（Toroidal Seamless Synthesis）、多尺度 Scharr/Sobel 法線／粗糙度／凹縫 AO 推導、ORM 通道打包（`R=AO, G=Roughness, B=Metalness`）與 WebP 高密度壓縮。 |
| **離線 BVH 光線追蹤烘焙基底（`three` + `three-mesh-bvh`）** | ✅ **專案內建** | 直接在 `scripts/bakeLightmaps.ts` 於 Node 環境建構全街市 `36m × 24m × 4m` 靜態幾何 `MeshBVH`，離線預先計算 **3 次漫反射反彈全域光照（3-Bounce GI Lightmap）＋半球角落環境遮蔽（Corner AO）＋檔口軟陰影**。 |

---

## 1. 徹底禁絕醜陋圖元與穿模缺陷（Hard Bans & Defect Audit）

針對現有 10 張手機實機截圖暴露之「2002 年積木玩具感」問題，建立以下**零容忍硬性禁令（由 Vitest 自動化測試門檻強制掃描攔截）**：

| 編號 | 實機截圖缺陷 | 現有程式碼根因定位 | 硬性禁令與升級替代方案 |
| :--- | :--- | :--- | :--- |
| **HB-01** | **小畫家死魚報紙天花板** | `src/textures/TextureFactory.ts` `L1018–1044`（`illustrated_ceiling` 以 `ellipse` + `lineTo` 畫三條簡筆死魚）及 `src/world/MCPFreshWorld.ts` `L837–847`（懸浮 6 塊平面）。 | **永久刪除** `illustrated_ceiling` 貼圖槽與懸浮天花板面片；升級為 **1024px 帶水漬滲漏裸露石屎天花 PBR 貼圖組**＋結構橫樑＋鍍鋅冷氣風管與散流器＋`ELV/TEL` 金屬線槽。 |
| **HB-02** | **裸 `wireframe: true` 假青綠籠燈、假手推車、假鐵絲網** | `src/world/MCPFreshWorld.ts` 共 3 處違規：<br>1. `L1260–1287` `cageGlowMat`（8 段球體開 `wireframe: true`）；<br>2. `L1021–1027` `trolleyMat`（方塊開 `wireframe: true`）；<br>3. `L1164` `meshGrid`（扁盒共用 `wireframe: true`）。 | **全專案嚴禁 `wireframe: true`**（寫入單元測試靜態掃描 `src/**/*.ts`）。<br>• 防爆籠燈改為**鑄鋁青綠／猩紅／芥末黃燈頭＋8 根真實圓柱鐵條與雙橫環焊接保護籠＋內部磨砂玻璃燈罩＋柔和體積光錐**；<br>• 手推車與雜貨牆網改為**圓管鋼架＋高解析度 `alphaTest` 雙面鍍鋅鐵絲網 PBR 貼圖**。 |
| **HB-03** | **走廊半空不明懸浮白碗** | `src/world/MCPFreshWorld.ts` `L1327–1333`（`sinkMesh` 僅用單一實心圓台 `CylinderGeometry(0.24, 0.14, 0.22)` 懸空擺在 `(11.9, 0.88, 15.22)`，無支架、無水龍頭、無去水喉）。 | **永久刪除懸浮圓台**；改建為緊貼 `友誠興` 南側磚牆之**真實凹槽白陶瓷洗手盆組件**：內凹盆腔＋深色去水口＋生鏽 L 型角鐵托架 ×2＋鵝頸不鏽鋼水龍頭＋直通地面鐵渠之明裝 PVC S 型隔氣去水喉管。 |
| **HB-04** | **立體花磚方塊穿模插穿 `精肉 SELECTED` 招牌及西外牆** | `src/world/MCPFreshWorld.ts` `L396–414` 與 `L715–717`（`b_z1_pattern_pillar` 在 `y=0.45..3.17` 生成 `0.55m` 巨型凸塊，向西凸出 `0.34m` 直接插穿 `x=32.355, y=2.72` 之扁平招牌面；且 `b_z6_west_main_glass` 方向反轉穿出西牆外）。 | **徹底重構立體壓花瓷磚柱幾何**：<br>1. 嚴格按 `blk.signFace` 決定朝向；<br>2. 於 `y = 2.38m – 3.08m` 預留**嵌入式深銅色招牌凹槽帶（Signage Recess Alcove）**，零凸塊進入招牌區，並為 `精肉 SELECTED` 加上 `9cm` 厚金屬燈箱外框；<br>3. 凸塊改為真實 `30×30cm` 淺浮雕錯落壓花瓷磚模組（凸出 `2.5–4.5cm`）配立體壓花法線與凹縫 AO 貼圖。 |
| **HB-05** | **廉價 `fillRect` 假方格表面、死黑洞檔口、膠味綠方塊與玩具紅箭咀** | `TextureFactory.ts` `L78–553` 以純色 `fillRect` 畫地磚／馬賽克／木櫃；`MCPFreshWorld.ts` `L527–533` 檔口內部塞滿純黑方塊；`anomalies.ts` `L218–268` 以 `MeshBasicMaterial` 畫卡通粗紅箭咀。 | **嚴禁再用簡單 `fillRect` 繪製建築表面材質**！<br>• 所有建築與道具表面全面切換至 **1024px 寫實無縫 PBR 貼圖組（Albedo + Normal + Roughness + AO）**；<br>• Canvas 2D **僅限用於繁體中文招牌字體／價錢牌印刷層**（必須疊加於真實舊亞加力燈箱散光、污漬與鋁框 PBR 底材之上）及 4 FPS 黑白 CCTV 動態監控畫面；<br>• 地面逃生箭咀改為**貼地磨損半透明暗紅反光逃生貼紙（PBR Floor Decal）**，承接地面水窪高光與磚縫凹凸。 |
| **HB-06** | **禁止用基本 3D 方塊／膠球硬砌生肉、燒味與魚類** | 若以 `BoxGeometry` / `SphereGeometry` / `ConeGeometry` 拼湊豬肉、燒鵝或魚頭，會立即退化回 2002 年塑膠積木玩具感。 | **嚴禁以基本幾何體硬砌有機食材**！必須採用 **「真 3D 金屬／木／碎冰硬件結構 ＋ 2.5D 高解析度透明去背濕亮貼圖（Alpha-Cutout `roughness: 0.12–0.22`）＋ 低飽和暗紅濕漬 PBR Decals」** 混合資產架構（詳見第 4.5–4.7 節）。 |

---

## 2. Nano Banana 3 × 寫實 PBR 視覺資產管線（Visual Asset Pipeline）

### 2.1 電影級 1:1 視覺對標靶心（Target Reference Renders）與保留鎖定清單

已歸檔於 `docs/target-renders/`（僅作開發對標與驗收基準，不打入 `dist/`）。以下獲確認滿意之深夜場景風格**嚴格鎖定保留，禁止改壞**：

* ✅ **鎖定保留** [01_zone1_entrance.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/01_zone1_entrance.webp) — **Zone 1 入口階梯區**：灰白立體壓花瓷磚包柱（招牌無穿模）、升降台垂直寶藍 LED 燈帶、真鐵絲手推車階梯、厚邊框吊頂三連電視（雪花／黑屏／`01:44:26 AM`）。
* ✅ **鎖定保留** [02_zone2_central_tcl.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/02_zone2_central_tcl.webp) — **Zone 2 中央扇形磚與三連電藍 TCL**：潮濕同心圓扇形石磚水窪拉長反射三連電藍屏幕、雪糕筒與發泡膠箱。
* ✅ **鎖定保留** [03_zone2_frozen_corridor.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/03_zone2_frozen_corridor.webp) — **Zone 2 凍肉與菜檔長廊**：橡木紋冷庫重型金屬門扣凍櫃、斜面不鏽鋼菜檯、紅黃馬賽克方柱、裸露水漬石屎風管天花。
* 🔄 **已實圖更新（加入收檔遺留燒味）** [04_zone3_roast_arcade.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/04_zone3_roast_arcade.webp) — **Zone 3 燒味熟食玻璃櫃長廊**：凝霧透明玻璃櫃內雙層橫桿懸掛收檔遺留之油潤暗琥珀燒鵝／燒鴨、薑黃白切雞、彎月形脆皮燒肉腩與紅腸串，底盤殘留斬件與凝結暗褐滷水油漬，配深紅中式雕花木櫃與旁鄰 `泰富 M102` 單格冷藍紫燈箱後廚。
* 🎯 **增補鎖定（加入收檔遺留生肉／內臟／斬骨刀／暗紅濕漬）** [05_zone4_butcher_magenta.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/05_zone4_butcher_magenta.webp) — **Zone 4 桃紅豬肉燈鮮肉檔**：保留三盞桃紅射燈與 5 部紅點 CCTV 構圖，於雙層不鏽鋼橫桿密集 S 鉤增補遺留生排骨扇、五花豬肉條與深紫褐豬肝內臟，厚圓木砧板平放寬刃斬骨刀，砧板頂面、斜面鋼檯邊緣與排水鐵渠周邊疊加低飽和暗紅鐵鏽濕漬反光（待 `gemini-nano-banana-3` 5 小時配額重置可一鍵刷新靶心圖，Prompt B 直接按此規格實作 3D+2.5D 場景）。
* ✅ **鎖定保留** [06_zone4_glass_partition.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/06_zone4_glass_partition.webp) — **Zone 4 高身反光玻璃隔牆與鐵渠**：下半馬賽克腰牆＋上半凝露高玻璃隔牆雙重倒影與地面排水格柵。
* ✅ **鎖定保留** [07_zone5_sundries_alley.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/07_zone5_sundries_alley.webp) — **Zone 5 雜貨水鞋窒息窄巷**：半空懸吊巨型橙膠袋、鐵絲網牆高筒水靴、透明袋底衫與鋁摺梯長影。
* ✅ **鎖定保留** [08_zone6_teal_cage_sink.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/08_zone6_teal_cage_sink.webp) — **Zone 6 青綠防爆籠燈與陶瓷洗手盆**：鑄鋁青綠粗鐵條防爆籠燈、角鐵支架白陶瓷洗手盆＋PVC S 型去水喉與 `PLANT ROOM 機房` 灰鋼雙門。
* ✅ **鎖定保留** [09_zone6_plant_yellow_slit.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/09_zone6_plant_yellow_slit.webp) — **Zone 6 機房雙門防火走廊與暗黃門縫**：重型防煙雙鋼門、翠綠出口箱與右側洗手間門縫斜切過濕地磚之暗黃光束。
* ✅ **鎖定保留** [10_phase3_red_escape.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/10_phase3_red_escape.webp) — **Phase 3 紅燈緊急封鎖走廊**：深紅應急警示燈、貼地磨損半透明暗紅反光箭咀地貼與遠端綠色 `EXIT` 燈箱推桿逃生門。
* 🆕 **新增第 11 靶心規格（濕貨冰鮮魚頭與沖孔不鏽鋼魚檯）** `11_zone4_seafood_fish_counter.webp` — **Zone 4 西側濕貨魚檯（`M01–M05` / `M15` 北側）**：圓孔沖孔不鏽鋼濾水斜檯前沿一字排開尾鰭垂出檯沿之齊口鮮魚尾段與橢圓小鐵碟魚柳，旁側發泡膠碎冰盤密排嘴巴微張、死魚眼圓睜朝上凝視之黑青大魚頭與染漬紅字發泡膠價牌，配黏附銀鱗與暗紅冰水漬之厚圓木魚砧板及後白瓷磚牆藍／橙背心膠袋。

### 2.1B 四張真實街市血肉／燒味／冰鮮魚參考圖提取與對位表（嚴格私隱隔離）

> **私隱與倉庫潔淨紅線**：4 張用戶上傳參考原圖僅存放於雲端沙盒外部臨時區 `/home/antigravity/upload/` 作美術參數提取，**零位元組複製入 Git 倉庫**，且 `.gitignore` 已硬性封鎖 `upload/`、`raw-refs/`、`tmp-refs/`、`*.raw-ref.*`。所有路人、手臂、圍裙與背景手機水印已完全剔除。

| 參考圖代號 | 提取之真實食材種類、吊掛／陳列密度與鐵鉤排法 | 濕潤光澤（Roughness）與暗紅／油漬分佈特徵 | 對應微區檔口與靶心圖 |
| :--- | :--- | :--- | :--- |
| **Ref-Meat-01**<br>（鮮肉檔實景） | • **雙層不鏽鋼圓管橫桿＋檯前低掛桿**：上桿每 `10–15cm` 密集扣 S 鉤並排懸掛生排骨扇、五花腩條（10–12 掛），下垂深紫褐豬肝／豬心內臟串與紅膠袋；<br>• **檯面硬件**：深褐厚圓木砧板平放**中式寬刃不鏽鋼斬骨刀**、旁置嵌入式小鋼盆（連白 PVC S 軟管）、絞肉機與電子磅。 | • 生肉脂肪冷白微粉油亮（`roughness: 0.16`），瘦肉與豬肝覆濕亮肉汁水膜（`0.12–0.18`）；<br>• 圓木砧板頂面、斜鋼檯前唇、小鋼盆內壁及檯下格仔地磚排水鐵渠邊緣分佈**低飽和暗紅褐／鐵鏽色半乾濕漬（`#4A0E14`～`#6B151E`）**。 | **Zone 4 鮮肉檔**<br>`友誠興（M20–M27）`<br>`同興鮮肉（M15–M19）`<br>→ 對應靶心 `05_zone4_butcher_magenta` |
| **Ref-Fish-02**<br>（沖孔魚檯實景） | • **圓孔沖孔不鏽鋼濾水斜檯**：前緣一字整齊並排 **6–7 條齊口橫斬鮮魚尾段**（黑銀尾鰭懸出鋼檯邊緣 `5cm`，朝上露出暗紅脊骨橫切面）；<br>• 中後排以**淺口橢圓不鏽鋼小魚碟**與白發泡膠淺盤分盛粉紅魚柳與剖開魚腩腔體。 | • 黑銀魚鱗具虹彩濕滑感（`roughness: 0.10–0.15`, `metalness: 0.22`），沖孔鋼板覆融冰薄水膜；<br>• 魚切口滲出之淡鐵鏽紅冰水沿圓孔流向檯前排水凹槽與地面鐵渠。 | **Zone 4 濕貨冰鮮魚檯**<br>`M15 北側 / M01–M05 濕貨廊`<br>→ 對應新增靶心 `11_zone4_seafood_fish_counter`（前景斜檯） |
| **Ref-Fish-03**<br>（魚頭陣與砧板） | • **白發泡膠碎冰淺盤**：雙排密集陳列 **8–10 顆斬下之黑青色大魚頭**（嘴巴微張、圓睜濕亮死魚眼一致朝斜上方凝視），後插 **染漬白發泡膠手寫紅字價目牌**（`靚頭 $100/個`、`魚頭 $80/個`）；<br>• 左置厚圓木魚砧板與刮鱗刨，後白瓷磚牆明裝水管掛滿**藍白／鮮橙街市背心膠袋**。 | • 魚頭黑青皮層與眼球極度濕滑（眼球 `roughness: 0.05`、魚皮 `0.12`），手電筒掃過時閃出陰冷孤立點高光；<br>• 圓木魚砧板頂面與側面黏附零星銀白魚鱗與暗紅冰水漬。 | **Zone 4 濕貨冰鮮魚檯**<br>`M15 北側 / M01–M05 濕貨廊`<br>→ 對應新增靶心 `11_zone4_seafood_fish_counter`（中後景與砧板） |
| **Ref-Roast-04**<br>（燒味明檔實景） | • **凝霧玻璃櫃內雙層不鏽鋼橫桿**：上桿左掛薑黃白切雞、右掛深琥珀燒鵝／燒鴨並夾橙紅底手寫價卡；下桿雙鉤懸掛**彎月形金黃脆皮燒肉腩**與深紅臘腸／紅腸串；<br>• **底部長方不鏽鋼淺盤陣**：盛載遺留斬件燒鴨与切雞，旁置厚圓木砧板。 | • 燒鵝麥芽糖皮覆高光油膜（`roughness: 0.12–0.16`），白切雞皮呈半透明凝脂光澤（`0.18–0.22`）；<br>• 底部不鏽鋼托盤與砧板周邊殘留冷卻凝結之**暗琥珀褐滷水油脂漬（`#3D220E`）**，玻璃內壁帶水霧凝露。 | **Zone 3 燒味玻璃櫃區**<br>`潮興滷味（M91）`<br>`汕頭獅頭鵝（M92）`<br>`泰富海南雞（M102）`<br>→ ✅ 已更新靶心 [04_zone3_roast_arcade.webp](file:///home/antigravity/Penduck26/mcp2-midnight-horror/docs/target-renders/04_zone3_roast_arcade.webp) |

### 2.2 無縫 1024px PBR 貼圖組規格與 `< 12 MB` 容量預算

透過離線建置腳本 `scripts/buildPbrAssets.py` 結合 **Nano Banana 3 圖像生成** 與 **Poly Haven CC0 1K 實拍光學貼圖**，統一輸出至 `public/textures/pbr/`。所有材質採用 **ORM 通道合併貼圖**（`R = Cavity AO`、`G = Roughness`、`B = Metalness`）：

| 材質代號 | 解析度 | 來源策略 | 貼圖通道（WebP 壓縮） | 預估體積 |
| :--- | :---: | :--- | :--- | :---: |
| `floor_checkered_1k` | `1024²` | Nano Banana 3 香港潮濕 20×20cm 拼色街市磚 + 環面無縫化 | `albedo` + `normal` + `orm` | `~360 KB` |
| `floor_radial_1k` | `1024²` | Nano Banana 3 中央同心圓扇形石磚水漬 + 光學法線 | `albedo` + `normal` + `orm` | `~370 KB` |
| `wall_mosaic_1k` | `1024²` | Nano Banana 3 香港 2.5cm 紅黃米油漬馬賽克瓷磚 + 環面無縫化 | `albedo` + `normal` + `orm` | `~350 KB` |
| `wall_retro_relief_1k` | `1024²` | Nano Banana 3 Zone 1 灰白立體幾何壓花瓷磚 + 深度法線／AO | `albedo` + `normal` + `orm` | `~340 KB` |
| `wall_subway_grime_1k` | `1024²` | Nano Banana 3 / CC0 油漬白長方磁磚（檔口內壁與 M102 後廚） | `albedo` + `normal` + `orm` | `~290 KB` |
| `ceiling_concrete_1k` | `1024²` | Poly Haven CC0 滲水髒污裸露石屎天花板 | `albedo` + `normal` + `orm` | `~340 KB` |
| `metal_shutter_1k` | `1024²` | Poly Haven CC0 + 本土化氧化鋁／鍍鋅波浪捲閘 | `albedo` + `normal` + `orm` | `~310 KB` |
| `metal_corrugated_1k` | `1024²` | 四色舊化垂直坑紋鐵皮（紅／綠／橙／深藍）+ 正弦波浪法線／鏽漬 ORM | `albedo` + `normal` + `orm` | `~320 KB` |
| `metal_stainless_1k` | `1024²` | Poly Haven CC0 刮痕潮濕拉絲不鏽鋼（含魚檯圓孔沖孔濾水鋼板子區） | `albedo` + `normal` + `orm` | `~310 KB` |
| `wood_butcher_oak_1k` | `1024²` | Poly Haven CC0 + 刀痕厚原木砧板與明富淺橡木冷櫃面板 | `albedo` + `normal` + `orm` | `~340 KB` |
| `wood_red_fretwork_1k` | `1024²` | Nano Banana 3 中式深紅雕花窗格燒味木櫃飾面 | `albedo` + `normal` + `orm` | `~320 KB` |
| `props_wire_signage_1k` | `1024²` | Alpha-Test 鍍鋅鐵絲網、舊亞加力燈箱散光底材、磨損暗紅反光逃生貼紙 | `albedo/alpha` + `normal` + `orm` | `~580 KB` |
| `organic_stock_cutouts_1k` | `1024²` | **2.5D 透明去背濕亮食材圖集**（生排骨／五花肉／豬肝、燒鵝／白切雞／彎月燒肉／紅腸、仰望大魚頭／齊口魚尾／魚柳） | `albedo_rgba` + `normal` + `orm`（`roughness: 0.12–0.22`） | `~420 KB` |
| `butcher_residue_decals_1k` | `1024²` | **低飽和暗紅濕漬／鐵鏽血水痕／凝結滷水油漬／碎冰魚鱗半透明 Decal 圖集** | `albedo_rgba` + `normal` + `orm`（`roughness: 0.06–0.16`） | `~260 KB` |
| **離線烘焙 GI + AO** | `2048²` | `scripts/bakeLightmaps.ts` 全場 3-Bounce GI Lightmap + World AO | `market_gi_lm.webp` + `market_ao.webp` | `~480 KB` |
| **程式碼與引擎 Bundle** | — | Three.js + `three-mesh-bvh` + `postprocessing` + 遊戲邏輯與音訊 | Vite Minified JS/CSS | `~860 KB` |
| **預計 `dist/` 總計** | — | **遠低於 `< 12 MB` 上限（手機 2.5–4 秒高速載入）** | **全部靜態打包零外部 CDN 依賴** | **`~6.25 MB`** |

> **無縫貼圖品質門檻**：所有 `RepeatWrapping` 貼圖必須通過邊界像素梯度連續性測試（左右／上下接縫誤差 `< 3/255`），杜絕明顯十字拼貼痕。

---

## 3. Astra 6.3 *Afterlight* 同款混合光影與 Shader 管線設計

### 3.1 離線全局光照與環境遮蔽烘焙器（`scripts/bakeLightmaps.ts`）

為在手機瀏覽器實現**零實時效能開銷**的《Afterlight》與《P.T.》級別柔和間接光與角落陰影，建立確定性雙 UV 通道（`uv` 負責高頻重複 PBR 紋理、`uv1` 負責全場景無重疊 `2048×2048` Lightmap Atlas）：

1. **確定性 UV2（`uv1`）展平佈局（`src/world/LightmapUVLayout.ts`）**：
   * 由渲染端 `MCPFreshWorld` 與離線端 `scripts/bakeLightmaps.ts` 共用同一套 UV2 映射函數，覆蓋：全場地面（`36×24m`）、石屎天花板（`36×24m`）、四面外牆、29 個街市島檔／邊舖外立面，以及**所有開放檔口內部凹腔（後瓷磚牆、內側牆、檔頂底面、不鏽鋼檯面）**。
   * 每個 UV 島預留 `2px` 雙線性邊界擴張（Seam Dilation Padding），徹底消除接縫黑邊。
2. **`three-mesh-bvh` 蒙地卡羅路徑追蹤與輻射度反彈**：
   * **World Corner & Contact AO（輸出 `public/lightmaps/market_ao.webp`）**：每個紋素向法線半球發射 `32` 條餘弦加權分層射線（半徑 `2.4m`），精確烘焙牆腳、馬賽克柱底、檔口深處、冷氣風管背後的深邃接觸陰影，載入 Three.js `material.aoMap`（`channel = 1`）。
   * **2–3 次漫反射反彈 GI（輸出 `public/lightmaps/market_gi_lm.webp`）**：
     * **Bounce 0（面光源軟陰影）**：對全場 22 組真實面光源（Zone 2 三連電藍 TCL 屏幕陣、Zone 4 桃紅豬肉射燈、Zone 3 泰富藍紫餐牌與燒味琥珀保溫燈、Zone 6 青綠防爆籠燈／洗手間濁黃門縫／翠綠出口燈箱、Zone 1 升降台寶藍 LED 燈帶與走廊殘留吊燈）進行抖動軟陰影採樣；
     * **Bounce 1 – 3（色彩溢流 Color Bleeding）**：光線擊中紅黃馬賽克柱、原木砧板、潮濕米灰地磚與白瓷磚內牆後，按表面真實 Albedo 進行 **3 次漫反射能量傳遞**——徹底消滅「檔口內部死黑洞」，讓三連藍屏的冷電藍與鮮肉檔的暗桃紅自然漫射入相鄰走廊天花與檔口凹位，載入 Three.js `material.lightMap`（`channel = 1`）。
3. **跨階段動態相容**：當 `MarketDirector` 進入 Phase 1（走廊燈依次熄滅）、Phase 2（豬肉燈轉青綠）或 Phase 3（全場紅線緊急照明／最後一盞燈熄滅）時，平滑調變 `material.lightMapIntensity`（例如 Phase 3 壓低至 `0.18` 並由紅光接管），完美兼顧靜態 GI 質感與動態恐怖演出。

### 3.2 自訂 GLSL 地板「濕度水窪反射 Shader」（`src/shaders/WetFloorMaterial.ts`）

透過 `MeshStandardMaterial.onBeforeCompile` 注入自訂 GLSL 片段著色器（完整保留 Three.js ACES 色調映射、`FogExp2`、`lightMap`、`aoMap` 與動態光源，**零額外 RenderTarget Pass**）：

* **多頻率真實水窪分佈遮罩 `puddleMask(worldXZ)`**：結合收市沖地大面積積水低頻噪聲、20×20cm 磚心微凹積水與 7 條不鏽鋼排水渠周邊高濕度帶。
* **水膜物理光學修正**：
  * 多孔磚面吸水變深：`diffuseColor.rgb *= mix(1.0, 0.56, puddleMask)`；
  * 水面張力撫平磚縫凹凸：`normal = normalize(mix(normal, vec3(0.0, 1.0, 0.0) + microRipple, puddleMask * 0.88))`（機房低頻震動與洗手盆滴水處帶極微細水波紋）；
  * 鏡面低粗糙度與掠射角 Fresnel 增強：`roughnessFactor = mix(roughnessFactor, 0.035, puddleMask)`。
* **解析式面光源拉長倒影（Analytic Area-Emitter Puddle Reflection）**：在 Shader 內傳入最近 `8` 組矩形發光體 Uniform（三連藍屏 TCL、桃紅肉燈、青綠籠燈、洗手間暗黃門縫、翠綠出口牌、商戶霓虹招牌），沿視線反射向量 `reflect(-V, N)` 計算濕地掠射拉長彩色高光，重現 Target Render 02 / 06 / 09 / 10 的電影級潮濕地面倒影！

### 3.3 實時手電筒「1-Bounce 漫反射補光」＋柔和體積光錐（Volumetric Light Cones）

1. **手電筒實時 1-Bounce GI 補光（`src/controls/PlayerController.ts`）**：
   * 利用現有 `world.collider`（`three-mesh-bvh`）每幀沿鏡頭中心發射 1 條高速射線（耗時 `< 0.02ms`，距離 `<= 9.5m`）；
   * 於命中點沿表面法線退後 `0.38m` 處放置 1 盞柔和廣角次級 `THREE.PointLight`（`bounceLight`），自動混合命中區域材質色調（如照向紅馬賽克柱反彈暖紅漫射光、照向青綠鐵閘反彈冷青微光），消除單一聚光燈邊緣死黑切割感。
   * **嚴守動態光源預算**：`6` 盞微區池化 `PointLight` + `1` 盞手電筒 `SpotLight` + `1` 盞手電筒 1-Bounce `PointLight` = **總計嚴格 `8` 盞動態光源**（完全符合 `<= 8` 手機效能紅線）。
2. **柔和體積光錐與門縫光束 Mesh（`src/shaders/VolumetricConeMaterial.ts`）**：
   * 自訂雙面相加混合（`AdditiveBlending`, `depthWrite: false`）GLSL Shader，具備 **Fresnel 邊緣羽化**（`pow(abs(dot(N_view, V_view)), 1.85)`）、**軸向平方反比衰減**、**近鏡頭自動淡出**（防止穿過光錐時出現硬邊裁切）與微細潮濕空氣塵霧流動感。
   * 部署於：三連藍屏 TCL 下方冷藍光霧、鮮肉檔桃紅射燈光錐（Phase 2 自動同步轉為青綠 `#2DE1C2`）、Zone 6 青綠防爆籠燈冷霧、Zone 6 洗手間微掩門縫斜切過地面的**病態濁黃光束楔形體**，以及亮著的走廊吊燈。

---

## 4. 真實香港街市高細節 3D 幾何與 2.5D 有機血肉／燒味／鮮魚混合資產規格

全程維持 **零外部 `.glb` 重模型**，透過模組化 `BufferGeometry` 合併與 `InstancedMesh` 在 **`< 120 Draw Calls`** 預算內構建真實工業與街市細節（新增 `src/world/MarketPropsBuilder.ts` 與 `src/world/OrganicStockSystem.ts`）：

1. **三連商用電視機殼與吊頂支架組（Zone 2 中央 TCL ＆ Zone 1 入口三連屏）**：
   * 告別零厚度懸浮紙片！每部屏幕具備 `7.5cm` 厚啞黑工業機殼、`2.8cm` 階梯式立體前邊框、內凹發光液晶面板、背部 VESA 鋼製橫樑掛架、雙根 `Ø38mm` 黑鐵吊頂立柱（連天花法蘭盤螺絲座）及電源線管；Phase 2 黑白 CCTV 畫面精準嵌於內凹屏幕玻璃層。
2. **真工業防爆鐵絲籠吊燈（全場 9 盞，`InstancedMesh` 批次渲染）**：
   * 頂部鑄鋁吊環與散熱螺紋燈頭（青綠 `#00945C`／猩紅 `#B82838`／芥末黃 `#D4A138` 舊化金屬漆）＋法蘭壓圈＋**由 8 根 `Ø6mm` 彎曲圓柱鋼條與上下雙圓鋼環真實建模而成的防爆保護籠（零 `wireframe`）**＋內部半透明磨砂玻璃鐘罩與發光燈芯。
3. **真實開放式香港街市檔口內部結構（徹底消滅死黑方塊）**：
   * **內凹油漬白瓷磚後牆與側壁**：留出 `0.65m – 0.95m` 真實檔口景深，貼上 `wall_subway_grime_1k` 油漬磁磚並接受離線 3-Bounce GI 照明，牆面配置英式 13A 電掣盒、明裝水管與藍白／橙紅街市背心膠袋束。
   * **斜面拉絲不鏽鋼陳列檯、沖孔濾水魚檯與去水暗溝**：前傾 `8°` 拉絲不鏽鋼檯面（`metal_stainless_1k`，濕貨魚檔區採用圓孔沖孔濾水鋼板子紋理）、防滴水捲邊前唇、檯底不鏽鋼儲物櫃門鉸，以及沿走廊邊緣微微內凹的立體不鏽鋼格柵排水溝槽。
   * **微區專屬寫實 3D 硬件部件**：
     * *凍肉／菜檔（Zone 2）*：`明富凍肉` 橡木冷櫃門立體凸出鉻金屬冷庫壓扣鎖柄、鉸鏈與散熱百葉窗；檔口後門懸掛**半透明重疊式 PVC 凍房防冷氣膠簾**（`MeshPhysicalMaterial` 凝露質感）。
     * *燒味／熟食（Zone 3）*：鋁合金邊框凝霧透明燒味玻璃櫃、上下雙層不鏽鋼掛肉橫桿與密集 S 鉤、底部長方不鏽鋼淺托盤陣、櫃內暖琥珀保溫燈罩、`M102` 螺旋鋁製抽氣風管與配電箱、立體五格獨立邊框頂部燈箱。
     * *鮮肉與冰鮮魚濕貨區（Zone 4）*：雙層不鏽鋼掛肉龍門橫桿＋檯前低掛桿、桃紅陶瓷罩豬肉射燈、厚圓木砧板與**立體建模平放於砧板上的中式寬刃不鏽鋼斬骨刀**、立體斜面金屬盤電子磅（配發光綠字 LED）、白色發泡膠碎冰淺盤、淺口橢圓不鏽鋼魚碟、染漬發泡膠手寫價目插牌，以及緊貼南牆的角鐵支架白陶瓷洗手盆＋鵝頸龍頭＋PVC S 型去水喉。
     * *機房與逃生門（Zone 6）*：帶內凹直身夾絲玻璃觀察窗之重型雙扇防煙灰鋼門、液壓閉門器、不鏽鋼防慌推桿鎖（Panic Bar）、紅綠狀態磁卡讀卡器、明裝白色 PVC 電線喉管與鋁框亞加力背光 `緊急出口 EXIT` 燈箱。
4. **Phase 3 貼地半透明暗紅反光逃生指示貼紙（`src/game/anomalies.ts`）**：
   * 取代原本浮空鮮紅卡通箭咀；改用緊貼地面（`y = 0.003m` + `polygonOffset`）之 `MeshStandardMaterial` 磨損工業反光地貼（帶刮痕破邊 Alpha 遮罩、暗紅反光微稜鏡紋理 `#8E111B`、低粗糙度承接濕地高光與柔和呼吸微光）。
5. **【核心鎖定】真 3D 結構 ＋ 2.5D 透明去背濕亮有機食材系統（`src/world/OrganicStockSystem.ts`）**：
   * **嚴格分工**：掛肉橫桿、不鏽鋼 S 鐵鉤、中式斬骨刀、斜檯、長方燒味鐵盤、橢圓魚碟、白色發泡膠碎冰底座與透明玻璃櫃一律使用**真實 3D `BufferGeometry` 建模**；所有複雜有機血肉與食材則統一採用 **`organic_stock_cutouts_1k` 高解析度透明去背 PNG/WebP 圖集**！
   * **2.5D 立體防扁平幾何（Curved / Crossed Alpha-Cutout Cards）**：
     * 懸掛類（**生排骨扇、五花豬肉條、深紫褐豬肝／豬心內臟串、油潤暗琥珀燒鵝／燒鴨、薑黃白切雞、彎月形脆皮燒肉腩、紅腸串**）採用**雙面微曲弧面（`Arced Quad, camber = 0.14`）或 `65°` 非對稱雙交叉曲面**，並附帶圓潤體積法線貼圖（`normalMap`）與極低粗糙度濕潤反光參數（**`roughness: 0.12 – 0.22`**、`alphaTest: 0.38`、`DoubleSide`），任何側面視角均具厚實油水與肉質立體高光，絕不穿幫成扁紙片。
     * 檯面陳列類（**碎冰盤上嘴巴微張圓睜死魚眼朝上凝視的黑青大魚頭陣、尾鰭懸出沖孔鋼檯邊緣露出暗紅脊骨切面的齊口鮮魚尾段、橢圓鐵碟粉紅魚柳、燒味底盤斬件**）採用立體斜置微拱 Alpha-Cutout 面片嵌入 3D 碎冰層或垂出 3D 鋼檯前唇（魚眼局部 `roughness: 0.05`，手電筒照射時閃出陰冷濕眼反光）。
   * **冷氣風頂點微擺動畫（Top-Pinned Pendulum Vertex Shader）**：透過 `onBeforeCompile` 將頂部掛鉤接點（`uv.y = 1.0`）完全鎖定於 3D 不鏽鋼 S 鉤尖端，下方肉身按 `pow(1.0 - uv.y, 1.6) * sin(uTime * freq + instancePhase) * uSwayAmp` 作極輕微冷氣氣流擺動（常態振幅 `3–5 mm`，陰森自然）。
6. **【核心鎖定】低飽和暗紅／鐵鏽色濕漬與滷水凝油 Decals（`src/world/ButcherDecalBuilder.ts`）**：
   * 拒絕廉價高飽和鮮紅血漿！採用低飽和度**暗紅褐／氧化鐵鏽色半透明濕漬貼圖（`#4A0E14` ～ `#5E191E`）**與燒味區**冷卻暗琥珀滷水凝油漬（`#3D220E`）**，以 `polygonOffset` 緊貼疊加於：
     1. Zone 4 厚圓木砧板頂面刀痕區與斬骨刀刃下方；
     2. 斜面不鏽鋼肉檯與圓孔沖孔魚檯前緣滴水唇、嵌入式小洗手盆內沿；
     3. 鮮肉檔與魚檯下方不鏽鋼地面排水格柵（Drain Grate）兩側及相鄰潮濕格仔地磚通道。
   * 設定極低粗糙度水膜（**`roughness: 0.06 – 0.14`**，`transparent: true`，`depthWrite: false`），在平時近乎融入陰暗污漬，但當桃紅豬肉射燈或玩家手電筒以掠射角斜照掃過時，瞬間浮現冰冷刺眼的濕潤鏡面反光！
7. **【核心鎖定】Phase 2 心理恐怖異變連動 Hook（`MarketDirector` ↔ `OrganicStockSystem`）**：
   * 在不改動 `MarketDirector` 原有狀態機測試的前提下，將 `cleaver_chop_heard`（經過 `友誠興` 右耳突聞斬骨刀剁落木砧板聲）與 `pork_lamps_turned_teal` 事件直接綁定至以下兩個即時 Shader Uniform Hook：
     1. **懸掛肉串餘震擺動（`uMeatSwayMultiplier`）**：觸發斬骨刀聲瞬間，`友誠興` 橫桿上懸掛的生排骨與豬肝內臟擺動倍率由常態 `1.0×` 躍升至 **`3.8×`**（彷彿剛被人猛力碰過掛架），並在玩家轉身凝視的 `14 秒` 內緩慢衰減至不安的 `1.65×` 非同步微晃；
     2. **濕漬斜照鏡面反差強化（`uResidueSpecularBoost`）**：同步將木砧板、斬骨刀邊與腳下排水渠暗紅濕漬 Decal 的有效粗糙度壓低至 `0.04` 並提升法線微反差 `1.85×`，令玩家轉身用手電筒斜照砧板與地面鐵渠時，濕漬閃出異常新鮮、未乾透的高反差冷冽鏡面高光（與文字線索「砧板看似抹過但餘溫與濕光未散」形成強烈心理壓迫）。

---

## 5. 遊戲邏輯零破壞與自動化驗收門檻（Non-Regression & CI Gates）

本視覺大翻身**嚴格鎖定在渲染、資產、幾何與 Shader 層**，以下核心系統與測試門檻必須 **100% 無損通過**：

1. **零邏輯破壞保證**：
   * `src/data/mcp-fresh-map.json` 所有外框碰撞邊界（`bounds`）、玩家出生點、9 個互動節點座標與 `BVHCollisionWorld` 可行走拓撲維持 100% 相容；
   * `src/game/marketDirector.ts` 4 階段確定性心理異變（Phase 0 → Phase 1 地圖背叛與 `M102` 背對落閘 → Phase 2 三連屏黑白俯視 CCTV、右耳斬骨刀、豬肉燈轉青綠、`日豐豆品` 雨衣黑影凝視凍結 → Phase 3 `管理處` 鑰匙卡、紅線逃生、延遲 0.35s 水靴聲、回頭熄滅最後一盞燈 → Phase 4 寶琳清晨通關）零修改破壞；
   * `src/controls/PlayerController.ts` & `src/ui/HUDManager.ts` 真・直向手機優先（`100vw × 100dvh`、動態 FOV `68° → 82°–86°`、拇指搖桿與右下 2×2 圓掣）＋桌面雙棲操控 100% 保留；
   * `src/game/audioEngine.ts` 純 Web Audio HRTF 3D 空間聲學與防破音 Limiter 100% 保留。
2. **五大硬性 CI 與實機視覺驗收門檻**：
   * `npx tsc --noEmit`：**0 Errors**；
   * `npm test`（Vitest）：原有 13 項測試 ＋ 新增 **Hard Bans 靜態與幾何無穿模／無 `wireframe: true`／無 `illustrated_ceiling`／PBR 貼圖與 Lightmap 完整性測試** 全數 PASS；
   * `npm run build`：打包成功且 `du -sb dist` **嚴格 `< 12,582,912` bytes（`< 12 MB`）**；
   * **效能實測**：`window.__MCP_DEBUG__.getSnapshot()` 在全場 6 大微區任一視角下 **`drawCalls < 120`**、`activePointLights <= 8`（含手電筒 bounce light）；
   * **實機直向手機（`390×844`）多視角截圖對標**：於無頭瀏覽器實機渲染全部 6 大微區與 Phase 3 紅線逃生畫面，逐張與 `docs/target-renders/01..10.webp` 對照確認畫質達標。
