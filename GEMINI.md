# 開発ルール・ガイドライン（GEMINI.md）

本リポジトリにおける 3D ゲーム開発の厳守事項および最適化方針を以下に定める。

---

## 1. 最優先事項

- **実写に近いグラフィックリアリティ**と、**iPad Air 第5世代（Apple M1 / 8GB RAM）での実プレイ可能性**を両立すること。
- 見た目だけの高負荷実装や、軽量化のための安易な簡略化（箱モデル化・ローポリ化）のどちらも避け、現実的なアセット選定と描画最適化によって品質とフレームレートを両立する。

---

## 2. 箱モデル・低品質代用の禁止

プレイヤーの視界に入る完成オブジェクトとして、以下の表現・代用品を使用することを禁止する。

- 単純な直方体による建物
- 箱に車輪をつけただけの車
- 球体やカプセルを組み合わせた人間
- 平面画像を貼っただけの動物
- ローポリ調・マインクラフト調・アニメ調の表現

> **例外**: 当たり判定（コリジョン）、物理演算用プロキシ、開発時のデバッグ表示用途に限り、単純形状の使用を許可する。

---

## 3. 誠実な報告と検証ランク（状態A〜E）

すべての機能・アセット・実装項目について、以下の検証ランク（状態A〜E）を明確に区別して報告すること。未検証の項目を「完成済み」「動作確認済み」と報告してはならない。

| ランク | 状態 | 定義 |
| :---: | :--- | :--- |
| **状態A** | 検索成功 | 条件に合う素材・手段・仕様を発見した段階 |
| **状態B** | 取得成功 | ファイルのダウンロード・生成・配置・変換が完了した段階 |
| **状態C** | ゲーム内表示成功 | レンダリング画面上でモデル・テクスチャ・UI等が正しく描画されることを確認した段階 |
| **状態D** | 動作/アニメーション成功 | 操作・移動・アニメーション再生・遷移・物理挙動等が意図通り動作することを確認した段階 |
| **状態E** | 実機検証完了 | ターゲット実機（iPad Air 第5世代 / M1）上でプレイ可能かつ性能要件を満たすことを確認した段階 |

---

## 4. M1 iPad Air（第5世代 / 8GB RAM）最適化基準

- **描画 API**: WebGL2 を基本とする。
- **目標フレームレート**: 30FPS 安定動作を必達目標とし、余裕があれば 60FPS を目指す。
- **描画解像度（DPR）**: 標準 `1.0` とし、負荷に応じて `0.75 〜 1.25` の範囲で動的調整を行う。
- **テクスチャ解像度**: 通常素材は `1024px` 以下、重要素材（プレイヤー・主要オブジェクト等）は最大 `2048px` までとする。
- **シャドウ**: リアルタイムシャドウマップは `1024px` とする。
- **ライティング / 環境光**: 軽量な HDRI を使用する。
- **ポストプロセス**: SSR・SSAO・被写界深度（DoF）は初期状態で無効とする。
- **3エリア横断 PBR 質感・色調統一（PHASE 5-G4a 基準）**: 非金属 GLB の `metalness` 正規化・建物/路面 `roughness` 適正化・`envMapIntensity`（`0.75〜0.90` 目安）統一は必ず天候システム登録（`WeatherController`）より前に完了させ、手続き型 PBR テクスチャ（`256px〜512px`）は `src/world/sharedPbrTextures.ts` で複数マテリアル間共有とし、`castShadow` および不要なドローコールを増やさない。
- **ベイク接地影＆路面・歩道ディテール（PHASE 5-G4b 基準）**: 接地影（AOデカール）・L字側溝＋グレーチング・日本式マンホール・黄色点字ブロックはすべて `src/world/groundDetails.ts` の純粋な視覚レイヤー（コライダーなし・`castShadow = false`）として `InstancedMesh` バッチ化（計 6 DC 以下・追加 VRAM 2MB 以下・128px〜512px 手続き型テクスチャ共有）し、`polygonOffset` と既存路面/道路標示と干渉しない Y 階層設計で Z ファイティングを防止する。AO デカールは `MeshBasicMaterial`（`depthWrite: false`, `transparent: true`）かつ昼/夕/夜・雨天連動の控えめな透過度で黒潰れ・白浮きを防ぐ。
- **道路インフラ PBR ＆ シルエット最適化（PHASE 5-G4c 基準）**: 街灯（38基）・交差点信号機（4基12灯器）・W型波型ガードレール（131ラン）・実形状道路標識（32基）・店舗看板（10基）は、`src/world/sharedPbrTextures.ts` の共有 512px 亜鉛メッキ鋼/塗装金属 PBR および 512px W型波型ガードレール PBR と `src/world/infraGeometry.ts` の共通ジオメトリ／`InstancedMesh` バッチ化を適用し、`castShadow = false`・既存 OBB コライダー・信号制御・夜間発光・5-G4b 接地影を完全維持しつつドローコールを大幅削減する（追加 VRAM 正味 3MB 以下）。
- **駅前ロータリー＆公園 主要構造物リアル化（PHASE 5-G4d 基準）**: 中央駅エントランスキャノピー・時計塔・バスシェルター2基・グローブ灯14基・公園外周柵8区間・ボラード20本は `src/world/plazaParkStructures.ts` に集約し、`LatheGeometry` 造形＋256〜512px 手続き型 `CanvasTexture`（コンコース奥行きガラス/夜間 `emissiveMap`・時刻表アトラス・ヘアライン金属）と 5-G4a/5-G4c 共有 PBR を再利用、`InstancedMesh`／`mergeSimpleGeometries` で統合する。`castShadow` 追加 0・既存 OBB コライダー ID/寸法/座標・動線・5-G4b 接地影を完全維持し、夜間発光は `setNightFactor` 連動とする（追加 VRAM 正味 3MB 以下）。
- **日本らしい生活感小物＆商店街和紙提灯（PHASE 5-G4e 基準）**: エアコン室外機（28台）・自販機横リサイクルボックス（13基）・さくら中央公園遊歩道の石材見切り縁石（32区間/236ブロック）は `src/world/livingStreetProps.ts` へ集約し、512px 共有アトラス 1 枚＋5-G4a/5-G4c 共有 PBR 再利用で `InstancedMesh` 3 DC 化する（コライダー追加 0・`castShadow` 追加 0・建物/自販機実測フットプリント自動同期）。東側日本商店街の提灯 18 基（`src/world/eastJapanStreet.ts`）は上下黒口金＋蛇腹リブの `LatheGeometry` ＆ 256px 和紙 `CanvasTexture`（`map`/`emissiveMap` 共用）で既存 2 DC `InstancedMesh` と `setNightFactor` 夜間発光を維持する（合計追加 +3 DC・追加 VRAM 約 1.67MB 以下）。
- **夜間ビル窓発光・丸い星空・外周地面クリーン化（PHASE 5-FIX4a 基準）**: 遠景スカイライン（`src/world/g2GlbEnhancements.ts`）および東側日本商店街建物（`src/world/eastJapanStreet.ts`）の夜間発光には `src/world/sharedPbrTextures.ts` の共有 512px 窓専用エミッシブマスク（`buildingWindowEmissiveMap`：外壁完全黒・窓のみ温白/淡黄/淡青白/消灯ランダム）を適用し、外壁全体の発光を禁止する（既存市街地 `cityBuilder.ts` は窓枠を除外しガラスのみ発光）。夜空の星（`src/world/timeOfDay.ts`）は四角ブロックのシェーダ格子を廃止し、64px 放射状円形グラデーション＋中心輝点の `THREE.Points`（昼/曇天時は非表示 0 DC・晴天夜間のみ +1 DC）を使用する。外周基礎地面（`src/world/expandedWorld.ts`）はぼやけた低周波緑パッチ（`mossTint`）を廃止し、6m 周期のニュートラルな風化コンクリート＋細粒砕石テクスチャへ統一する（`castShadow` 追加 0・コライダー変更 0）。
- **住宅敷地床・外階段スロープ＆ポール間通行（PHASE 5-FIX4b 基準）**: 住宅・店舗 GLB の敷地床・玄関ポーチ・外階段の接地は毎フレームの重いメッシュ `Raycaster` を禁止し、ロード時に実測座標から自動変換登録する `CollisionWorld.upsertWalkableSurface`（軽量 OBB 水平床／線形スロープ、`allowVehicle` フィルタ＋`vehicleOnly` 階段進入ガード対応）で O(1) 近傍評価する（`PlayerController` `STEP_OFFSET = 0.36m` で下り階段の段差吸収を整合）。横バーのないボラード列（駅前ロータリー 20 本：`plazaParkStructures.ts`）や 2 本脚ファサード看板（4 基 8 脚：`japaneseProps.ts`）は横長 1 枚 OBB で塞がずポール 1 本ごとの実寸径 OBB（半径 `0.13〜0.19m` 目安）へ分割し、連続 W 型ガードレール・公園外周柵のみ連続 OBB を維持する（ドローコール増減 0・`castShadow` 追加 0・テクスチャ/VRAM 追加 0）。
- **雨天リアリティ総合強化（PHASE 5-F3a 基準）**: 歩行者 NPC の雨天反応は個体 ID 固定で 3 タイプ混在（傘 50%：`LatheGeometry` 8 本骨ドーム＋柄 `InstancedMesh` 2 DC・ビニール半透明/布不透明 1 DC 統合、カッパ 20〜25%：胴体＋頭追従フード `InstancedMesh` 2 DC、傘なし急ぎ足 25〜30%：1.2〜1.3 倍速＋前傾/頭かばい＋濡れ光沢）とし、`src/pedestrians/pedestrianRainGear.ts` に集約する。プレイヤー濡れ（`src/player/playerWetness.ts`）は屋根下 O(1) 判定（`src/world/rainShelter.ts`）および四輪車内乾燥に対応し、`Boy01_Body_MAT1` への `onBeforeCompile` 部位別濡れ（0 DC 追加）＋ 28 粒固定滴下パーティクル（`THREE.Points` 1 DC）で表現する。地面の水たまり（`src/world/rainPuddles.ts`）は 5-F1 共有 512px シームレス水法線＋512px 4 種有機的シルエットアトラス＋GPU 2 層雨粒波紋シェーダで 36 箇所を `InstancedMesh` 1 DC 化し、160 粒固定足元/タイヤ水しぶき（`THREE.Points` 1 DC）と手続き型水はね音（`SoundManager.playFootPuddleSplash` / `playTirePuddleSplash`）を連動する。すべての雨具・水たまり・水しぶきは当たり判定 0・`castShadow = false`・晴/曇/霧時は `visible = false`（+0 DC）かつキャッシュ済み元 PBR 質感へ完全復元する（雨天最大 +7〜8 DC・追加 VRAM ミップ込み約 3.02 MB 以下）。
- **自転車のリアル乗車アクション（PHASE 5-F3b 基準）**: レトロ自転車 GLB（`retro__bike_opt.glb`）の `Bicycle_Frame_Body` 内に独立メッシュ島として存在する左右クランクアーム・チェーンリング＆歯・左右ペダル本体＆スピンドルをロード時 Union-Find 分離（`src/vehicle/vehicleModel.ts`：元共有マテリアル再利用・`castShadow = false`・追加テクスチャ/VRAM 0・1台あたり +3 DC）し、ボトムブラケット軸 `(0, 0.254, -0.0785)` 周りのクランク回転および左右ペダル水平逆回転（初期水平補正 `+0.637 rad`）を実装する。ライダー（`player.glb`）制御は専用ゼロアロケーションモジュール `src/player/bicycleRiderPose.ts` へ集約し、`AnimationMixer.update()` 直後に 2関節解析 IK（両脚→ペダル/地面、両腕→ステアリング連動ハンドルグリップ、上体・腰のペダリング微動・視線追従）を適用する。アクセル前進は車速比例ペダリング、アクセルオフ惰性走行はフリーホイール静止、停止・極低速時は左足接地（`Y=0` 厳密一致＋微小左傾き `-6°`）＆右足ペダル待機、後退時は逆こぎ禁止の両足地面蹴り姿勢とし、降車時は `reset()` ＋ `AnimationMixer.update(0)` で全83ボーンを徒歩状態へ100%即時復元する。
- **さくら中央公園 遊具の空間領域ベース再統合（PHASE 5-F3c-1 基準）**: `public/assets/props/park_facility_asset.glb` は元 GLB を破壊せず、ランタイム側（`src/world/parkPlaygroundBuilder.ts`）でノード名プレフィックス機械分割を廃止し、GLB ワールド cm 空間での 0.5cm 空間溶接 Union-Find 連結島＋空間領域分類により **4遊具ユニット（バスケットブランコ・お城型複合すべり台・大型コンクリートすべり台・スプリング木馬3基）＋東屋2基** へ完全再統合し、孤立ランプ（`Lamp_light_0` 及び `(X≈290, Z≈-512)` 支柱/フード）と微小浮遊破片を除外する。バスケットブランコは横梁クランプ＆可動 `swingPivot`（`PHASE 5-F3c-2` 直接駆動対応）で宙浮きを解消し、すべり台2種の階段底面浮き（`slider_2_concrete.1_0` の `+10.1cm` 浮き等）および最上段→踊り場隙間は既存 GLB マテリアル／共有 PBR 再利用（追加テクスチャ・VRAM 0MB、`castShadow = false`）の軽量補修パーツで厳密接地・接続する。単一配置定義 `PARK_FACILITY_PLACEMENTS` により OBB コライダー・`groundDetails.ts` の 5-G4b 接地影 AO（`updateParkFacilityAo` 実測同期）・`vegetationSystem.ts` 芝生草除外範囲・`ParkPlaygroundAnchor[]` を完全同期する。
- **さくら中央公園 遊具の操作アクション（PHASE 5-F3c-2 基準）**: `ParkPlaygroundPlaySystem`（`src/gameplay/parkPlaygroundPlay.ts`）およびゼロアロケーション 2関節解析 IK `PlaygroundPoseController`（`src/player/playgroundPose.ts`）により、バスケットブランコ（振り子物理＋スティック/「こぐ！」連動の脚伸ばし＆上体傾け）、すべり台2種（`RunningUpStairs` ルート高さ安定化による階段登り→踊り場→S字プロファイル滑走＆加速→着地自動復帰）、スプリング木馬3基（個別 `SpringRiderPivot_0..2` 分離による1基単体のばね揺れ＆左右スウェイ）を実装する。車両乗車中・ベンチ休憩中・逮捕連行シネマティック中・空中ジャンプ中は誤発動を完全排他し、終了時は `playgroundPose.reset()` ＋ `AnimationMixer.update(0)` ＋ OBB クリアランス接地で徒歩状態へ100%即時復帰、遊具側の揺れも降車後の減衰振動で自然に静止状態へ戻す（`castShadow` 追加 0・追加テクスチャ/VRAM 0MB・毎フレーム GC 確保 0・手続き型 Web Audio 効果音のみ）。
- **さくら中央公園 遊具アクション精密修正（PHASE 5-F3c-FIX1 基準）**: ブランコ（`g2_park_swing_nw`）はロード時1回だけ可動ロープ実メッシュ（`swing_D_metal_0`）を水平スライス＋クラスタ分離して V字2本ロープでも空中平均を取らず実ロープ軸上の左右把持点（目標 `Y≈0.67m`）＆上向きロープ軸をキャッシュし、毎フレーム `swingPivot.matrixWorld` → `player.root.matrixWorld^-1` ゼロアロケーション変換＋掌中心オフセット `(0, +0.068, +0.022)` 逆算＋肘ポール `(±0.62, -0.74, -0.26)`＋全30指ボーン握り込み＋上体後傾自動制限を適用する（降車時は指ボーン含む全ボーンを `reset()` で完全復元）。すべり台2基（`g2_park_castle_nw`・`g2_park_slider_ne`）はロード時1回のみ実メッシュ三角形から16分割踏面回帰・水平床ヒストグラム（屋根/手すり除外）・斜面ベッド（`0.42<=ny<=0.94`・XZ AABB隙間レーン分離・側壁除外）の中央表面Y＆実傾斜角 `slopeRad` をキャッシュし、階段方向とシュート方向を独立照合して逆走を根絶、発動トリガーを階段入口手前の OBB 外地上（`stairTriggerWorld`＋階段側半空間判定）へ限定し、連続7段階遷移（`slide_approach → slide_climb → slide_prepare[1.2m/s自然歩行] → slide_sit_down[0.35s全身ボーン補間] → slide_ready → slide_down[hipsY=0.105/ankleY=0.098/solePitch=-1.25密着滑走] → slide_land`）を実行する（ドローコール増減 0・`castShadow` 追加 0・追加 VRAM 0MB・毎フレーム GC 確保 0）。
- **骨格ボーン制御の共通バグ根治（PHASE 5-FIX5a 基準）**: Three.js `GLTFLoader` が `PropertyBinding.sanitizeNodeName` でノード名からコロン（`:`）等を除去する（例: `mixamorig:Hips` → `mixamorigHips`）ため、プレイヤー骨格検索でコロン付き固定文字列による `getObjectByName` の直接使用を禁止し、`src/player/playerModel.ts` の `createNormalizedBoneLookup`（コロン・アンダースコア・ハイフン・ドット・空白・大文字小文字を無視する正規化検索＋`SkinnedMesh.skeleton.bones` 登録）へ統一する。必須コアボーン（腰・両脚・両腕）と任意ボーン（背骨・首・頭・鎖骨・手首・足首・つま先・指30本）を分離し任意ボーン欠損で全身 IK がスキップされない構造とし、全手続き型ポーズ書き込み直後に `player.root.updateMatrixWorld(true)` を実行する。ブランコ把持は未取得・異常値・リーチ超過時もロープ軸スライド安全フォールバックで両手握りを保証し、画面左下最隅に非干渉の極小ビルド表示（`BUILD: 5-FIX5a`）を配置する（ドローコール増減 0・`castShadow` 追加 0・追加 VRAM 0MB・毎フレーム GC 確保 0）。
- **滑り台2基のルート・進行方向・すり抜け・ワープ完全修正（PHASE 5-FIX5b 基準）**: 大型コンクリートすべり台（`g2_park_slider_ne`）は奥側ジャングルジム＆カーブはしご（`Z > +120`）と左細シュート（`X < 500`）を滑走対象から完全除外し、「中央階段（`slider_2_concrete.1_0`, `+Z`登り）→ 頂上踊り場（`Z≈-40..+20`）右回りUターン歩行ウェイポイント列 → 右幅広シュート（`slider_2_gray_0`, `X∈[503,704], Z∈[-336,-85]`, `-Z`滑降）」へ確定する。お城型複合すべり台（`g2_park_castle_nw`）はシュート優先解析・多島クラスタリング階段検出・X/Z両軸面積加重踏面回帰（`analyzeStairProfileCm`）により幅広3段ステップや分離踏板でも昇降軸・向きを誤判定せず、両滑り台とも `updateMatrixWorld(true)` 後の `unitNode.localToWorld`／`wrapper.worldToLocal` のみで実メッシュと 0mm 一致のワールド座標・方向を算出する。`ParkPlaygroundPlaySystem` は `PlayerController.update` と同一の `directionToPlayerYaw(dx, dz) = Math.atan2(dx, dz)` へ全フェーズを統一し、階段入口真正面 OBB 外側コリドー限定トリガー＋OBB非交差2区間アプローチ＋弧長 `1.2 m/s` 先読み旋回付き踊り場連続歩行（`landingWaypoints`）により、後ろ向き登り・踊り場ワープ・開始時すり抜けを完全解消し、画面左下ビルド表記を `BUILD: 5-FIX5b` とする（ドローコール増減 0・`castShadow` 追加 0・追加 VRAM 0MB・毎フレーム GC 確保 0）。
- **バスケットブランコ青いリング縁両手握り ＆ スプリング木馬分身バグ根治・中央サドル騎乗化（PHASE 5-FIX5c 基準）**: バスケットブランコ（`g2_park_swing_nw`）はロード時1回だけ青いリング実メッシュ（`swing_D_B_0`）からリング中心半径・チューブ断面高さ・前縁着座点（`seatCm`）・太もも横 `±0.26〜0.34m` の左右青いリング縁把持点（`leftRingGripLocalInPivot` / `rightRingGripLocalInPivot`）および接線方向を実測キャッシュし、毎フレーム `swingPivot.matrixWorld`→`player.root.matrixWorld^-1` ゼロアロケーション変換＋1.0×同一座面ピッチ＋掌中心逆算2関節IK（肘ポール `(±0.72,-0.25,-0.65)`）＋全30指ボーン握り込みで全振れ角 `±0.86 rad` にわたり両掌〜リング上面誤差 `0.000mm` を維持する。スプリング木馬（`g2_park_spring_ne`）は旧 `swing_D_white_0` 単体島 Voronoi 分割（頭・左右面分離による分身＆頭上着座の真因）を廃止し、クロス・マテリアル 4cm 3D ボクセル26近傍 Union-Find ＋ XZ 重なり統合（`gap <= 5cm`）により各木馬の全パーツ（頭・耳・首・胴体・鞍・持ち手・足置き・コイル上部）を重複ゼロで1つの `SpringRiderPivot_h` へ統合（静的側は地面土台・コイル下端のみ）。統合済み木馬全体から正面方向（最上部22%頭部重心）・中央凹みサドル座面（頭部を構造除外）・胴体半幅・左右ハンドル・足置きを実測し、2関節IK＋全30指握り込み（誤差 `0.000mm`）と木馬・プレイヤー同符号ロール連動・OBB外横降り安全復帰を実行し、画面左下ビルド表記を `BUILD: 5-FIX5c` とする（ドローコール増減 0 以下・`castShadow` 追加 0・追加 VRAM 0MB・毎フレーム GC 確保 0）。
- **リアル3D NPC（市民6素体＋警察SWAT）＆目的駆動型ライフAI（PHASE 5-NPC1 基準）**: `public/assets/characters/npc/` の Adobe Mixamo 7素体（市民6体：`claire`, `Ch09_nonPBR`, `Ch29_nonPBR`, `Ch01_nonPBR`, `Talking_On_Phone`, `Ch42_nonPBR`＋警察 `Swat`、すべて 512px 以下最適化済み・`mixamorig` 互換）を `SkeletonUtils.clone`（ジオメトリ・テクスチャ全個体共有）で運用する。軽量シミュレーション層（28住民常時更新・6ロール `commuter/shopper/park_visitor/caller/jogger/resident`・28ユニーク住民プロファイル・時間帯＆雨天連動）と 3D `SkinnedMesh` 描画プール（半径 56m 取得 / 64m 解放・最大同時表示 12体＋警察アクティブ時最大 2〜3体）を完全分離し、カメラフラスタム外は `AnimationMixer`／ボーン更新をスキップ、中距離（25m以遠）は2フレームに1回間引き更新する。全素体へ `createNormalizedBoneLookup` と `player.glb`（Idle/Walking/Running）＋`Talking_On_Phone` のワールド空間デルタリターゲット＋手続き型歩行フォールバックを適用し Tポーズ滑走を 0% とし、上書きボーン制御は必ず `AnimationMixer.update()` 直後＋`updateMatrixWorld(true)` で実行する。`castShadow` 追加 0（足元は共有 1 DC の 64px ベイク接地影 AO デカール）・毎フレーム GC 確保 0 とし、画面左下ビルド表記を `BUILD: 5-NPC1` とする。
- **新4車種（路線バス・観光バス・スーパーカー・クラシックカー）＆バスAI交通連携（PHASE 5-VEH1 基準）**: `public/assets/vehicles/` の新4車種は `src/vehicle/vehicleAssetCache.ts` の共有テンプレートキャッシュ（`SkeletonUtils.clone` 対応・運転車両はマテリアル複製＋Copy-on-Write 凹み保護で AI 車両とジオメトリ／テクスチャ 100% 共有）および `sanitizeVehicleMaterials`（`KHR_materials_transmission` 全シーン二重パス無効化・`RoAZ_5236` `depthWrite=true`）で運用する。スーパーカー（86,623 tris）・クラシックカー（79,324 tris）は街全体で各1台限定（AI量産禁止）、AI バスは超軽量 `city_bus`（5,561 tris）を大通り・外周幹線ループに限定して最大2台運行し、狭い住宅街への進入・スタックを防ぐ。全車両は `+Z` 正面・`minY = 0` 接地・独立車輪の真円補正＆初期ステア直進補正（Vairogs `-0.3837 rad`）・共有 128px ベイク接地影 AO デカール（`castShadow` 追加 0・約 0.08MB VRAM）を適用し、降車座標算出は実 `root.localToWorld` で車幅対応の安全位置へ配置、画面左下ビルド表記を `BUILD: 5-VEH1` とする。
- **リアルNPC姿勢・モーション根本修正＆障害物回避・生活行動AI強化（PHASE 5-NPC2 基準）**: `player.glb`（および `Talking_On_Phone.glb`）から全7 NPC 素体へのリターゲティングは、ライブ稼働モデル参照による Tポーズ／変な構え汚染を根絶するためロード直後に凍結保存した不変レストポーズスナップショット（`SourceRigRestSnapshot`）を必ず使用する。市民の日常待機 `Idle` には戦闘構えの `player.Idle` を使わず `StartWalking` 第0フレーム（自然な脱力直立姿勢）基準の4.0s呼吸ループ（`buildRelaxedIdleClipFromSource`）を適用し、`Sitting` 3.35..4.38s の往復ベンチ着座ループ（`buildBenchSitClipFromSource`）および `Talking_On_Phone` 10.5..34.0s 通話本編クリップ（`buildPhoneCallClipFromSource`）を共有する。ミキサー後の姿勢上書き（`applyPostMixerHumanoidOverlay`）は絶対オイラー角上書きを廃止し、実測ボーン長ベースのゼロアロケーション 2関節解析アーム IK（傘・スマホ・自販機ボタン・会話身振り・コーヒー）と現在姿勢からのキャラクター空間相対回転（首振り・頷き・お辞儀・前傾）に統一する。障害物での空歩きは衝突解決後の実測移動速度 `actualSpeed`（`< 0.15 m/s` で強制 `Idle`・`timeScale` 厳密比例）＋10mセル 2D 空間ハッシュグリッド（`src/pedestrians/pedestrianSpatialGrid.ts`：毎フレームレイキャスト 0・GC 確保 0）＋0.8s スタック検知迂回＋全 POI 自動安全スナップ（13基自販機正面・14脚ベンチ占有管理・3組2人立ち話 `chat_pair`）で構造的に根絶する（ドローコール増減 0・追加 VRAM 0MB・`castShadow` 追加 0・画面左下ビルド表記 `BUILD: 5-NPC2`）。
- **晴天直射日光コントラスト強化＆小雨モード追加・雨音チューニング（PHASE 5-WTH1 基準）**: 晴天昼間は `DirectionalLight`（`2.45`・`#fff6e5`・斜光 `(26,26,16)`）と `HemisphereLight`（`0.62`・空 `#a8d5ff` / 地面 `#787d85`）の明暗比 `3.95`＋時間帯×天候 `ACESFilmic` 露出カーブ（昼晴 `1.16`・夜 `1.00` 保護）＋晴天フォグ（`#c6e2fb` / `0.00165`）＋128px 太陽ディスク＆柔らかグロー `Sprite`（晴/夕のみ +1 DC・`castShadow = false`）で直射日光感を確保する。天候は `sunny / cloudy / drizzle（小雨: rainAmount=0.34）/ rain（本降り: 1.0）/ fog` の5段階とし、小雨は既存1 DC雨粒の `setDrawRange`（約38%）・穏やか落下・双方向水たまり/波紋速度・NPC傘50%/通常歩行50%で差別化する（新規雨粒DC 0）。雨音（`SoundManager.updateRainAudio`）は初期化時1回生成のローパス（屋外 `2.4〜2.95kHz` / 車内 `1.05kHz`）＋ハイシェルフ（`3.2kHz / -9.5dB`）＋極低速LFOうねりで高域耳障りを除去し、降車時は屋外音へ100%復帰、画面左下ビルド表記を `BUILD: 5-WTH1` とする。
- **全建物の外壁基準当たり判定統一＆日本らしい外構整備（PHASE 5-CITY1 基準）**: 全20棟の市街地・外周建物（`src/world/cityLayout.ts`）およびガソリンスタンド（`src/world/g2GlbEnhancements.ts`）の静的衝突判定は、手動回転式（`cosY`/`sinY`）を廃止し `updateMatrixWorld(true)` 後の実 `Object3D` 変換行列（`model.localToWorld`）から実外壁フットプリント基準（`localColliders`）へ統一し、庭・玄関アプローチ・敷地内駐車場はプレイヤー・NPC・車両が通行・進入できるよう開放する（既存ガードレールは全駐車場出入口で開口）。日本らしい敷地ベース舗装（土間コンクリート・砂利・芝生・敷石/商業タイル・アスファルト駐車場）および境界外構（CBブロック塀＋上段アルミ縦格子フェンス・刈り込み生垣・門柱・歩道ガードパイプ・駐車場白線/車止めブロック/ポール）は `src/world/cityLotExteriors.ts` へ集約し、全パーツを `InstancedMesh` 化（昼間 13 DC / 夜間 14 DC、`computeBoundingBox`/`computeBoundingSphere`＋`frustumCulled = true`、`castShadow = false`、256px 手続き型テクスチャ6枚＋5-G4a/5-G4c 共有法線・粗さ再利用で追加 VRAM 約 2.0MB、毎フレーム GC 確保 0）する。塀・フェンス・生垣・門柱・ガードパイプ・駐車場ポールは薄い静的 OBB を `CollisionWorld` へ登録して `PedestrianSpatialGrid` と自動同期し、舗装・白線・車止めは非衝突としてスタックを防止する。全21区画の軽量メタデータ（`CITY_LOT_RECORDS`）により次フェーズ（`5-CITY2` 街小物・`5-HOME1` 主人公の自宅＆ガレージ）の差し替え基盤を維持し、画面左下ビルド表記を `BUILD: 5-CITY1` とする。
- **日本のランドマーク＆街並み象徴アセット導入（PHASE 5-CITY2 基準）**: `src/world/japaneseLandmarks.ts` に遠景富士山（`mount_fuji_volcano_wide_area_model_-_japan.glb`：北西遠景 `(-680, -1380)` 1 DC・カメラ遠クリップ `far=2800`＆スカイドーム半径 `2400m`・`fog=false`＋時間帯×天候連動の高度別大気遠近法シェーダ）、大通り沿いコンビニ2店舗（`convenience_store.glb`：348ノードを反転面補正付きでマテリアル別静的結合し `InstancedMesh` 共有・前面駐車場＆ガードレール開口・夜間発光・実 `Object3D` 行列外壁 OBB）、売店2基（`convenience_store_stand.glb`）、赤い郵便ポスト8基（`japanese_red_post_box.glb`：1 DC）、桜の木18本（`japanese_cherry_tree_low-poly.glb`：7 DC・幹中心揃え・`alphaTest` 切り抜き・幹のみ極小 OBB）、石灯籠8基（`japanese_stone_lantern.glb`：4 DC・和紙火袋の夜間温発光）、東側静謐区画の日本寺院1棟（`japanese_temple.glb`：1 DC）＆参道鳥居1基（`japanese_set.glb` より鳥居のみ採用・左右柱個別 OBB で鳥居くぐり通行可能）を集約する。すべての導入 GLB は1回ロード共有・`castShadow = false`・`KHR_materials_transmission` 無効化・テクスチャ `1024px` 以下・毎フレーム GC 確保 0・ベイク接地影 AO（1 DC）を厳守し、画面左下ビルド表記を `BUILD: 5-CITY2` とする。
- **主人公の自宅（シームレス入室・ベッド休憩＆セーブ）＆マイガレージ（PHASE 5-HOME1 基準）**: 西住宅区画 `lot_nw_milestone`（`X∈[-52.4, -31.2], Z∈[-29.4, -12.2], baseY=0.12`、旧 `nw_milestone_house` 差し替え・西大通りガードレール `x=-53.5..-46.2` 開口＆南面ブロック塀の車路/玄関開口整合）へ、シームレス徒歩入室可能な現代和モダン1F居室＋ビルトイン車庫（`src/world/playerHomeBuilder.ts`：マテリアル別静的結合＋自動スライド玄関引戸＋自動開閉シャッター＋ベイクAO 1DC、計 26 DC・最大テクスチャ `512px`・追加 VRAM 約 1.88 MB・`castShadow = false`・実 `Object3D` 行列 `localToWorld` 薄い静的 OBB・玄関 `vehicleOnly` ガード・`rainShelter` 屋根下登録）を配置する。室内・ガレージ内では `ThirdPersonCamera.setIndoorConstraint` で距離自動引き寄せ＆天井貫通を防止する。ローカルセーブは `src/systems/saveSystem.ts`（キー `my3dgame.save.v1`・`version: 1`・`try/catch`＆型バリデーション）で時間帯（`morning/day/sunset/night`）・天候・起動時復帰場所（自宅玄関前/ベッド脇/中央交差点）・マイガレージ最大4スロット・コイン累計参照を永続化する。マイガレージ（`src/gameplay/homeGarageSystem.ts`）は乗用車・スーパーカー・クラシックカー・バイク・自転車に対応し、路線バス・観光バス等大型車両はシャッター閉鎖維持＆トースト案内でブロック、3D実体展示は常に現在選択中の1台のみ（他スロット車両は `VehicleController.setGarageStored(true)` で非表示・0 DC・コライダー除外し、1台限定車の重複増殖と VRAM 増加を完全防止）、画面左下ビルド表記を `BUILD: 5-HOME1` とする。
- **遊びのサイクル化：統合ミッション・報酬＆アンロック・カスタムペイント（PHASE 5-LOOP1 基準）**: `src/gameplay/missionLoopSystem.ts` にて配達3ルート（徒歩/自転車/バイク/車対応）・路線/観光バス運行2ルート（未乗車時は最寄りバス誘導＋バス停1.5秒停車乗降ゲージ）・既存タイムアタック報酬連携を厳密な1ミッション相互排他（いつでも中断可能）で統合する。3D目標ビーコンは初期化時1回生成の共有2メッシュ（稼働時 2 DC / 待機時 0 DC・`castShadow = false`・毎フレーム GC 確保/レイキャスト 0）を座標移動で再利用し、`Minimap.tsx` 目標ピン＆上部コンパクト進行バナーで誘導する。報酬ウォレットで購入可能な愛車カスタムペイント6色（`VehicleDamageVisualController.setCustomPaint` でボディ塗装マテリアルのみ安全着色・窓/タイヤ/ライト/単一アトラス車/バスを保護・`HomeGarageModal.tsx` 連携）、スペシャルホーン3種（イベント時のみワンショット Web Audio）、マイカー呼び出し特典（既存 `VehicleController` の安全道路移動のみで1台限定車の重複増殖を禁止）、シティランク5段階＆実績6種を実装し、旧 `my3dgame.save.v1` との完全後方互換（`progression?: MissionProgressRecord`）を保つ（新規外部GLB追加 0・追加 VRAM 0MB・画面左下ビルド表記 `BUILD: 5-LOOP1`）。
- **2階建て高級和モダン自宅差し替え＆2F階段・琉球畳実装（PHASE 5-HOME2 / 5-HOME2b 基準）**: 西住宅区画 `lot_nw_milestone`（基準原点 `[-41.8, 0.12, -20.8]`・回転なし）の仮手続き型自宅を `public/assets/buildings/player_home_luxury_v2.glb`（Poly Haven CC0 1.0 実写PBR素材＆家具・全テクスチャ `1024px` 以下・100,572 tris）へ差し替える。読み込み時に全メッシュ `castShadow = false` 強制・`KHR_materials_transmission` 無効化・ガラス（`Mat_GlassClear` / `Mat_GlassRail`）の安全標準PBR透過化＆軽量 `polygonOffset`・結合前 Z-fighting 分離（`preventCoplanarZFighting`：`Slab_2F_West` / `Slab_2F_NorthEast` の1F天井下面 `3.180m` を維持しつつ上面を `3.350m` へ縮小し 2F床下面 `3.390m` と `40mm`・2F床上面 `3.420m` と `70mm` 分離、`Roof_Main` `+15mm`、`Kitchen_Sink` `+6mm`、`Bed_LED_Under` `-4mm`）・階層グループ内マテリアル別静的結合（遠方時 ~21 DC）を適用し、`Home_Exterior` は常時表示、`Home_Interior_1F` / `Home_Interior_2F` は自宅中心から約 `28m` 以内のみ `visible = true`（遠方走行時は `0 DC`）とする。`Door_Entrance_Sliding` / `Door_Balcony_Sliding` の徒歩接近自動スライド開閉＆動的 OBB 連動、`Garage_Shutter` の上下ロールアップ開閉＆大型車ガードを維持。全歩行サーフェス（ガレージ床 `0.06`・玄関ポーチ `0.08/0.16`・玄関たたき `0.16`・1F LDK `0.32`・小上がり琉球畳 `0.50`・連続階段スロープ `0.32→3.42`・2F西/北東床 `3.42`・吹き抜け非床・2F南バルコニー `3.42`）と薄い静的 OBB は `root.updateMatrixWorld(true)` 後の `localToWorld` 基準で登録し、`CollisionWorld.getGroundHeightAtY`（ゼロアロケーション `surfY <= currentY + 0.58`）で重畳 1F/2F フロアを安全分離する。ベッド休憩・セーブ地点を 2F 主寝室ベッド前（ローカル `[-1.6, 3.42, -1.45]`・高さ差チェック付き）へ更新し、`ThirdPersonCamera.setIndoorConstraint` を 1F（`~3.15m`）・2F/吹き抜け（`~6.14m`）・ガレージ（`~3.02m`）へ滑らか対応させ、雨宿り範囲・ベイク接地影 AO（1 DC）・Poly Haven CC0 1.0 クレジットを同期し、画面左下ビルド表記を `BUILD: 5-HOME2b` とする（毎フレーム新規オブジェクト確保 0・レイキャスト 0・`castShadow` 追加 0）。
- **自宅 v3 差し替え＆生活ギミック実装（PHASE 5-HOME3 基準）**: 旧 `player_home_luxury_v2.glb` を削除し `public/assets/buildings/player_home_luxury_v3.glb`（106,198 tris・42画像すべて `1024px` 以下・Poly Haven CC0 1.0 全13件［テクスチャ5種＋モデル8種］・玄関/バルコニー引戸9cmアウトセット＆1F天井スラブ40mm分離組込済み）へ差し替える。階層別静的結合時は動的制御ノード（`TV_Screen_Dynamic`, `Genkan_Player_Shoes`, `Bath_Water_Surface`, 全ドア/シャッター）を厳密除外し、1F独立トイレ床（`y=0.332`）・2F洗面脱衣所床（`y=3.432`）・2Fホテル浴室床（`y=3.432`）の歩行サーフェス、階段入口の障害物除去、室内自動ヒンジ扉3枚（`Door_Toilet_1F` `+1.58 rad`、`Door_Washroom_2F` 洗濯機干渉ゼロの `-1.55 rad`、`Door_Bath_2F` `-1.58 rad`・動的OBB解除連動）を実 `localToWorld` 基準で登録する。玄関靴脱ぎは軽量座標判定（レイキャスト 0・`0.22〜0.26m` ヒステリシス）で `Genkan_Player_Shoes` 表示・室内ソフト足音（`SoundManager.updateFootsteps(..., isIndoorSoft)`）・クールダウン付き着脱SE＆トーストを連動する。生活ギミック（リビングTV `src/world/homeTvScreen.ts` 512×256 単一 `CanvasTexture` `flipY=false`・2fps更新のみ、キッチン＆2F洗面水道、冷蔵庫上扉 `+1.71 rad`、1Fトイレ洗浄、2F浴室お湯はり＆レインシャワー＆湯気4スプライト）は既存コンテキストボタン枠＆`E/F` へ競合なく統合し、水道・シャワー連続音は `SoundManager` 常設バス（毎フレーム新規ノード生成 0・28m以遠/停止/ミュート時 100% 無音復帰）で制御、画面左下ビルド表記を `BUILD: 5-HOME3` とする（`castShadow` 追加 0・毎フレーム GC 確保/レイキャスト 0）。

---

## 5. 操作 UI 方針

- **最優先**: iPad 横画面（ランドスケープ）向けタッチ操作 UI
  - **画面左側**: 移動用仮想スティック
  - **画面右側スワイプ**: カメラ回転
  - **画面右下**: アクションボタン（ジャンプ・乗車・インタラクト等）
- **併設**: PC ブラウザ検証・操作用にキーボード操作（`WASD` 移動等）およびマウス操作も併設する。

---

## 6. アセット・ライセンス管理

- 外部素材はすべて `public/assets/` 配下に用途別ディレクトリで整理する（例: `public/assets/characters/`, `public/assets/environments/`, `public/assets/vehicles/` 等）。
- 採用可能な素材は **CC0 / CC-BY / Mixamo** など、Public リポジトリで公開・再配布が可能なライセンスのものに限定する。
- **CC-BY 素材を追加した場合**は、必ず `README.md` の `## Credits / Assets License` セクションへ以下の4項目を自動追記すること。
  1. モデル名
  2. 配布元 URL
  3. 作者名
  4. リポジトリ内の格納パス

---

## 7. 作業効率化・クォータ節約

- 作業に関係する対象ファイルのみを読み書きし、不要な広範囲スキャンや冗長な書き換えを避ける。
- **同一エラーの修正は最大 2 回まで**とする。2 回試みて解決しない場合は無理に続行せず、その場で作業を停止し、原因と取り得る選択肢を簡潔に報告して判断を仰ぐこと。
- GitHubへの反映は通常の `git push` ではなく、`gh api`（GitHub REST API）経由で行うこと。
