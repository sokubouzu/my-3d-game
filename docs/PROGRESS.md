# 開発進捗記録（PROGRESS.md）

### 現在のステータス
- **完了済み作業ID**: `0-C` 〜 `PHASE 6-ISLAND3c`（`FIX-ISLAND3c-TS` 含む）に加え、**`PHASE 6-ISLAND3d`（大型歴史ミステリー『消えた黒潮号と、しおかぜじまの真実』第4弾・完結編：自宅テレビ『ベイサイド・イブニングニュース特別番組』・自宅リビング永久展示・竹芝＆元の街のニュース掲示・NPC祝福台詞）**
- **次回作業ID**: iPad Air 第5世代実機検証（`PHASE 6-ISLAND3a〜3d` 通し確認）
- **関連コミットID**: `PHASE 6-ISLAND3d`（本ブランチ `feat/island-3d-world-reaction` 参照）、`PHASE 6-ISLAND3c`（`93b8d96` / PR #43・#44）、`PHASE 6-ISLAND3b`（`e0b49c3` 統合済み）、`FIX-ISLAND3a-NPC`（`e4666b1`）、`FIX-ISLAND3a-TS`（`e38e862` / PR #39）、`PHASE 6-ISLAND3a`（`6e049a7` / PR #38）、`FIX-ISLAND2b-3`（`d44ccac` / PR #37）、`FIX-ISLAND2b-POLISH`（`1984e70` / PR #36）、`PHASE 6-ISLAND2b`（`490f602` / PR #35）、`PHASE 6-ISLAND2a-4`（`41bb6bf` / PR #34）、`FIX-ISLAND2a-SPRAY`（`4cbdba6` / PR #33）、`FIX-ISLAND2a-POLISH`（`6823dee` / PR #32）、`FIX-ISLAND2a-TS`（`7f26bec` / PR #31）、`PHASE 6-ISLAND2a`（`dd8ceee` / PR #30）、`PHASE 6-ISLAND1b`（PR #29）、`FIX-ISLAND1a-2`（PR #28）、`INFRA-QUALITY-GUARD`（`cf0f760` / PR #27）、`FIX-ISLAND1a`（`5f42d27` / PR #26）、`PHASE 6-ISLAND1a`（`334ba47` / PR #25）、`FIX-OCEAN1-POLISH2`（`9f35187` / PR #24）、`FIX-OCEAN1-POLISH`（`2b61ded` / PR #23）、`PHASE 6-BAYSIDE-OCEAN1`（`a630a85` / PR #21・#22）、`PHASE 6-BAYSIDE-LIFE1`（`6171bd6` / PR #20）、`PHASE 6-BAYSIDE-VISUAL`（`d40da76` / PR #19）、`FIX-BAYSIDE-QUALITY1`（`3afc0a5` / PR #18）、`PHASE 6-BAYSIDE2`（`32a30fd` / PR #17）、`PHASE 6-BAYSIDE1`（PR #16）

---

## 作業履歴

### 作業ID: PHASE 6-ISLAND3d（大型歴史ミステリー第4弾・完結編：自宅テレビ特番・リビング永久展示・竹芝＆元の街のニュース掲示・NPC祝福台詞）
- **変更・追加ファイル**:
  - 純粋ロジック（新設）：`src/gameplay/kuroshioWorldReactionLogic.ts`
  - 3D 展示・掲示（新設）：`src/world/homeKuroshioDisplay.ts`、`src/world/kuroshioWorldDisplays.ts`
  - UI（新設）：`src/ui/KuroshioTvNewsModal.tsx`
  - 更新：`src/gameplay/kuroshioMysteryLogic.ts`、`src/data/npcDialogues.ts`、`src/world/homeTvScreen.ts`、`src/world/playerHomeBuilder.ts`、`src/gameplay/homeGarageSystem.ts`、`src/world/takeshibaAreaBuilder.ts`、`src/audio/soundManager.ts`、`src/ui/KuroshioEventModal.tsx`、`src/ui/TouchControls.tsx`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装要点**:
  1. **自宅テレビ特別番組『ベイサイド・イブニングニュース』（`src/ui/KuroshioTvNewsModal.tsx`）**:
     - 未クリア時は通常地域ニュース＋「しおかぜじまの150年前の『くろしおごう』のうわさ」伏線放送（2カット）。
     - クリア後（`stage === 'completed'`）は 4 カット構成の『緊急特別番組』（スタジオ速報 → 海賊の入り江現地リポート → 東京湾歴史博物館館長インタビュー → まとめ）をいつでも視聴可能。TV枠UI・`LIVE / 特番`バッジ・軽量 SVG 放送ステージ・流れるサブテロップ・号外連携・Web Audio ジングル SE（`SoundManager.playTvNewsJingle`）を実装。従来の3DテレビCh切替も維持。
  2. **自宅リビング永久展示（`src/world/homeKuroshioDisplay.ts`）**:
     - クリア後のみ `Home_Interior_1F` 配下に表示（28m 内装カリング連動）：1F 南壁手前 `(0.75, 0.32, 3.70)` に木目調台座＋真鍮銘板＋ガラスケース＋回転する『蒼海の羅針盤』、壁面 `Z=3.97m`（壁面から 3cm 以上離隔）に額装『東京ベイ新聞・号外』＆『金色感謝状』を設置。調べることでいつでも号外・冒険手帳を再閲覧可能。
  3. **竹芝 ＆ 元の街のニュース掲示（`src/world/kuroshioWorldDisplays.ts`）**:
     - 竹芝 `(6.2, -41.2)`（北側ウッドデッキ東寄り・クリア後のみ表示＋コライダー有効化）に木製＆真鍮『英雄VIP航路 記念ニュースボード』を設置し、調べて号外再閲覧可能。
     - 元の街 `(-20.5, 86.2)`（さくら中央駅前広場北西角）に両面 LED『駅前ニュースビジョン』を設置（クリア前は青の通常お知らせ、クリア後は赤金の緊急速報＋UVスクロールテロップへ変化、調べて号外再閲覧可能）。
  4. **竹芝 ＆ 元の街の NPC 祝福台詞**:
     - クリア後のみ竹芝の全係員・観光客 NPC、元の街の一般市民 NPC に祝福台詞カタログを優先挿入（未クリア時は従来台詞を完全維持）。重要 NPC（田中・佐藤）の Stage 1/2 にも既存進行を壊さず祝福選択肢（`🏆 黒潮号の大発見について話す`）を追加。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND3d`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）
- **CI 型修正（`FIX-ISLAND3d-TS`）**: `DialogueContext` への `readonly kuroshioCompleted?: boolean` 追加（`src/data/npcDialogues.ts`）、`HomePromptKind` への `'home_kuroshio_display'` 追加（`src/gameplay/homeGarageSystem.ts`）、`PlayerHomeUpdateResult.kuroshioCompleted` および `PlayerHomeHandle.setTvChannel` / `setKuroshioCompleted` の型定義追加と `registerLocalCollider` の登録済みコライダー ID (`string`) 返却修正（`src/world/playerHomeBuilder.ts`）により型エラー 20 件を解消。`97255b1` 全 16 TS/TSX ファイルの横展開点検（追加型エラー 0 件）および `python3 scripts/quality_guard.py --changed`（0 error / 0 warning）を完了（ビルド表記 `PHASE 6-ISLAND3d` 維持）。

### 作業ID: PHASE 6-ISLAND3c（大型歴史ミステリー第3弾・最終幕：時系列紋章パズル・開錠シネマティック・号外＆速報・伝説報酬・島内祝福変化）
- **変更・追加ファイル**:
  - 純粋ロジック：`src/gameplay/kuroshioMysteryLogic.ts`、`src/gameplay/islandWatercraftLogic.ts`、`src/gameplay/islandFishingLogic.ts`、`src/gameplay/takeshibaCruiseSystem.ts`
  - 3D・音声：`src/world/islandKuroshioVisuals.ts`、`src/world/islandWatercraftVisuals.ts`、`src/world/islandAreaBuilder.ts`、`src/audio/soundManager.ts`
  - 会話：`src/data/islandDialogues.ts`
  - UI（新設）：`src/ui/KuroshioVaultPuzzleModal.tsx`、`src/ui/KuroshioNewspaperModal.tsx`
  - UI（更新）：`src/ui/KuroshioEventModal.tsx`、`src/ui/KuroshioNotebookModal.tsx`、`src/ui/FullAreaMapModal.tsx`、`src/ui/CruiseTicketModal.tsx`、`src/ui/IslandWatercraftModal.tsx`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`
  - 統合・スタイル：`src/engine/scene.ts`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装要点**:
  1. **海賊の入り江「時系列推理・4スロット式石碑ダイヤルパズル」（`KuroshioVaultPuzzleModal.tsx`）**:
     - `stage === 'final_vault'` 時に石碑を調べると起動。正解順は既存 4 断片本文から一意に推理できる **`['arashi', 'shiome', 'todai', 'chikai']`**（①嵐の救済船航海 → ②おとりとなり3つの紅い海標を浮かべた同じ夜 → ③救われた少年が初代灯台守となりボトルを託した → ④150年後に真実の扉を開く未来への誓い）。
     - 4断片ミニ参照欄・3段階折りたたみヒント・不正解時 SE＆正解位置数フィードバック・正解時黄金順次点灯演出を実装。
  2. **豪華開錠シネマティック（約 4.2 秒）＆ クロシオ船長の最後の遺言**:
     - カスタム `ShaderMaterial` / `THREE.Points` / `castShadow` 追加ゼロ。操作・HUD・Pause・Escape 一時ロック＋ローアングル〜正面カメラ移動。
     - 4連錠前・扉軋み・大発見ファンファーレ SE 同期、両開き鉄扉（2cm境界分離）、`public/assets/island/tresure_chest.glb`（`import.meta.env.BASE_URL` 経由・`Box3` 接地正規化）＋浮遊回転する立体『蒼海の羅針盤』＋黄金/蒼色光柱＋72粒金貨 `InstancedMesh`（`frustumCulled = false`）。
     - 終盤に『クロシオ船長の最後の遺言』モーダルを表示し、ボタン／Dismiss から途切れず号外へ遷移。
  3. **『東京ベイ新聞・号外』（`KuroshioNewspaperModal.tsx`）＆ ニュース速報テロップ**:
     - シャッター音＋軽量 CSS 回転拡大演出・赤い丸枠「号外」スタンプ・発行日表記・段組み記事・博物館館長コメント・報酬サマリー。手帳と案内所記念ボードからいつでも再閲覧可能。
     - 号外終了直後に約 12 秒間、画面上部中央の安全レーン（`pointer-events: none`）へテレビ局風ニュース速報テロップ＆4音チャイムを表示。
  4. **報奨金・『蒼海の羅針盤』永続能力・ゴールド水上バイク・島内変化**:
     - 報奨金 **¥40,000**（`rewardClaimed` で厳密二重付与防止・旧 3a/3b セーブ後方互換サニタイズ対応）。
     - `compassUnlocked === true` で ①`FullAreaMapModal` からの無料クイック移動、②竹芝⇄しおかぜじま乗船賃永久無料（英雄 VIP パス ¥0）、③海の達人パッシブ（水上バイクブースト回復 `+20%`、ナブラ間隔 `×0.72` / 持続 `×1.15`、レア＆大物率底上げ）。
     - `watercraftGoldSkin`（クリア時自動 ON・`IslandWatercraftModal` から通常/ゴールド切替、元 PBR スナップショット完全復元、最高速・加速・ジャンプ `+7%` ボーナス）。
     - 案内所記録スタンドが『発見記念ボード（号外掲示付き）』へ変化、宝物庫は開門状態（宝箱＋回転羅針盤）を維持、島内全 7 NPC に `stage === 'completed'` 専用の祝福台詞（既存機能保持）を追加。
  5. **次フェーズ（`PHASE 6-ISLAND3d`）接続点（`kuroshioMystery` 保存フィールド）**:
     - `src/systems/saveSystem.ts` 経由で `kuroshioMystery.stage === 'completed'`、`completedAtIso`、`compassUnlocked`、`rewardClaimed`、`watercraftGoldSkin` がそのまま永続化・サニタイズされており、元の街の自宅テレビ特別番組・リビング展示・竹芝／街ポスター＆住民台詞変化から直接参照可能（本フェーズでは未着手）。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND3c`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）
- **CI 型修正（`FIX-ISLAND3c-TS`）**: `src/engine/scene.ts` の未宣言 `kuroshio*` 変数 13 件（`TS2304`）を既存 `kuroshio` 状態宣言群直下へ一括宣言し、`src/world/islandKuroshioVisuals.ts` の `IslandKuroshioVisualsHandle` に `startUnlockCinematic`・`isUnlockCinematicActive`（連鎖 `TS2353` 予防）・`computeUnlockCinematicCamera` の 3 メソッド定義を追加（`TS2339` / `TS2353` 解消）。`b1d1b5b` 全 20 TS/TSX ファイルの横展開点検（追加修正：`isUnlockCinematicActive` 1 件）および `python3 scripts/quality_guard.py --changed`（0 error / 0 warning）を完了（ビルド表記 `PHASE 6-ISLAND3c` 維持）。

### 作業ID: PHASE 6-ISLAND3b（大型歴史ミステリー第2弾：第3幕『黒潮号の封印ボトル』＆ 第4幕『水上バイク×サメ海域・3つの紅い封印海標』）
- **変更ファイル**:
  - `src/gameplay/kuroshioMysteryLogic.ts`、`src/gameplay/islandFishingLogic.ts`、`src/gameplay/islandWatercraftLogic.ts`、`src/world/islandFishingVisuals.ts`、`src/world/islandKuroshioVisuals.ts`、`src/world/islandGlbAssets.ts`、`src/world/islandAreaBuilder.ts`、`src/data/islandDialogues.ts`、`src/audio/soundManager.ts`、`src/ui/Minimap.tsx`、`src/ui/IslandFishingHud.tsx`、`src/ui/IslandWatercraftHud.tsx`、`src/ui/KuroshioEventModal.tsx`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装要点**:
  1. **第3幕（海の試練）：うみづり連動『黒潮号の封印ボトル』**:
     - `stage === 'act3_ready'` 時に「ナブラ直撃」または「夜の `cove_rock` キャスト着水」で確実に封印ボトルがヒット（全竿・全エサ対応／順序飛び・重複獲得防止）。
     - 黄金の波紋サイン（発生中ナブラ中心・夜の入り江岩場）＆つりぐや店長 NPC の第3幕ヒント会話・証言メモ `clue_fishing_bottle` 追加。
     - ★4 相当のフェア激闘ファイト（無料竿 `trial_bamboo` でも「暴れ中に巻くのを止める」で確実に釣り上げ可能）＋ファイト中ホオジロザメ背びれ通過確定演出＋糸切れ時 `metal_jig` ロスト保護。
     - 3D 封印ボトル造形（`LatheGeometry` 深緑アンティークガラス＋巻物羊皮紙＋真鍮バンド＋赤封蝋コルク、クーラー枠＆通常図鑑 19 種非消費）。
     - 釣り上げ時に神秘ファンファーレ（`act3_decode`）＋歴史断片③『潮目（`shiome`）』獲得＋`stage = 'act4_buoys'` 即セーブ＋封印石碑 3 つ目点灯＋第3幕解読モーダル。
  2. **第4幕（勇気の突破）：水上バイク×サメ海域『3つの紅い封印海標（ブイ）』**:
     - 事前 Node クリアランス検証済みの沖合深水 3 箇所（すべて `PlacementRegistry` 9 点接地・明示 `collider: none`、チャレンジ中は非表示・判定停止）:
       - `buoy_shark_patrol`: `(64.0, 38.0)`（サメ回遊エリア）
       - `buoy_cove_offshore`: `(68.0, -24.0)`（海賊の入り江沖）
       - `buoy_lighthouse_offshore`: `(-16.0, -116.0)`（灯台沖ジャンプ台 `ramp_free_lighthouse` の `-X` 直進ライン）
     - 水平 `5.5m`（ジャンプ滞空高さ不問）タッチ解除＋ブースト `+35%` 回復＋解除 SE（`buoy_unlock`）＋水柱＆黄金衝撃波＋即セーブ。解除ごとにサメ警戒度／一時急接近（`alertLevel` / `surgeTimerSec`、最高速 `14.2m/s`・浅瀬クランプ `10.5m`・無敵猶予 `2.2s` 完全維持）。
     - ミニマップ（`targetGate.kind = 'kuroshio_buoy'` 紅＋金ハロー）＆水上バイク HUD 進捗表示（フリーライド限定）。
     - 3 基目解除で開門チャイム（`act4_complete`）＋水上バイク安全ホバリング停止＋歴史断片④『誓い（`chikai`）』獲得＋`stage = 'final_vault'` 即セーブ＋封印石碑 4/4 点灯。
  3. **次フェーズ（`PHASE 6-ISLAND3c / 3d`）接続点**:
     - `stage === 'final_vault'` かつ封印石碑 4/4 点灯状態で石碑を調べると `PHASE 6-ISLAND3c` 予告メッセージを表示。時系列パズル開錠・黄金宝箱・号外・報奨金・羅針盤・特別色・自宅テレビは未着手。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND3b`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）
- **CI 型修正（`FIX-ISLAND3b-TS`）**: `src/engine/scene.ts:6246` の `TS2739`（封印ボトル `revealInfo` への `previousMaxCm` / `bestMaxCm` / `recordDeltaCm` / `remainingToRecordCm` / `sizeRank` 補完）および `src/engine/scene.ts:10062` の `TS2345`（`src/gameplay/timeAttack.ts` の `fillMinimapTarget` 引数型へ `MinimapGateTarget` 互換ユニオン追加）の計 2 件を修正し、`8436a54` 追加・変更全 16 TS/TSX ファイルの横展開点検（追加型エラー 0 件）および `python3 scripts/quality_guard.py --changed`（0 error / 0 warning）を完了（ビルド表記 `PHASE 6-ISLAND3b` 維持）。

### 作業ID: FIX-ISLAND3a-NPC（しおかぜじま全 NPC の接地・床下埋没根治＆左上 `MENU`／宝センサー重なり解消）
- **変更ファイル**:
  - `src/world/islandAreaConfig.ts`、`src/gameplay/islandFishingLogic.ts`、`src/world/islandLife.ts`、`src/world/islandAreaBuilder.ts`、`src/engine/scene.ts`、`src/index.css`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`docs/PROGRESS.md`
- **根本原因と修正内容**:
  1. **全 NPC がワールド `Y ≈ 0.00m` へ沈み込んでいた真因（`src/world/islandLife.ts` 旧 L304–338、`334ba47` 由来）**:
     - `npc.wrapper.position.y` を設定した後に `npc.wrapper.add(cloned)` を実行し、`mixer.update(0.016)` 後の旧 L334–338 でワールド空間 AABB を返す `_measureBox.setFromObject(cloned)` の `min.y`（`≈ npc.y`）をローカル `cloned.position.y` から引き算していたため、全 7 名の足元が `Y ≈ 0m` へ強制沈降していた（桟橋 `-0.55m`、つりぐや `-1.04m`、案内所 `-1.67m`［完全埋没］、灯台展望デッキ `-8.26m`［完全埋没］）。
     - **根治**: `attachToNpc` で `mixer.update(0.016)` と `normalizeIslandCharacterScaleAndGround` を**親ラッパー未接続（`parent === null`）のローカル空間**で完結させ、`headRestQuat` 取得後に初めて `npc.wrapper.add(cloned)` を実行。問題の後処理 `cloned.position.y -= _measureBox.min.y` を削除し、`normalizeIslandCharacterScaleAndGround` 自体にも一時切り離しガードを追加。
  2. **単一ソース歩行面高さリゾルバ導入＆個別立ち位置調整（`src/world/islandAreaConfig.ts` / `src/gameplay/islandFishingLogic.ts`）**:
     - 展望デッキ床天端 `ISLAND_DECK_TOP_Y = 8.26m`（`lhBaseY + 0.06`）を定数化し、桟橋・案内所デッキ／段差・展望デッキ・灯台入口石段・陸地地形を統合した `sampleIslandWalkableY` / `resolveIslandNpcFloorY` を新設。
     - `island_tourist_lighthouse` に `floorY: ISLAND_DECK_TOP_Y` (`8.26m`) と海側を見渡す `yaw: 0.22` を設定、`island_tourist_pier` に `floorY: ISLAND_PIER_Y` (`0.55m`) を明示。
     - `island_fishing_master` をつりぐや OBB 内部＆砂埋まり床からカウンター東側乾地 `(-28.35, 25.45)` / `yaw: -0.22` へ移設（`ISLAND_FISHING_SHOP_SPEC` と完全同期）。
     - ガイド NPC の近接首振りを `npc.spec.yaw` 相対クランプへ変更し、`findNearestTalkableNpc` に `playerY` 垂直距離フィルタ（`> 2.4m` 除外）と単一ソース `out.y = npc.y` を追加（`islandLife.ts` / `islandAreaBuilder.ts` / `scene.ts`）。足元 AO デカールにも `polygonOffset` と `frustumCulled = false` を適用。
  3. **左上 `MENU` ボタンと宝センサーピルの重なり解消（`src/index.css` L8322）**:
     - `.pause-menu-trigger-btn`（`top: 48px, height: 32px` → `48..80px`）は他エリア互換のため維持し、`.island-treasure-hud` の `top` を `56px` → `88px`（`8px` 間隔）へ移動。
- **検証結果**:
  - `node --experimental-strip-types` で全 7 NPC＋ウェイポイントの足元 Y vs 期待歩行面高さ誤差 `0.000m`（許容 `±0.05m` 以内）およびクリアランス・同期を検証：**PASS**
  - `python3 scripts/quality_guard.py --changed`：**`0 error(s), 0 warning(s)`**
- **ビルド表記**: `BUILD: PHASE 6-ISLAND3a-2`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: PHASE 6-ISLAND3a（大型歴史ミステリー『消えた黒潮号と、しおかぜじまの真実』第1弾）
- **新規ファイル**:
  - `src/gameplay/kuroshioMysteryLogic.ts`（純粋TS・外部依存0：`KuroshioStage` / `KuroshioFragmentId` / `KuroshioMysterySaveRecord`、単一ソース検証済み座標4件、島民証言4件、歴史断片4種カタログ、各幕3段階ヒント、序章・第1幕昼夜石碑・第2幕双眼鏡4xロックオン・封印石碑メッセージ・後方互換サニタイザー）
  - `src/world/islandKuroshioVisuals.ts`（`PlacementRegistry` 9点接地＋明示コライダー、512px/256px 手続き型 Canvas PBR＆エミッシブマスク、`THREE.Points` / カスタム `ShaderMaterial` / `castShadow = true` ゼロ）
  - `src/ui/KuroshioNotebookModal.tsx`（アンティーク航海日誌風 3タブ：`いまの なぞ` / `しょうげん メモ` / `ヒント` 初期完全折りたたみ・1段階ずつ開示）
  - `src/ui/KuroshioEventModal.tsx`（序章・第1幕昼夜・第2幕解読・封印石碑ステータス演出モーダル）
- **変更ファイル**:
  - `src/systems/saveSystem.ts`（独立オプショナル `kuroshioMystery` 追加・既存 `islandTreasure` 完全無改変）、`src/gameplay/homeGarageSystem.ts`、`src/world/islandAreaBuilder.ts`、`src/data/islandDialogues.ts`（既存4名へ黒潮証言選択肢追加）、`src/world/mapPoiRegistry.ts`（ネタバレなしPOI 2件追加）、`src/audio/soundManager.ts`（`playKuroshioDiscoverySe` / `playKuroshioBinocularLockTick`）、`src/engine/scene.ts`、`src/ui/IslandBinocularsOverlay.tsx`（4x 黄金収束ロックオンリング＆案内バナー）、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **検証済み配置座標・方位角**:
  - 序章展示スタンド `(-11.4, 26.8)`（`gy=1.40m`, `shore=-12.38m`）
  - 海賊の入り江・奥 封印石碑 `(39.2, -2.0)`（`gy=1.40m`, `shore=-11.74m`）
  - 第1幕 夜の森の隠し石碑 `(-33.5, -18.5)`（`gy=1.57m`, `shore=-14.99m`）
  - 第2幕 沖合離れ岩＆真鍮暗号プレート `(-109.5, 2.35, -89.2)`（灯台双眼鏡から **方位角 300°・北西 / 距離 120.0m**、富士山 324° の左 24°、地形/樹木遮蔽ゼロ、水上バイク全3コース・ブイ・ジャンプ台から **44.9m 以上離隔**）
- **後続フェーズ接続点（今回スコープ外）**:
  - `PHASE 6-ISLAND3b`：`stage === 'act3_ready'` からうみづり『封印ボトル』＆断片③ `shiome` へ接続
  - `PHASE 6-ISLAND3c`：水上バイク×サメ海域『封印ブイ』＆ `clearedBuoyIds` ＆断片④ `chikai` へ接続
  - `PHASE 6-ISLAND3d`：封印石碑の時系列パズル開錠・新聞号外・報奨金・羅針盤（`compassUnlocked`）・`watercraftGoldSkin`・自宅テレビ連携
- **検証結果**:
  - Node `--experimental-strip-types` 座標クリアランス・全単体テスト・静的ハイジーンチェック（コメント除去後 `THREE.Points`/`ShaderMaterial`/`castShadow = true`/`'/assets/'` = 0）：**PASS**
  - `python3 scripts/quality_guard.py --changed`：`Scanned src/ files: 166 | Target files: 15`, `value_cycles=0, target_type_cycles=0`, **`Summary: 0 error(s), 0 warning(s)`**
- **ビルド表記**: `BUILD: PHASE 6-ISLAND3a`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）
- **CI 型修正（`FIX-ISLAND3a-TS`）**: `src/engine/scene.ts:2722` の `TS2339`（`coinSystem.getTotalCollected()` → `coinSystem.getStatus().totalCollected`）および `src/world/islandKuroshioVisuals.ts:750/860/935` の `TS2353`（`grounding.sinkDepth` → `grounding.embedDepth`）の計 4 件を修正し、`6e049a7` 追加・変更全 15 TS/TSX ファイルの横展開点検（追加型エラー 0 件）および `python3 scripts/quality_guard.py --changed`（0 error / 0 warning）を完了（ビルド表記 `PHASE 6-ISLAND3a` 維持）。

### 作業ID: FIX-ISLAND2b-3 / PHASE 6-ISLAND2b-3（釣り中看板非表示・遠投ウキ＆波紋＆カメラ視認性改善・最大サイズ記録＆大物TOP3ランキング強化）
- **変更ファイル**:
  - `src/gameplay/islandFishingLogic.ts`、`src/world/islandFishingVisuals.ts`、`src/world/islandAreaBuilder.ts`、`src/engine/scene.ts`、`src/ui/IslandFishingHud.tsx`、`src/ui/IslandFishingModal.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装要点**:
  1. **看板による視界遮り解消＆遠投ウキ視認性向上**:
     - 全3スポット（`pier` / `beach` / `cove_rock`）の看板ポール＆バケツを `FishingSpotId` で管理し、釣り開始時（`aim`〜`caught_reveal`）に `setFishingHiddenSpotMarker(spotId)` で確実に非表示化、終了・ワープ・エリア離脱時に `setFishingHiddenSpotMarker(null)` で必ず復帰。通常探索時も乾いた足場・導線を維持したまま海正面からわずかに脇へ微調整（`pier`: `(-39.1, 44.2)`, `beach`: `(4.4, 39.2)`, `cove_rock`: `(47.2, 18.2)`）。
     - フィッシングカメラ（`caught_reveal` 除く）を右肩越し高め（`playerPos.y + 2.90`, `-cfx * 2.45 + crx * 1.38`）へ調整し、桟橋手すりを越えて海面を軽く見下ろすフェーズ別注視点（`aim` ターゲット / `casting` 飛行 / `waiting・nibble・bite` 着水ウキ / `fighting` 最小距離 `6m` 保護）へ改善。
     - ウキ本体を高コントラスト赤白＋蛍光黄トップビーズ（標準 `MeshStandardMaterial`＋共有 `normalMap` のみ）＆距離連動スケール（`1.0〜1.72x`）へ強化。既存 `rippleGeo` / `rippleTex` 再利用の同心波紋リング2本（カスタム `ShaderMaterial` / `THREE.Points` 不使用、VRAM 追加 0）を追加し、`waiting`（穏やか白波紋）・`nibble`（小刻み揺れ＋速め波紋）・`bite`（ズボッと沈下＋傾き＋白黄パルス大波紋＋定期水しぶき）・`fighting`（暴れ連動）を明確化。
     - 釣り専用コンパクトトースト（`.is-fishing-toast`）を上バー直下へ寄せ、開始案内（`1.5s`）・ナブラ（`2.0s`）・キープ/リリース（`1.9s` / `1.6s`）の表示時間を短縮。
  2. **最大サイズ記録・更新演出・サイズランク・大物ランキング TOP3**:
     - `islandFishingLogic.ts` の `IslandFishingSaveRecord` スキーマを 100% 後方互換のまま維持しつつ、サイズランク `computeFishingSizeRank`（`S` / `M` / `L` / `BIG` / `KING`）、`evaluateCatchNovelty` / `recordAndStoreCatch` の `previousMaxCm` / `bestMaxCm` / `recordDeltaCm` / `remainingToRecordCm` / `sizeRank`（0.1cm 整数丸め判定・同サイズは `+0.1cm` 必要）、および魚限定 `getTopBigCatchRanking`（`kind === 'fish'` のみ・最大サイズ降順・最大3件）を追加。
     - お披露目カード（`IslandFishingHud.tsx`）にサイズランクバッジと3パターンの記録比較ボックス（初ゲット／記録更新 `+X.X cm UP!`／自己ベストまで `あと X.X cm`）を表示。
     - さかなずかんタブ（`IslandFishingModal.tsx`）上部に **「🏆 わたしの おおもの きろく TOP3」** パネル（1〜3位メダル・アイコン・魚名・最大サイズ cm・サイズランク・未記録プレースホルダー）を新設し、各図鑑カードも「さいだい：XX.X cm」強調・釣った回数（魚：`ひき`／珍品：`かい`）・サイズランク・水族館登録済みバッジ・出現スポット／時間帯ヒントを整理表示。
- **検証内容**:
  - `python3 scripts/quality_guard.py --changed`: 0 error(s), 0 warning(s)（実施結果参照）。
  - Node `--experimental-strip-types` 単体テスト: 記録比較・サイズランク境界・魚限定 TOP3 ランキング・旧セーブ後方互換・看板接地・シェーダー不使用チェック PASS。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND2b-3`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: FIX-ISLAND2b-POLISH / PHASE 6-ISLAND2b-2（釣りTポーズ＆竿非表示根治・魚14種リアル化・上部HUD重なり解消）
- **新規ファイル**:
  - `src/player/fishingPoseMath.ts`（純粋TS・依存0：全9釣りフェーズの竿グリップ・竿角/しなり・両手握り・上体/頭連動の単一ソース運動学）
  - `src/player/fishingPose.ts`（ゼロアロケーション `FishingPoseController`：`Idle` 再生維持の上で背骨・頭・2関節解析腕IK・指30本握り込みを適用し、Tポーズを完全根治）
  - `src/world/islandFishMeshMath.ts`（純粋TS・依存0：魚14種・5体型プロファイル `fusiform`/`deep_bream`/`slender_ribbon`/`flatfish`/`squid` の26×18断面ロフト魚体・口元/鰓蓋段差・二股/三日月/扇/鞭尾びれ・背/尻/腹/胸びれ・小離鰭 `finlets`・アオリイカ エンペラ＆触腕10本）
- **変更ファイル**:
  - `src/player/playerController.ts`、`src/engine/scene.ts`、`src/world/islandFishingVisuals.ts`、`src/index.css`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **実装要点**:
  1. **Tポーズ＆3D釣り竿非表示の根治**:
     - `startIslandFishingAtSpotInternal` の `teleportTo()` が `reset()` でバインドポーズへ戻した後、既に `Idle` の場合に再再生・更新されず、釣りループ内でも `mixer.update(dt)` が未呼び出しだった真因を修正。`teleportTo` の確実な再評価（`reset()` + `play()` + `mixer.update(0.001)`）と毎フレーム `playerController.updateFishingPose(...)` を実装。
     - 釣り竿座標計算の左右反転バグ（`rx = +cos(yaw)` が左 `+X` 側だった問題）と `caught_reveal` 中の非表示化を解消し、`fishingPoseMath.ts` の単一ソースから右手掌へ厳密一致（`rigScale` 補正込み）。竿・リール・ウキの太さ・ディテール・`frustumCulled = false` を強化し、右肩越しカメラ＆キャスト振りかぶり/しなり/リール回転を連動。
  2. **魚14種リアル化（`512x256` 濡れた銀鱗 PBR）**:
     - 楕円球＋三角板を廃止し、5体型プロファイルの流線型カスタム `BufferGeometry`（口元くぼみ・鰓蓋リッジ・尾柄絞り・フォーク/三日月/扇/鞭尾びれ・背/尻/腹/胸びれ・`kuromaguro`/`saba` の独立色 `finlets`・アオリイカのエンペラ＆触腕10本）へ刷新。
     - `512x256` 魚種別鱗＋模様ディフューズ（`256x256` ノーマル）＋共有 `256x256` 放射状ヒレ筋透過PBR＋共有 `128x128` 立体魚眼テクスチャ（`SphereGeometry` の `+X` 瞳孔を正確外側向きへ配置）＋濡れ光沢（`metalness: 0.28..0.55`, `roughness: 0.18..0.32`）。お披露目中は右HUDカードと顔を避けた前左位置で側面＆尾びれ・胸びれ揺れ演出。
  3. **釣り中上部HUD重なり解消**:
     - `.island-fishing-top` を安全中央レーン（`left: 178px; right: 334px`）へ固定配置して左上 `60 FPS` および右上ボタン群（最大幅 `ゆうがた` 含む）との重なりを根絶。`.island-fishing-shark-alert`・トースト（`.is-watercraft-toast`）を下方分離し、釣り中は `.home-shortcut-btn` / `.mission-menu-btn` を一時非表示化（終了時復元）。`<=900px`/`<=720px` の狭幅レスポンシブも追加。
- **検証内容**:
  - `python3 scripts/quality_guard.py --changed`: 0 error(s), 0 warning(s)（下記報告参照）。
  - Node `--experimental-strip-types` スモークテスト: 全14魚種メッシュ＆全9釣りフェーズ運動学 PASS（下記報告参照）。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND2b-2`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: PHASE 6-ISLAND2b（しおかぜじま本格うみづりシステム）
- **新規ファイル**:
  - `src/gameplay/islandFishingLogic.ts`（純粋TS・DOM/Three.js依存0：3スポット座標・竿5定義［無料救済たけざお＋レンタル＋購入マイ竿3種］・エサ/ルアー3種・魚14種＋珍品5種カタログ・ナブラ状態機械・5フェーズ釣り物理＆サメ通過スリル・クーラーボックス［最大20］・買取・竹芝水族館納品［初回+30%ボーナス二重防止］・BBQ料理3段階バフ・後方互換セーブ正規化）
  - `src/world/islandFishingVisuals.ts`（`PlacementRegistry` 9点接地＋明示コライダー経由で「しおかぜ つりぐや」「うみべBBQキッチン」「3スポット看板ポール」配置、共有PBR＋手続き型Canvas PBR、ナブラ波紋＆跳ねる小魚＆旋回鳥 `InstancedMesh`、装備グレード連動しなる6セグメント3D竿・回転リール・3D釣り糸・ウキ・16粒水しぶき・遅延キャッシュ3Dお披露目モデル19種、`castShadow=false`・`THREE.Points`/カスタム`ShaderMaterial` ゼロ）
  - `src/ui/IslandFishingHud.tsx`（iPadタッチ＆キーボード両対応5フェーズHUD・ナブラ/サメ警戒・3Dお披露目カード・失敗リトライ）
  - `src/ui/IslandFishingModal.tsx`（4タブ統合モーダル：`さお・エサ` / `うる・すいぞくかん` / `うみべBBQ` / `さかなずかん`）
- **変更ファイル**:
  - `src/systems/saveSystem.ts`、`src/gameplay/homeGarageSystem.ts`、`src/world/islandAreaConfig.ts`、`src/data/islandDialogues.ts`、`src/world/mapPoiRegistry.ts`、`src/gameplay/debugWarpLogic.ts`、`src/world/islandGlbAssets.ts`、`src/world/islandAreaBuilder.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **アセット・外部テクスチャ方針**:
  - `https://api.polyhaven.com/types` は VM 環境のアウトバウンド制限により到達不可（`polyhaven_http=000`）。ルールに従いエラー停止や回避を行わず、即座に既存 `SharedPbrTexturePack` ＋ `IslandTextureBundle` ＋ 手続き型オフスクリーン Canvas PBR テクスチャ（コルク目・カーボン織り・ストライプ日よけ・炭火グロー・看板・魚14種の鱗＋模様ノーマルペア・珍品5種質感）へフォールバック。
- **検証内容**:
  - **`python3 scripts/quality_guard.py --changed`**: 0 error(s), 0 warning(s)（循環参照0・未使用インポート0・ベタ塗り0・当たり判定漏れ0）。
  - **Node `--experimental-strip-types` 単体テスト**: 全9スイート PASS（下記完了報告参照）。
- **残課題**:
  - 将来フェーズでの「竹芝水族館」建物内部3D実装時に、`saveSystem.ts` の `islandFishing.aquariumDonated` 記録を参照して巨大水槽へ泳がせる連携。
  - 環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND2b`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**

### 作業ID: PHASE 6-ISLAND2a-4（エリアワープ＆URL直行 ＋ 水上バイク海上ジャンプ台＆爽快ジャンプアクション）
- **新規ファイル**:
  - `src/gameplay/debugWarpLogic.ts`（純粋TS・DOM/Three.js依存0：ワープ先5地点カタログ、`findDebugWarpTargetSpec`、`parseDebugWarpFromQuery`）
- **変更ファイル**:
  - `src/gameplay/islandWatercraftLogic.ts`、`src/world/islandWatercraftVisuals.ts`、`src/world/islandAreaBuilder.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/DebugHud.tsx`、`src/ui/IslandWatercraftHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装要点**:
  1. **開発・実機テスト用「エリアワープ」＆「URL直行」**:
     - 左上折りたたみ `60 FPS ▼` パネル内（`DebugHud.tsx`）にコンパクトな **「エリアワープ」** セクション（`もとのまち` / `たけしば` / `しま・さんばし` / `しま・バイクまえ` / `しま・とうだい`）を追加。`showGameplayHud` 配下・`z-index: 64` とし、水上バイク・双眼鏡・着座・クルーズ・電車乗車・各種モーダル中から押しても確実に全状態解除＆安全復帰（運賃・所持金・セーブ非破壊）。
     - `window.location.search` の `?area=city` / `?area=takeshiba` / `?area=island`（＋任意 `&spot=pier|watercraft|lighthouse`）に対応し、タイトル画面の「つづきから」「はじめから」開始直後に該当エリア＆安全地点へ直接配置（パラメータ無し時は既存挙動 100% 維持、`saveSystem.ts` / `index.html` エラーバナー保護）。
  2. **水上バイクの「海上ジャンプ台」＆ 爽快ジャンプアクション**:
     - 共有 PBR マテリアル＆`256x512` 黄色×黒 進行方向シェブロン `CanvasTexture`（`+3cm` 分離で Z ファイティング防止）・両側オレンジ×白浮きフロート・金属トラス・先端ビーコン＆フラッグのフローティングランプ（`8.0m × 4.6m × 1.9m`、`castShadow = false`、波連動ボビング）を構築。
     - **配置**：常設フリーライド 3 基（ビーチ沖 `ramp_free_beach` / 灯台沖 `ramp_free_lighthouse` / 入り江沖 `ramp_free_cove`）＋ `ふつう` コース 2 基＆空中リング 2 基（R4 `3.4m` / R8 `3.5m`）＋ `むずかしい` コース 2 基＆空中リング 2 基（R13 `3.4m` / ゴール R16 `3.6m`）。`かんたん` は初心者向けに既存構成を維持。
     - **物理・演出・SE・HUD**：正面進入でスロープ上昇→速度＆ブーストに応じた放物線離陸（通常高速 `3.44m`、フルブースト `5.66m`）→低速小ホップ・側面/背面押し戻し・空中抵抗低減＆姿勢調整・航跡/噴流控えめ化・`jumpY > 1.8m` でのサメ飛び越え回避→着水スプリング（`landingDip`）・既存 `160` 粒ビルボードプール再利用の着水スプラッシュバースト（追加 DC 0・新シェーダー 0）・離陸風切り音/着水2層スプラッシュ音・空中カメラ引き/FOV演出。
     - **エアタイム評価＆ブースト回復**：`0.65s〜` `JUMP! (+15%)` / `1.15s〜` `BIG JUMP! (+25%)` / `1.65s〜` または空中リング通過 `SUPER AIR!! (+35%)`。サメ飛びかかり・下船・リトライ時は `resetWatercraftJumpState` で完全ゼロ化。
- **検証結果**:
  - **`python3 scripts/quality_guard.py --changed`**: `Scanned src/ files: 155 | Target files: 9`、`value_cycles=0, target_type_cycles=0`、**`Summary: 0 error(s), 0 warning(s)`**。
  - **Node v22.23.5 `--experimental-strip-types` 単体テスト**: **`ALL 9 TEST SUITES PASSED!`**（URL解析 / 全ランプ＆空中リング海深・外周・AABB・ブイ・間隔クリアランス / 通常ジャンプ `3.44m`・`JUMP! +15%` / フルブースト `5.66m`・`SUPER AIR!! +35%` / 低速 `19km/h`・`2.02m`・ボーナス無し / 側面・背面押し戻し / サメ飛び越え回避 vs 水面被弾 / 全4空中リング高度判定＆`SUPER AIR!! +35%` / 閾値＆`resetWatercraftJumpState`）。
  - `THREE.Points` / `ShaderMaterial` / `castShadow = true` の混入ゼロを確認。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND2a-4`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（実装・Node 単体テスト全 9 件・自動品質監査 0 エラー / 0 警告完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: FIX-ISLAND2a-SPRAY（水上バイク水しぶき・V字航跡の iPad 実機非表示バグ根治）
- **変更ファイル**:
  - `src/world/islandWatercraftVisuals.ts`、`src/world/islandAreaBuilder.ts`、`src/engine/scene.ts`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`docs/PROGRESS.md`
- **原因特定（直前コミット `6823dee`）**:
  1. **水しぶきが完全ゼロになった真因**: `src/world/islandWatercraftVisuals.ts`（旧 L298–335, L897–930）が `PointsMaterial` からカスタム `ShaderMaterial`（`WATER_SPRAY_VERT` / `WATER_SPRAY_FRAG`＋動的 `BufferAttribute` 3 本 `aSize`/`aAlpha`/`aAngle`＋`gl_PointSize` / `gl_PointCoord`）へ変更されたことで、iPad Air WebKit (WebGL2 / ANGLE Metal) のシェーダー互換問題により全粒が無描画になった（`FIX-OCEAN1-POLISH2` の花火と同様のパターン）。加えて `createWaterSpraySplashTexture` のアルファ・コントラスト低下（泡クラウド `0.24〜0.48`、コア `0.52`）、`sprayMat` が `gl_FragColor` に sRGB 色空間変換を含まない点、`seaKillY = ISLAND_WATER_Y - 0.12` が波谷（`-1.47m`）より高く早期消滅しやすい点も重なっていた。
  2. **V字航跡が消えた・見えにくくなった真因**: `wakeMesh`（旧 L854–870, L1296–1308）が `craftRoot` 子要素の平坦 1×1 平面（`Y = sim.y + 0.18`：喫水 `-0.14m` により実質海面 `+0.04m`）かつ `polygonOffset: false`・`renderOrder: 0`・`frustumCulled: true` であったため、波面頂点変位（最大 `±0.22m`）および海面深度バッファに飲まれやすくなっていた。さらに `6823dee` で `wakeTex` のアーム・中央泡筋のアルファが大幅低下（中央 `0.92 → 0.52`、アーム `0.78 → 0.56 * brokenRibbon`）、`wakeMat.opacity` 上限も `0.92 → 0.74` へ下げられていた。
  3. **カメラ追従順**: `scene.ts` 旧 L4748 で `syncWatercraftVisuals` がカメラ更新（`camera.lookAt`）より前に呼ばれていた。
- **修正内容**:
  1. **カメラ向きビルボード `InstancedMesh` 水しぶき（`160` 粒固定プール・1 DC・ゼロアロケーション）**:
     - `WATER_SPRAY_VERT` / `WATER_SPRAY_FRAG` および `THREE.Points` を完全撤去し、共有 `PlaneGeometry(1, 1)` × 標準 `MeshBasicMaterial`（共有 `128x128` 不規則飛沫 `CanvasTexture`、`generateMipmaps: false`・`LinearFilter`・`transparent: true`・`depthWrite: false`・`side: DoubleSide`・`opacity: 0.92`）の `THREE.InstancedMesh`（`frustumCulled = false`, `renderOrder = 14`）へ刷新。
     - `syncState` / `syncWatercraftVisuals` に任意の `cameraQuat?: THREE.Quaternion` を追加し、`scene.ts` では `camera.lookAt(...)` 直後に呼び出して 0 フレーム遅延でカメラ向き＋粒ごとスピン＋サイズ拡大→縮小フェードアウトを実現。`NaN` ガード、`seaKillY = ISLAND_WATER_Y - 0.26`、非アクティブ時即スキップ＆`clearSpray()` 維持。
     - 飛沫テクスチャのアルファ・コントラストと粒子スケール（巡航 `0.35〜1.33m` クラス、サメ水柱最大 `2.8m` クラス）および発生レート（後方ルースターテール・左右バウスプレー）を強化。
  2. **実海面波高追従 V 字航跡（1 DC・`polygonOffset`・`renderOrder = 10`）**:
     - `wakeGeo` を `PlaneGeometry(6.4, 15.0, 2, 8)`（V 先端をローカル `z=0`、尾側を `z=-15.0` に焼き込み）へ変更して `group` 直下へ配置し、走行中は全 27 頂点の `Y` を毎フレーム `ISLAND_WATER_Y + sampleIslandOceanWaveOffset(wx, wz, oceanTimeSec) + 0.10` へ追従（`frustumCulled = false`, `polygonOffset: true`, `polygonOffsetFactor: -4`, `polygonOffsetUnits: -4`, `renderOrder = 10`）。
     - `wakeTex`（`LinearFilter`・ミップマップ無効）のアーム・中央泡筋・粒散らし・薄ウォッシュを強化し、`wakeMat.opacity` 上限を `0.92`（中高速で `0.69〜0.92`）へ回復。
- **検証結果**:
  - **`python3 scripts/quality_guard.py --changed`**: `Summary: 0 error(s), 0 warning(s)`（`value_cycles=0, target_type_cycles=0`）。
  - **Node v22.23.5 `--experimental-strip-types` 走行シミュレーション検証**: 全項目 `PASS`
    - `StraightCruise`（`55km/h`）: `sprayCount=65`, `wakeOpacity=0.689`, `wakeClearance=0.100m`, `Y=[-0.93, 0.85]m`, `scale=[0.14, 1.24]m`, `behind=62/65`
    - `DriftBoost`（`100km/h`）: `sprayCount=157`, `wakeOpacity=0.920`, `wakeClearance=0.100m`, `Y=[-0.85, 2.21]m`, `scale=[0.16, 1.33]m`, `behind=151/157`
    - `WaterColumn`: `sprayCount=160`, `wakeOpacity=0.920`, `wakeClearance=0.100m`, `Y=[-0.94, 1.79]m`, `scale=[0.22, 1.08]m`, `behind=133/160`
    - `THREE.Points=0`, `ShaderMaterial=0`, `frustumCulled=false`, `polygonOffset=true`, 夜間色調連動・`clearSpray()`/非アクティブ時完全停止を確認。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND2a-3`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（実装・Node 単体シミュレーション検証・自動品質監査 0 エラー / 0 警告完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: FIX-ISLAND2a-POLISH（水上バイク水しぶきリアル化・ホオジロザメ飛びかかりゲームオーバー演出・搭乗中上部HUD重なり解消）
- **変更ファイル**:
  - `src/gameplay/islandWatercraftLogic.ts`、`src/world/islandWatercraftVisuals.ts`、`src/world/islandGlbAssets.ts`、`src/world/islandAreaBuilder.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/IslandWatercraftHud.tsx`、`src/ui/IslandWatercraftModal.tsx`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装要点**:
  1. **水しぶきの3層リアル化（`160` 粒固定プール・GC ゼロ・1 DC）**:
     - 初期化時 1 回のみ `128x128` 不規則飛沫テクスチャ（泡クラウド11房＋外周飛沫18粒＋高輝度ミスト5点、`createWaterSpraySplashTexture`）を生成して全パーティクルで共有。
     - ①**海面 V 字航跡**：泡筋＋粒散らしの自然な波エッジに改修（最大透明度 `0.74` 抑制）。
     - ②**後方ジェット噴流（ルースターテール）**：スロットル・速度・ブースト連動で船尾ノズルから斜め後ろ上向きへ高圧噴射し、重力放物線・抵抗・回転・サイズ拡大・フェード・海面着水即時消滅を適用。
     - ③**左右バウ・スプレー**：喫水左右チャインから外側上向きへ跳ね上げ、旋回バンク側・ドリフト・波越え・ブースト時に強調。非アクティブ時は更新・描画を停止（`clearSpray()`）。
     - 飛びかかり時の**大水柱バースト**（`triggerWaterColumnBurst`）も同じ `160` 粒プールで 0 DC 追加描画。
  2. **ホオジロザメ 3段階脅威・追跡AI・飛びかかりゲームオーバー演出**:
     - 純粋ロジック（`islandWatercraftLogic.ts`）に `stepIslandSharkAi` / `startIslandSharkBreach` / `resetIslandSharkAi` と 3段階判定を実装：警戒圏 `28m`（赤い脈動ビネット＋緊迫低音パルス＋一時追跡・最高速 `14.2m/s ≈ 51km/h`・浅瀬 `+10.5m` 維持）、危険圏 `16m`（逃走基準 `38km/h` 未満かつ非ブーストで `1.65s` 滞在すると限界到達で飛びかかり発動）、直撃圏 `4.2m`（即飛びかかり発動）、振り切り回避（危険圏侵入後に `22m` 外へ抜けると「サメを ふりきった！」＋ブースト `+25%` 回復、`6.0s` クールダウン）。
     - 約 `1.4s` の飛びかかり演出（操作ロック・チャレンジタイマー停止・放物線跳躍 `-1.85m → +3.8m`＋ピッチ＆ひねり・大水柱・衝撃＆咬みつき音・カメラシェイク＆フォーカス）後に専用ゲームオーバーオーバーレイを表示。
     - チャレンジ中は「もう1かい チャレンジ／コースを えらぶ／さんばしへ もどる」、フリーライド中は「もう1かい うみへ でる／さんばしへ もどる」で即安全復帰（所持金ペナルティなし、再スタート時はサメ初期位置リセット＋無敵猶予 `2.2s`）。
  3. **水上バイク搭乗中の上部 HUD 重なり解消**:
     - 搭乗中は通常探索用 `.gameplay-top-hud`（コイン・再配置・景観・エリア/チケット・バフ・TA）を一時非表示化し、下船時に完全復元。
     - `.island-wc-hud-top` を `.gameplay-top-hud` と同じ安全水平レーン（`left: 178px; right: 318px`）へ整理し、トーストは `.is-watercraft-toast`（`top: 156px`）で分離。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND2a-2`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（実装・Node 単体テスト・自動品質監査 0 エラー / 0 警告完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: PHASE 6-ISLAND2a（しおかぜじま 水上バイク＆3コース海上リングチャレンジ＆双眼鏡映り込み修正）
- **追加アセット（無加工配置・非破壊 glTF 検査 PASS）**:
  - `public/assets/island/watercraft.glb`（`watercraft_lite.glb` 配置）：`2,499,744 bytes (2.38 MB)`, `40,089 tris`, Draco なし, `transmission` なし, 埋め込みテクスチャ最大 `1024x1024`, World BBox `(1.243, 1.102, 3.300)`, 底面カバレッジ `OK`（`0 error(s), 0 warning(s)`）。
- **新規ファイル**:
  - `src/gameplay/islandWatercraftLogic.ts`（純粋TS・DOM/Three.js依存0：水上慣性・ドリフト旋回・ターボブースト・波連動ピッチ/ロール・浅瀬/桟橋/船/外周境界押し戻し・サメ接近警告＆接触・障害ブイ接触・フリーライド＆3コース定義・ランク/初回Sボーナス・後方互換セーブ正規化）
  - `src/world/islandWatercraftVisuals.ts`（`placementHelper.ts` 経由の桟橋東側フローティングドック＆ひらがな案内看板、`import.meta.env.BASE_URL` 遅延ロード `watercraft.glb`、V字航跡＋96粒ゼロアロケーション白水しぶき、現在目標リング/次リング予告/3Dガイド矢印、赤白障害ブイ14基＆外周ブイ16基 `InstancedMesh`、`castShadow=false`）
  - `src/ui/IslandWatercraftHud.tsx`（タイム・コンボ・現在/合計リング・速度・ブーストゲージ・ドリフト/サメ警告・桟橋帰還ボタン）
  - `src/ui/IslandWatercraftModal.tsx`（4モードコース選択モーダル＆ランク/タイム/最大コンボ/初回Sボーナス表示リザルト画面）
- **変更ファイル**:
  - `src/gameplay/islandBinocularsLogic.ts`、`src/world/islandTreasureProps.ts`、`src/world/islandAreaBuilder.ts`、`src/systems/saveSystem.ts`、`src/gameplay/homeGarageSystem.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装要点**:
  1. **双眼鏡の鏡筒映り込み・視界遮り修正（REFDB63002.jpg）**: 覗き込み中 `setBinocularsVisible(false)` で双眼鏡 3D モデルを非表示化し、`computeBinocularCameraPosition` で前方 `+0.58m`・上方 `+0.18m` へ微調整。解除時に `visible = true` 復元。
  2. **桟橋の水上バイク係留ドック＆乗降システム**: 桟橋東側海面（`X=-25.5, Z=46.0`）に木製フロートドック＋4係留杭＋案内看板を `placementHelper.ts` で接地＆コライダー登録。`すいじょうバイクに のる` でシート跨がり姿勢（`Driving`）へ搭乗、いつでも `さんばしへ もどる`（またはドック近接 E/F）で乾いた桟橋上（`(-30.8, 0.55, 46.0)`）へ安全復帰。
  3. **本格水上操縦物理・演出・サウンド**: 水上慣性＆ドラッグ、旋回バンク＆加速船首ピッチ、高速ドリフト旋回（ブーストゲージ回復）、ターボブースト（最高速 UP・FOV 55°→67°・白水しぶき強化）、浅瀬/桟橋/海賊船/外周ブイ押し戻し、ホオジロザメ警告＆接触弾き、V字航跡＋96粒スプレー、Web Audio 速度/ブースト連動ジェットエンジン音・波切り音・コンボ音階上昇リング音・衝突音・完走ファンファーレ。
  4. **3コース海上リングチャレンジ＆フリーライド＆後方互換セーブ**:
     - `フリーライド`（時間無制限）
     - `かんたん（ビーチ・スプリント）`：9リング・S基準 `21.0s`（初回S `+¥500`）
     - `ふつう（しま 1しゅう）`：15リング・S基準 `34.0s`（初回S `+¥800`）
     - `むずかしい（エキスパート・スラローム）`：17リング＋赤白障害ブイ14基・S基準 `36.0s`（初回S `+¥1,200`）
     - `src/systems/saveSystem.ts` へ `islandWatercraft?: { bestTimesMs; bestRanks; firstSBonusClaimed }` を後方互換追加。
- **検証結果**:
  - **`python3 scripts/quality_guard.py --changed`**: `Scanned src/ files: 154 | Target files: 14`、`value_cycles=0, target_type_cycles=0`、**`Summary: 0 error(s), 0 warning(s)`**。
  - **`python3 scripts/quality_guard.py --glb public/assets/island/watercraft.glb`**: **`0 error(s), 0 warning(s)`**。
  - **Node 単体テスト（`node --experimental-strip-types`）**: 全 6 スイート **`PASS`**（双眼鏡前方/上方カメラ、3コース全リング＆障害ブイ海深/外周/非重複クリアランス、加速/水上慣性/ドリフトゲージ回復/ターボ最高速/バンク物理、境界/障害ブイ/サメ警告＆接触、リング通過/コンボ/ブースト回復/ランク＆初回Sボーナス1回限定、`saveSystem.ts` 旧セーブ後方互換＆破損値正規化）。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND2a`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（実装・GLB検査・Node単体テスト全6件・自動品質監査 0 エラー / 0 警告完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）
- **CI 型修正（`FIX-ISLAND2a-TS`）**: `src/engine/scene.ts:7752` の `TS2339`（`MinimapGateTarget` に存在しない `isFinish` 参照）を既存プロパティ `out.targetGate.kind`（`'goal' | 'checkpoint'`）へ統一修正し、`caf0d23` 変更 14 TS/TSX ファイルの横展開点検（追加型エラー 0 件）および `python3 scripts/quality_guard.py --changed`（0 error / 0 warning）を完了（ビルド表記 `PHASE 6-ISLAND2a` 維持）。

### 作業ID: PHASE 6-ISLAND1b（しおかぜじまの遊び要素：たからさがし全8種・灯台そうがんきょう・ビーチチェア/ベンチ着座・島専用環境音）
- **新規ファイル**:
  - `src/gameplay/islandTreasureLogic.ts`（純粋TS・依存0：全8種カタログ・距離段階センサー・二重報酬＆コンプリートボーナス防止・NPCヒント＆祝福生成・位置連動環境音ミックス）
  - `src/gameplay/islandBinocularsLogic.ts`（純粋TS・依存0：`1x`/`2x`/`4x` ズームFOV・パン係数・ピッチクランプ・方位表記・富士山/サメ/入り江/ビーチ/桟橋/竹芝海方向自動検出）
  - `src/world/islandTreasureProps.ts`（`placementHelper.ts` `PlacementRegistry` 経由で立体PBR宝物7種＋既存 `tresure_chest.glb` オーラ演出・28粒きらめきパーティクルプール・灯台観光用双眼鏡・木製ベンチ3基を接地＆コライダー登録、`castShadow=false`）
  - `src/ui/IslandTreasureBookModal.tsx`（ひらがな併記「たからずかん」モーダル）
  - `src/ui/IslandBinocularsOverlay.tsx`（軽量SVG2眼マスク＋照準＋方位＋`1x`/`2x`/`4x`＋ドラッグ/十字ボタン/矢印キー＋ランドマーク自動表示）
- **変更ファイル**:
  - `src/world/islandAreaConfig.ts`、`src/world/islandGlbAssets.ts`、`src/world/islandAreaBuilder.ts`、`src/data/islandDialogues.ts`、`src/systems/saveSystem.ts`、`src/gameplay/homeGarageSystem.ts`、`src/gameplay/streetLife.ts`、`src/player/playerController.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装要点（4本柱）**:
  1. **本格「たからさがし」（全8種・5スポット分散）**:
     - さんばし＆あんないじょ1種（ボトル ¥200）、しろすなビーチ2種（ほらがい/しんじゅ ¥200）、ヤシのもり2種（きんメダル/せきばん ¥200）、しおかぜとうだい1種（ガラスだま ¥200）、かいぞくのいりえ2種（コンパス ¥200・目玉「でんせつの かいぞくおうの たからばこ」¥500）。全8種初回コンプリートボーナス ¥1,000。
     - 距離連動センサー（28〜16m青緑・16〜6m黄・6m以内金色＋きらめきパーティクル＆ソナー音・全発見後「ぜんぶ みつけたよ！」静穏化）、発見カード、たからずかん、NPCヒント連携（案内所選択肢＋観光客5名）、`saveSystem.ts` 後方互換（`islandTreasure?: IslandTreasureSaveRecord`）。
  2. **しおかぜ灯台「観光用そうがんきょう」**:
     - 展望デッキ南西角 `(-5.6, -29.2)` に `placementHelper.ts` 経由で接地＆円柱コライダー登録。ズーム `1x/2x/4x`・パン＆チルト（ドラッグ/十字ボタン/矢印キー）・富士山/ホオジロザメ/海賊の入り江/ビーチ/桟橋/竹芝海の自動ミニラベル・`もどる`/`Escape`/エリア移動で完全復帰。
  3. **島のビーチチェア＆ベンチ着座（計11席）**:
     - `beach_chair.glb` 8脚（実測 `1.02×0.76` コライダー修正・座面高さ補正 `-0.11m`・後傾 `-0.22 rad`・陸側安全起立）＋木製ベンチ3基（案内所前・灯台展望デッキ・ヤシのこみち）を着座対応。
  4. **島専用の環境音強化（Web Audio プロシージャル）**:
     - 波音・海風・ランダム間隔ウミネコ鳴き声を常設バス＋ゼロアロケーションで構築。砂浜/桟橋付近は波音強め、ヤシの森/灯台高台は海風・鳥強めに軽量ミックス。エリア切替・ミュート・`visibilitychange`・ポーズ・`dispose()` で即時停止・クリーンアップ。
- **検証結果**:
  - **`python3 scripts/quality_guard.py --changed`**: `Scanned src/ files: 150 | Target files: 18`、`value_cycles=0, target_type_cycles=0, preexisting_type_cycles=2`、**`Summary: 0 error(s), 0 warning(s)`**。
  - **Node 単体テスト（`node --experimental-strip-types`）**: 全 8 スイート **`PASS`**（8宝物接地・障害物非干渉 / センサー段階 / 二重報酬＆ボーナス1回防止 / NPCヒント＆祝福 / `saveSystem` v1後方互換 / 環境音ミックス / 双眼鏡FOV・クランプ・方位・ランドマーク検出 / 11席起立安全座標）。
- **ビルド表記**: `BUILD: PHASE 6-ISLAND1b`（`App.tsx` / `DebugHud.tsx`）
- **検証ランク**: **状態B**（実装・Node 単体テスト全 8 件・自動品質監査 0 エラー / 0 警告完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: FIX-ISLAND1a-2（しおかぜじま 残課題5点修正：海進入防止・案内所床＆壁・灯台ドア＆石段・サメ水中回遊）
- **変更ファイル**: `src/world/islandAreaConfig.ts`、`src/world/islandStructuresAndProps.ts`、`src/world/islandLife.ts`、`src/world/islandGlbAssets.ts`、`src/engine/scene.ts`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`docs/PROGRESS.md`
- **原因特定と修正要点**:
  1. **深い海への進入防止（①）**:
     - **原因**: 旧海岸線 OBB（40分割）の桟橋開口スキップ（`mx∈[-41.5,-26.5]`）が広く、桟橋付け根スロープ脇や先端の乗船開口部から海へ落下・進入できた。また毎フレームの連続水深クランプが存在しなかった。
     - **修正**: `islandAreaConfig.ts` にゼロアロケーション連続ガード `clampIslandPlayerToSafeLand` / `isPointInIslandPierWalkZone`（`ISLAND_SHORE_CLAMP_MARGIN_M = 0.35m`・`ISLAND_MIN_WALKABLE_SAND_Y = 0.20m` 二重担保・桟橋安全矩形 `X∈[-39.62,-28.38], Z∈[25.5,55.55]`）を追加し、`scene.ts` の `resolveHorizontalCollision`（島分岐）へ統合。押し戻し時は操作ロックなしで `3.2s` クールダウン付きトースト（`🌊 ここから さきは ふかい うみ だよ！`）を表示。`islandStructuresAndProps.ts` では桟橋付け根手すり（`island_pier_ramp_rail_w`/`e`）・先端水際ガード（`island_pier_tip_water_guard`）・48分割海岸リング＆左右接続 OBB（`island_pier_shore_join_w`/`e`）で隙間を完全封鎖。案内所アプローチ動線との干渉解消のため `ISLAND_MAP_BOARD_POS` を `z: 28.2`、`ISLAND_LANTERNS[4]` を `(-24.2, 31.0)`、`ISLAND_TRAIL_POLYLINES[0]` を陸側安全経路へ微調整。
  2. **案内所の「床めり込み」「正面見えない壁」「係員高さ」解消（②）**:
     - **原因**: ①`sampleIslandGroundY` 内の `h = Math.max(h, 1.4 + hillPlateau * 6.8)` により案内所テラス実測高が `1.40m` になっていた一方、木製デッキが `WalkableSurface` 未登録だったため足が床板にめり込んでいた。②`island_info_center_obb` が `Z = 31.15`（＋プレイヤー半径 `0.38m` → `31.53`）まで張り出し正面デッキ上の接近を遮っていた。
     - **修正**: 単一ソース `ISLAND_INFO_CENTER_LAYOUT`（実測テラス `baseY = 1.40m` 基準：石基礎天端 `1.55m`・正面段差 `1.535m`・木製デッキ `1.67m`［地上 `+0.27m` で砂潜り防止］・カウンター天端 `2.67m`）を新設。`infoProtect` を岸辺スロープ減衰へ追加し南西角の地盤低下を防止、`island_info_deck_walkable` / `island_info_step_walkable` を登録、本体 OBB を `colliderMaxZ = 31.08`（正面デッキ `Z∈[31.08,32.75]` を完全開放・`stopZ = 31.46`）へ後退。`IslandNpcSpec.floorY` を追加し、`island_guide_staff` を `(x:-18.5, z:30.15, floorY:1.67)` へ配置（頭上 `+0.66m` が窓口から自然に見える高さ）。`ISLAND_TICKET_DESK_SPEC` も `(y:1.67, z:32.0)` へ同期。
  3. **灯台ドア浮き・基礎食い込み＆正面石段の足めり込み解消（③）**:
     - **原因**: 八角形石積み基礎の斜面に対してドアが `Z = 3.85` へめり込み上部が円塔との間で宙に浮いていた。また手前石段上面 `8.545m` が `sampleIslandGroundY`（`8.20m`）より高く `WalkableSurface` 未登録かつ灯台 OBB（`Z = -38.5`）が石段中央を塞いでいた。
     - **修正**: 単一ソース `ISLAND_LIGHTHOUSE_LAYOUT` を新設し、八角形基礎を `PI/8` 回転（正面平坦化）、垂直正面（`local Z = +4.30`）の石積み玄関ポーチ本体、非同一平面積層の 3 段石段（`8.20 -> 8.38 -> 8.56 -> 8.74m`、`ΔY = 0.18m`）＋各段 `WalkableSurface` 登録、3 段目天端 `8.74m` に隙間ゼロ接地するドア枠・扉・真鍮ハンドル・庇を配置。コライダーを本体 `island_lighthouse_obb`（`8.4×8.4`, `cz=-43.1`）と玄関ポーチ `island_lighthouse_vestibule_obb`（`Z_max=-38.70`、`stopZ=-38.32`）へ分離し全 3 段を登攀可能化。
  4. **サメの水面下リアル泳ぎ化＆白い V 字航跡（④）**:
     - **原因**: `submergeOffsetY = -0.18m` しか沈めておらず、正規化全高 `1.661m` のほぼ全身が海面上に露出して滑って見えていた。
     - **修正**: `ISLAND_SHARK_ORBIT` に実測比率喫水（`submergeHeightRatio = 0.665`：腹が水面下 `-0.99m` 以下、背びれ先端が `+0.41〜+0.67m` 突出、尾びれ先端が水面付近に覗く）・潜航上下＆ピッチサイクル・体幹ヨースウェイ／ロールを定義し、ゼロアロケーション関数 `computeIslandSharkPoseY` を実装。`Swim` クリップ（`3.917s`, `74ch`）を `timeScale = 1.15` で確実に再生しつつ `sharkBodyPivot` の揺れを補完。水面の単一水色リングを廃止し、純白 V 字航跡（`128×256`、`rotation.y = Math.PI` で先端を背びれ `+Z` 側へ配置）・背びれ/尾びれ白泡リング（`64×64`）・水面下透けシルエット影（`64×128`）へ刷新（全 `depthWrite: false`・`dispose()` 完全解放・毎フレーム GC 確保 0）。
  5. **既存ベタ塗り警告解消・ビルド表記更新（⑤）**:
     - `islandStructuresAndProps.ts`（`navyRoofMat`/`ironMat`/`brassMat`/`lifebuoyWhiteMat` へ共有 PBR インライン指定）と `islandGlbAssets.ts`（一時フォールバック船 2 マテリアルに `quality-guard-ignore` 明記）を整理し警告 0 件化。`DebugHud.tsx` / `App.tsx` のビルド表記を `FIX-ISLAND1a-2` へ更新。
- **検証結果**:
  - **Node 単体テスト（`node --experimental-strip-types`）**: 全 5 スイート **`PASS`**
    1. `[PASS] Test 1`: Shoreline & Water-Depth Guard（外周 72 角度 × 3 距離 = `209` 検査・桟橋許可 6 点・桟橋逸脱クランプ 4 点・全 6 NPC 未クランプ）。
    2. `[PASS] Test 2`: Info Center（`approach=1.357 -> step=1.535 -> deck=1.67`, 正面見えない壁 0, `stopZ=31.46`, `guideHeadAboveCounter=0.66m`, `deckClearance>=0.27m`）。
    3. `[PASS] Test 3`: Lighthouse 3 Steps & Door（`8.20 -> 8.38 -> 8.56 -> 8.74`, 石段上衝突 0, `stopZ=-38.32`, `doorBottom=8.74`）。
    4. `[PASS] Test 4`: Shark Waterline（81 サンプル、`belly<=-0.99m`, `dorsal=[0.41, 0.67]m`, 胴体中心常時水没・尾びれ上端常時水面突出）。
    5. `[PASS] Test 5`: Pier-Shore OBB Continuity & Trail Clearance（`0 / 195` 衝突、`0` クランプ）。
  - **`python3 scripts/quality_guard.py --changed`**: `Scanned src/ files: 145 | Target files: 7`、`value_cycles=0, target_type_cycles=0, preexisting_type_cycles=2`、**`Summary: 0 error(s), 0 warning(s)`**。
- **検証ランク**: **状態B**（実装・Node 単体テスト全 5 件・自動品質監査 0 エラー / 0 警告完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: INFRA-QUALITY-GUARD（共通配置ヘルパー・自動品質監査スクリプト・AGENTS.md 恒久ルール導入）
- **新規ファイル**: `src/world/placementMath.ts`、`src/world/placementHelper.ts`、`scripts/quality_guard.py`、`AGENTS.md`
- **変更ファイル**: `src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **実装要点**:
  1. **共通配置ヘルパー**:
     - `src/world/placementMath.ts`（純粋 TypeScript・依存 0）：9 点フットプリント最小地面高さ `sampleFootprintMinGroundY`、傾斜差連動埋め込み＆任意海面波頂点クリアランス検証 `computeGroundedPlacementY`。
     - `src/world/placementHelper.ts`（`three` / `CollisionWorld` は `type`-only import・循環参照 0）：`collider` 引数を必須 discriminated union（`box` / `cylinder`［外接正方形 OBB 変換］ / 非空理由必須 `none`）とした `placeGroundedObject`、および一括有効/無効/破棄管理 `PlacementRegistry`。
  2. **自動品質監査スクリプト（`scripts/quality_guard.py`, Python 3 標準ライブラリのみ）**:
     - コード監査モード（`--changed` / `--files` / `--all`）：`src/` 全体 Tarjan SCC（破損 import・値レベル循環参照・対象ファイル接触型循環）、TS 静的検査（未使用 import・`SharedPbrTexturePack` 不正プロパティ・`BASE_URL` なし `'/assets/'` 直書き）、ベタ塗り単色 `MeshStandardMaterial` ガード、ワールド配置ファイルの当たり判定漏れガード。
     - GLB 非破壊検査モード（`--glb`）：実バイト数・三角形数・Draco 必須・`KHR_materials_transmission`・アニメ一覧・埋め込み PNG/JPEG/WebP 実解像度・ワールド変換後 BBox & `minY` 原点ズレ・底面空洞リスク `OPEN_BOTTOM_RISK`。
  3. **恒久開発ガード（`AGENTS.md`）**：Git/PR 運用、`npm` コマンド禁止、3D 配置・GLB 導入の鉄則、push 前必須ゲート、保護対象（`BASE_URL`・`saveSystem.ts`・`index.html` エラーバナー・M1 iPad Air 最適化基準）を明文化。
  4. **既存挙動の完全保護**：既存の 3D 配置・ゲームロジック・`index.html`・`src/systems/saveSystem.ts` は無変更。ビルド表記のみ `INFRA-QUALITY-GUARD` へ更新。
- **検証結果**:
  - **Node 単体テスト（`node --experimental-strip-types`）**: `[PASS]`（`placementMath.ts` 平坦・斜面・回転 9 点サンプリング／埋め込み上限／海面クリアランス安全・境界・危険判定、`placementHelper.ts` `box`/`cylinder`/`none`/空理由・空 ID 例外/`setAllCollidersEnabled`/`dispose`）。
  - **`python3 scripts/quality_guard.py --changed`**: `Scanned src/ files: 145 | Target files: 4`、破損相対 import `0`、`value_cycles=0`、`target_type_cycles=0`（既存他ドメイン型循環 `2` 件を INFO 表示）、`SharedPbrTexturePack valid props loaded: 12`、`0 error(s), 0 warning(s)`（B/C/D のネガティブ自己テストも全件検出 PASS）。
  - **`python3 scripts/quality_guard.py --glb`**:
    - `gray_big_rock.glb`: `4,435,900 B (4.23 MB)`, `34,969 tris`, 画像 3 枚 `1024x1024`, `[WARN] ORIGIN_MINY_OFFSET (minY=-10.094)`, `ratio_vs_bbox=6.51%` → **`[WARN] OPEN_BOTTOM_RISK`**。
    - `beach_chair.glb`: `257,264 B (0.25 MB)`, `728 tris`, 画像 `256x128`/`512x256`, `[WARN] ORIGIN_MINY_OFFSET (minY=0.080)`, `ratio_vs_bbox=13.86%` → `OK`。
    - `tresure_chest.glb`: `2,382,244 B (2.27 MB)`, `16,110 tris`, 画像 3 枚 `1024x1024`, `[INFO] KHR_materials_pbrSpecularGlossiness`, `ratio_vs_bbox=66.19%` → `OK`。
- **検証ランク**: **状態B**（実装・Node 単体テスト・自動品質監査・GLB 実証検査完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: FIX-ISLAND1a（しおかぜじま 浮き岩・全コライダー・桟橋チラつき・観光マップ看板・NPC会話接続修正）
- **新規ファイル**: `src/data/islandDialogues.ts`
- **変更ファイル**: `src/world/islandAreaConfig.ts`、`src/world/islandGlbAssets.ts`、`src/world/islandTextures.ts`、`src/world/islandStructuresAndProps.ts`、`src/world/islandLife.ts`、`src/world/islandAreaBuilder.ts`、`src/gameplay/streetLife.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`docs/PROGRESS.md`
- **原因特定と修正要点**:
  1. **浮き岩・中空底面露出・空中浮遊アーチ岩の廃止（①）**:
     - **原因**: `gray_big_rock.glb` は底面が開いた中空メッシュかつ外周リムに最大 `14.9%` の切り欠き（幅10m換算で約 `1.49m`）があり、さらに `cove_rock_arch_cap` が `yOffset: +4.5m` で頭上に浮いていた。斜面上の崖岩も中心1点の `sampleIslandGroundY` 基準だったため、低い斜面側で最大 `+3.68m` の隙間が発生していた。
     - **修正**: `cove_rock_arch_cap` を完全撤去し、入り江入口は左右2基の巨岩を深く地面に埋める「岩の門（`cove_rock_gate_n` / `cove_rock_gate_s`）」へ変更。9点フットプリント最小高 `minGroundY` から `max(1.25, min(2.25, max(embedDepth, targetWidth * 0.185)))` を引いて接地する `sampleIslandRockFootprintGround` / `resolveIslandRockTransform` を単一ソース化し、`pitch/roll = 0`・`DoubleSide` 強制で全15基を完全接地（全岩で最上リム切り欠きが `minGroundY` より `0.25m` 以上地中）。
  2. **島内コライダー漏れ・めり込みの全面修正（②）**:
     - **原因**: GLBロード完了前の未登録、および灯台高台擁壁・スロープ左右石積み擁壁・海賊の入り江木箱/樽/石台座/看板・マップ看板・桟橋ボラード/サイン柱・ランタン支柱のコライダー自体が未登録だった。
     - **修正**: 隔離済み `islandArea.collisionWorld` へ以下を登録（計 **78** テスト対象コライダー＋既存ヤシ26・広葉樹22・桟橋手すり4・海岸境界OBB38）：巨岩 **15基**（ロード完了前に即時登録・実寸 `0.82/0.68` 係数）、パラソル **6**、チェア **8**、宝箱 **1**、桟橋ボラード **4**、桟橋サイン柱 **1**、マップ看板 **1**、案内所 **1**、灯台本体 **1**（`9.0×9.0`）、展望デッキ石積み擁壁・手すり **6辺**（南石段入口 `X∈[-4.0, +4.0]` と北デッキ上 `Y=8.2` 通行は開放）、灯台スロープ左右石積み擁壁 **10ブロック**、灯台看板（支柱＋）**1**、入り江看板 **1**、宝箱石台座 **1**、木箱 **3**、樽 **3**、ランタン支柱 **15**。散策路上の干渉解消のため `ISLAND_MAP_BOARD_POS.z` を `30.6`、`ISLAND_LANTERNS[5].z` を `30.8` へ微調整。
  3. **桟橋側面の Z ファイティング解消（③）**:
     - **原因**: 桟橋甲板と左右縁ビームの上下面・前後面が同一平面付近で重なり、海底杭の上端が甲板内部へ突き抜け、先端角の手すり柱とレールが二重生成されていた。
     - **修正**: 甲板（`X∈[-39.68,-28.32], Y∈[0.30,0.55], Z∈[34.04,55.96]`）、左右縁ビーム（`Y∈[0.27,0.58], Z∈[33.98,56.02]`）、南北端キャップ（`Y∈[0.28,0.56], Z=33.94/56.06`）、陸上接続スロープ（`Z≤33.82`、上面 `-0.02m` オフセット）をすべて `≥2cm` 分離。海底杭は上端 `Y=+0.28m`（甲板下面 `+0.30m` より下）へ短縮し、先端手すりの角柱/角レール重複を除去。案内所側壁・展望デッキ手すりの角干渉も解消。
  4. **「しおかぜじま マップ」看板の本格描き込み（④）**:
     - **原因**: `islandSignAtlas` の右下 `244×116` 区画に緑の楕円と点2つだけで描かれていた。
     - **修正**: `1024×512` 専用 `islandMapBoardTex` を新設し、`ISLAND_OUTLINE_POLYGON` と `ISLAND_TRAIL_POLYLINES` から正確に描いた島シルエット・白砂ビーチ・緑の森・岩場・桟橋と海賊船・石段・主要5スポットのピル型ひらがなラベル・赤い現在地ピン **`📍 いま ここ！`**・北向きコンパス（`N / きた`）・**`🗻 ふじさん`** 方向・右側みどころ凡例パネルを実装（案内所内ポスター・外置き看板の両方へ適用）。
  5. **NPC 会話の回帰点検＆しおかぜじま全 6 名会話接続（⑤）**:
     - **点検結果**: 竹芝エリア（店員5名・観光客14名）の会話判定・`TAKESHIBA_DIALOGUES`（`76/76` 組合せ正常）・`NpcDialogueSession` にコード上の回帰はなし。一方、しおかぜじまは `islandLife.ts`・`islandAreaBuilder.ts`・`scene.ts` の会話ハンドラ・専用会話データ・`TouchControls.tsx` がすべて未接続だった。
     - **修正**: `src/data/islandDialogues.ts`（案内係1名＋観光客5名、選択肢・朝昼夕夜バリエーション・`resolveIslandAreaLabel`）を新設し、`islandLife.ts`（`findNearestTalkableNpc`［案内係 `4.4m` / 観光客 `3.4m`］・`beginNpcDialogue`・`endNpcDialogue`・会話中停止＆プレイヤー向き直り＆終了後復帰）、`islandAreaBuilder.ts`、`streetLife.ts`（エリア切替時 `clearPrompt()`）、`scene.ts`（3エリア分岐・移動入力自動閉鎖・航海中閉鎖・夜間係数同期）、`TouchControls.tsx`（島でも `💬 はなす` 表記）を完全接続。
- **循環参照・静的監査・Node スモークテスト結果**:
  - Python Tarjan SCC（`src/` 全 `143` TS/TSX ファイル）：破損 TS/TSX 相対インポート **`0`** 件、値レベル循環参照 **`0`** 件、変更/関連 `26` ファイルの型含む循環参照 **`0`** 件（既存の他ドメイン型循環2件は無変更）。
  - Python 静的 TS 監査：未使用インポート **`0`** 件、`index.html`・`src/systems/saveSystem.ts` 無変更。
  - Node v22 `--experimental-strip-types` 単体テスト全件 PASS：
    - 岩接地：15/15 基で最上リム切り欠きが `minGroundY` より `-0.25m` 以上地中、浮遊アーチ岩なし、中心地上高 `> +0.5m`。
    - コライダー＆動線：78 基アクティブ、市街地側リーク `0`、散策路 `0 / 154` サンプル衝突。
    - 桟橋 Z ファイティング：甲板・縁ビーム・端キャップ・杭・スロープすべて `≥ 2cm` 分離（`pilingTopY=0.28 < deckBottomY=0.30`）。
    - NPC 会話：しおかぜじま `24/24`（案内係窓口距離 `2.50m <= 4.4m`）、竹芝 `76/76`。
- **検証ランク**: **状態B**（コード実装・循環参照 0 件・静的監査・Node 単体テスト完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: PHASE 6-ISLAND1a（しおかぜじま リアルGLB＋PBR構築・竹芝⇄島往復航路・全体マップ3タブ対応）
- **追加・採用 GLB（無加工配置）＆非破壊 glTF ヘッダ検査結果**:
  | ファイル名 | 実バイト数 | 三角形数 | Draco | `transmission` | 正規化/採用結果 |
  | :--- | ---: | ---: | :---: | :---: | :--- |
  | `public/assets/island/beach_umbrella.glb` | 149,800 B | 3,832 | なし | なし | 採用（高さ `2.75m` 正規化 × 6基） |
  | `public/assets/island/beach_chair.glb` | 257,264 B | 728 | なし | なし | 採用（raw `0.10m` → 高さ `0.85m` 正規化 × 8脚） |
  | `public/assets/island/beach_ball.glb` | 116,616 B | 3,648 | なし | なし | 採用（高さ `0.52m` 正規化 × 4個） |
  | `public/assets/island/tresure_chest.glb` | 2,382,244 B | 16,110 | なし | なし | 採用（幅 `1.35m` 正規化、`KHR_materials_pbrSpecularGlossiness` 互換変換） |
  | `public/assets/island/gray_big_rock.glb` | 4,435,900 B | 34,969 | なし | なし | 採用（raw `minY=-10.094` → `0` 接地補正・幅 `5.8〜12.8m` × 16基） |
  | `public/assets/island/great_white_shark.glb` | 1,266,928 B | 3,690 | なし | なし | 採用（`+PI/2` X回転ガードで水平化・全長 `5.0m`・`Swim` 再生回遊） |
  | `public/assets/buildings/mount_fuji_volcano_wide_area_model_-_japan.glb`（共有） | 2,281,076 B | 8,192 | なし | なし | 既存ファイルとバイト完全一致のため重複コピーせず共有（幅 `520m` 遠景フォグON） |
  | `public/assets/bayside/pirate_ship.glb`（共有） | 3,879,236 B | 74,146 | なし | なし | 竹芝と共有（全長 `20.5m`・桟橋停泊＆往復航海演出） |
  | `beach_cave_-_rerun.glb`（不採用） | 6,147,988 B | 159,590 | なし | なし | 個別採用ガード（80,000 tris 超過）により見送り、`gray_big_rock.glb` アーチで代替 |
  | `park_rocks_wall.glb`（不採用） | 2,889,644 B | 689,451 | **あり** | なし | 個別採用ガード（80,000 tris 超過＆Draco必須）により見送り、巨岩＋石積み擁壁で代替 |
- **新規モジュール（厳密 DAG / 循環参照 0）**:
  - `src/world/islandAreaConfig.ts`、`src/world/islandTextures.ts`、`src/world/islandTerrainAndOcean.ts`、`src/world/islandStructuresAndProps.ts`、`src/world/islandGlbAssets.ts`、`src/world/islandLife.ts`、`src/world/islandAreaBuilder.ts`
- **変更ファイル**:
  - `src/world/takeshibaBaysideFloraAndProps.ts`、`src/world/takeshibaBaysideTextures.ts`、`src/world/takeshibaBaysideConfig.ts`、`src/world/timeOfDay.ts`、`src/world/mapPoiRegistry.ts`、`src/gameplay/takeshibaCruiseSystem.ts`、`src/gameplay/trainTransitSystem.ts`、`src/gameplay/index.ts`、`src/systems/saveSystem.ts`、`src/engine/scene.ts`、`src/ui/CruiseTicketModal.tsx`、`src/ui/FullAreaMapModal.tsx`、`src/ui/Minimap.tsx`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **海面・波頂点安全クリアランス**:
  - 海面基準 `Y = -1.25m`、沖合最大波振幅 `+0.22m`（最悪波頂点 `Y = -1.03m`）。
  - 木製桟橋上面 `Y = +0.55m` / 下面 `Y = +0.27m`（最悪波頂点比 **`+1.30m`**）、白砂歩行限界 `Y >= +0.20m`（最悪波頂点比 **`+1.23m`**）。
- **監査・Node スモークテスト結果**:
  - Tarjan SCC（`src/` 全 `141` ファイル）：破損相対インポート `0` 件、値レベル循環参照 `0` 件、島/竹芝/マップ/UI 領域の型含む循環参照 `0` 件。
  - 静的 TS 監査：未使用インポート `0` 件、不正 `sharedPbr.*` 参照 `0` 件、新規7ファイル未使用ローカル/関数 `0` 件、`index.html` 無変更。
  - Node `--experimental-strip-types` スモークテスト全項目 PASS（地形/波クリアランス・灯台スロープ最大勾配 `24.1°`、3エリア切替＆島電車ガード、往復航路・スキップ・`¥0` 無料帰還救済・夜間ボーナス誤付与防止、`saveSystem.ts` v1 後方互換、3タブマップ＆6 POI）。
- **検証ランク**: **状態B**（コード実装・GLB無加工配置＆非破壊検査・循環参照0件・静的監査・Nodeスモークテスト完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: FIX-OCEAN1-POLISH2（クジラ毎ジャンプ大水しぶき強化＋花火見えないバグ完全根治＋夜景ビル群本格リアル化）
- **変更ファイル**: `src/world/takeshibaCruiseEvents.ts`、`src/world/takeshibaCruiseBoats.ts`、`src/world/takeshibaOceanVisuals.ts`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`docs/PROGRESS.md`
- **実装要点**:
  1. **花火「どう見回しても全く見えない」バグの根本原因と完全根治**:
     - **真因**: ①`fwMesh` が手書き `InstancedBufferGeometry` ＋カスタム `ShaderMaterial`（動的 `InstancedBufferAttribute` 4 本、`viewMatrix` 行展開、`toneMapped` 未設定、`SRGBColorSpace` テクスチャの `#include <colorspace_fragment>` 欠落）依存で、iOS Safari WebGL2 / ANGLE Metal で描画されず、一方の海面反射のみ plain uniform `uFirework*` で点灯していたこと。②`FIREWORK_SCHEDULE` が疎（10 発）・高抵抗（`0.968^60` で実径縮小）かつ発射方向が東側空き海域や帰路背面寄りになっていたこと。③`overview` カメラの初期 `lookAtY` が `_worldShipCenter.y + 3.0`（俯角 `-4.0°`）で上空余白が狭かったこと。
     - **修正**: カスタム GLSL / `Points` / `instanceColor` を全廃し、3 面直交クロスカード（XY/YZ/XZ）× **7 色別共有 `MeshBasicMaterial` `InstancedMesh`**（`FW_BUCKET_CAPACITY=220`, `fog: false`, `toneMapped: false`, `depthWrite: false`, `AdditiveBlending`, `frustumCulled = false`）＋ **8 基プール `THREE.Sprite` 中心ブルームハロー**（同フラグ）へ全面刷新。全 16 発（菊型・冠菊型・二重芯＋フィナーレ 3 連発）を船前方距離 **`72〜102m`**・横幅 **`±20m`**・海面高度 **`25〜44m`**・実径 **`24〜36m`** クラスに配置し、`overview` カメラの初期 `lookAtY` を `+3.9` へ引き上げ。
  2. **クジラの全 3 回ジャンプ毎の大水しぶき＆水柱・波紋・着水音強化**:
     - `WHALE_JUMPS` 3 段（Jump 0: `+7.8m`, Jump 1: `+11.6m`, Jump 2: `+8.8m`）それぞれに **`whaleJumpTakeoffFired` / `whaleJumpLandingFired`** と過去ジャンプ着水漏れ防止ガードを導入。
     - **飛び出し時**: 水柱 2 本（`5.8〜7.6m`）・白波リング 2 重（直径 `16〜22m`）・飛沫 32 粒。
     - **空中〜降下中**: 体長 `-7.5〜+7.5m` 沿いの白い水滴トレイル（`0.028s` 間隔 × 5 粒）。
     - **着水時（毎回）**: 純白 `MeshBasicMaterial` 3 層水柱プール（中央高さ **`12.5〜15.8m`**, 幅 `9.5〜12.5m`＋前後サブ水柱）・3 重白波リングプール（**半径 `14〜22m` / 直径 `28〜44m`**, 滑らか透明度減衰）・放射飛沫 **`72〜96` 粒**・`onWhaleSplash()` 毎ジャンプ再生（全 3 回発火）。
  3. **対岸東京湾の夜景ビル群・航空障害灯・東京タワーの本格リアル化**:
     - 粗い単色格子テクスチャを廃止し、共有 512px 昼ガラスカーテンウォール＋**4 種 512px 夜景ファサード `emissiveMap`**（クール系オフィス帯・暖色タワマン・複合ホテル＋スカイラウンジ・ウォーターフロント中層、屋根 UV 参照四隅は純黒 `#000000` 固定）へ刷新。`emissive` は白乗算で色温度を維持。
     - **3 層構成・全 78 棟**（前列中層 `Z∈[-278,-296]`、中列 `Z∈[-300,-338]`、後列超高層 `Z∈[-342,-396]`、`X≈-96` 東京タワー視界コリドー開放）を 4 建築タイプ（セットバック/ポディウム/ペントハウス/アンテナ付き）の `InstancedMesh` 4 DC へ集約。
     - 屋上隅・アンテナ先端にゆっくり交互点滅する**赤い航空障害灯（2 位相 `InstancedMesh` 計 2 DC、`fog: false`・`toneMapped: false`・`depthWrite: false`・昼間非表示 0 DC）**を配置（Phase A: 26 基、Phase B: 29 基）。
     - **東京タワー風ランドマーク**を 2 段カーブ 4 本脚・X 字ブレース・赤白交互トラス・専用展望台ガラス照明メッシュ（3 DC）へ精細化し、先端・デッキ隅へ赤色障害灯を追加。
- **循環参照・静的監査・Node スモークテスト結果**:
  - Python Tarjan SCC（`src/` 全 135 ファイル）：破損相対インポート `0` 件、値レベル循環参照 `0` 件、変更/竹芝/ゲームプレイ/UI 領域の型含む循環参照 `0` 件。
  - 変更 TS 3 ファイルの未使用インポート/ローカル監査：`0` 件。
  - Node v22.23.5 `--experimental-strip-types` スモークテスト（`three` モックローダ経由）：
    - `[PASS] Fireworks`: `launches=16`, `bursts=16`, `maxActiveBuckets=5`, `maxActiveParticles=283`, `maxActiveHalos=1`, `inViewStarSamples=91737`（単発孤立 `Shell#0` 実測水平開花径 `24.3m`、`t=2.50s`）。全メッシュ/スプライト `fog: false` / `toneMapped: false` / `depthWrite: false` / `frustumCulled: false` 確認・非クルーズ時完全非表示確認。
    - `[PASS] Whale 3-jump splashes`: `calls=1`, `splashes=3`, `maxColHeight=15.8m`, `maxRingRadius=22.0m`, `maxActiveSpray=199`。全水柱・波紋・飛沫 `depthWrite: false` / `frustumCulled: false` 確認。
    - `[PASS] Skyline`: `archetypes=4`, `buildings=78`, `beaconsA=26`, `beaconsB=29`, `tokyoTowerParts=3`。昼夜切替＆点滅アニメーション＆航空障害灯 `fog: false` / `toneMapped: false` / `depthWrite: false` 確認。
- **検証ランク**: **状態B**（コード実装・循環参照 0 件・静的監査・Node スモークテスト完了。環境制約により `npm run build` / `npx tsc` および iPad Air 第5世代実機確認［状態C・D・E］は未実施）

### 作業ID: FIX-OCEAN1-POLISH（クルーズのイルカ＆クジラ本物GLB差し替え＋花火見えないバグ根本修正＋水しぶき＆航跡リアル化）
- **追加アセット（無加工配置）＆非破壊 glTF ヘッダ検査値**:
  - `public/assets/bayside/dolphin.glb`：`2,079,180` bytes（1.983 MB）、`15,530` tris、Draco なし、`transmission` なし、`extensionsRequired: ['KHR_materials_pbrSpecularGlossiness']`（`loaders.ts` 互換プラグインで `MeshStandardMaterial` へ安全変換）、アニメ 0 本、World BBox `(0.318, 0.512, 0.741)`、静止ジャンプ弧を `+0.30 rad` 水平補正し全長 **`2.80m`**（レーン係数 `0.93〜1.06` → `2.60〜2.97m`）へ正規化。共有クローン 4 体。
  - `public/assets/bayside/blue_whale.glb`：`3,784,260` bytes（3.609 MB）、`2,424` tris、Draco なし、`transmission` なし、アニメ 1 本（`Swimming`, `4.125s`, 24-joint スキン）、World BBox `(672.85, 334.64, 1466.26)`、全長 **`20.0m`**（`scale ≈ 0.01364`）へ正規化。`SkeletonUtils.clone` ＋ `AnimationMixer` 再生。
- **変更ファイル**: `src/engine/loaders.ts`、`src/world/takeshibaCruiseEvents.ts`、`src/world/takeshibaCruiseBoats.ts`、`src/world/takeshibaAreaBuilder.ts`、`src/gameplay/takeshibaCruiseSystem.ts`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`docs/PROGRESS.md`
- **実装要点**:
  1. **イルカ＆クジラ本物 GLB 差し替え（遅延ロード＆フォールバック維持）**:
     - Three.js r150+ で廃止された `KHR_materials_pbrSpecularGlossiness` を `src/engine/loaders.ts` の互換プラグインで自動変換し、`dolphin.glb` を確実に描画。`transmission` 無効化・濡れた皮膚 PBR（`roughness: 0.32` / ORM 調整）を適用。
     - イルカ 4 頭は船の左右前方（`fwd 14.2〜22.0m`, `side ±9.2〜13.8m`）で連続ジャンプ。クジラは旧ワールド固定座標（船の背後 `relYaw +130°〜+174°` になる問題）を解消し、船の正面〜斜め前 `44〜51m` を 3/4 横顔で横切る 3 幕（潮吹き → +11.5m 大ジャンプ＆着水 → 尾びれ潜水）へ刷新。
  2. **夜景クルーズ「花火が見えない」バグの根本原因と修正**:
     - **原因**: ①旧 `FIREWORK_SCHEDULE` がワールド固定 `Z = -194..-210`（吊り橋 `Z = -172` の奥）に固定され、船の横〜背後（`relYaw ±75°〜±178°`）かつデフォルト視界上端 `+25.2°` を超える仰角 `+27°〜+42°` に出ていたこと。②単純 `PointsMaterial`（`size: 5.2`, `sizeAttenuation: true`）が遠距離で `gl_PointSize` 上限縮小・フォグ減衰していたこと（海面シェーダー側反射のみ点灯）。
     - **修正**: 発射瞬間に船の進行方向正面（`fwd 86〜102m`, `side -20〜+20m`, 高度 `30〜43m`）へロックする 10 発（菊型・柳型・二重リング＋フィナーレ 2 発同時）へ刷新し、1 DC `InstancedBufferGeometry` ビルボード＆ストリーク加算シェーダー（`AdditiveBlending`, `depthWrite: false`, `fog: false`, `frustumCulled = false`）で確実に大輪・光の尾・中心フラッシュが描画されるよう改善。カメラ見上げ上限もデッキ **`+44.7°`**（`+0.78 rad`）・全体ビュー **`+41°`**（`-0.65 rad`）へ拡大。
  3. **水しぶき・潮吹き・船の航跡のリアル化**:
     - 旧 `PointsMaterial` が RGB を `(0,0,0)` へ減衰させつつ `opacity: 0.85` 固定のため黒〜茶色に濁っていた不具合を解消。水しぶき（220 粒 1 DC）・波紋リング（16 スロット 1 DC）・船の航跡泡（148 粒 1 DC）を **純白〜淡い水色の RGB 維持＋真アルファ減衰** の `InstancedBufferGeometry` ビルボードへ刷新。
     - 船尾航跡は硬い棒状を廃止し、22 区間の履歴に沿って波面に追従・V 字拡大する曲線泡リボン（256px 有機的泡テクスチャ、左右・前後端アルファ 0 フェード、昼白〜夜月光淡ブルー連動、1 DC）を追加。
- **循環参照・静的監査・スモークテスト**:
  - 実施結果を最終報告および下記記録へ反映（Python Tarjan SCC：`src/` 全体 cycle `0` 件、破損相対インポート `0` 件、変更ファイルの未使用インポート/ローカル監査通過、Node 22 `takeshibaCruiseSystem.ts` カメラピッチ上限アサーション通過）。
- **検証ランク**: **状態B**（アセット配置・非破壊ヘッダ検査・コード実装・循環参照 0 件・静的監査完了。環境制約により `npm run build` / `npx tsc` および実機確認［状態C・D・E］は未実施）

### 作業ID: PHASE 6-BAYSIDE-OCEAN1（竹芝エリアのリアルな波の海・サウンド全面強化・2大イベントクルーズ［イルカ＆クジラウォッチ／夜切替つき夜景＆花火クルーズ］）
- **新規ファイル**:
  - `src/world/takeshibaOceanVisuals.ts`（512px シームレス波法線マップの 2 方向交差スクロール＋4 層頂点波うねり＋岸辺白波フォーム＋昼/夕/夜＆吊り橋/観覧車/対岸ビル/東京タワー/花火フラッシュ映り込みカスタム軽量シェーダー［1 DC］、および対岸の東京ベイサイド高層ビル群 `InstancedMesh` 46 棟［共有 `buildingWindowEmissiveMap`］＋東京タワー風ランドマーク＋夜間航空障害灯＆対岸光帯［計 5 DC］）
  - `src/world/takeshibaCruiseEvents.ts`（立体イルカ 4 頭 `InstancedMesh`［Lathe 胴体＋背びれ/胸びれ/尾びれ・ツートン頂点カラー・1 DC］、全長 17.5m 立体ザトウクジラ［潮吹き→ブリーチング大ジャンプ→尾びれ挨拶・1 DC］、水しぶき＆潮吹き 180 粒 `Points`［1 DC］、水面波紋リング 12 スロット `InstancedMesh`［1 DC］、夜景クルーズ用 9 発連続打ち上げ花火 320 粒加算 `Points`［1 DC］＋爆発時限定 `PointLight` 1 基。非クルーズ時・竹芝非滞在時は `visible = false`＆更新完全停止で負荷 0）
- **変更ファイル**: `src/world/takeshibaBaysideConfig.ts`、`src/world/takeshibaBaysideStructures.ts`、`src/world/takeshibaCruiseBoats.ts`、`src/world/takeshibaAreaBuilder.ts`、`src/gameplay/takeshibaCruiseSystem.ts`、`src/gameplay/index.ts`、`src/audio/soundManager.ts`、`src/systems/saveSystem.ts`、`src/engine/scene.ts`、`src/ui/CruiseTicketModal.tsx`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装要点**:
  1. **リアルな波の海・白波・船体の自然な揺れ（ウッドデッキ貫通防止の数値担保）**:
     - 旧単色平面 `TakeshibaBayWater` を廃止し、`takeshibaOceanVisuals.ts` の 76×76 分割カスタムシェーダー海面へ刷新。
     - **デッキ・桟橋貫通防止の安全クリアランス**: 海面基準 `TAKESHIBA_WATER_Y = -1.35m`、最大波頂点振幅 `±0.24m` 厳格クランプ（桟橋・岸壁近傍はさらに減衰）。Node 22 実測 10,000 点超スイープで最大波頂点 `Y = -1.113m`（桟橋直下近傍 `-1.286m`）を確認し、桟橋下面（`-0.258m`）とのクリアランス **`0.855m`（桟橋近傍 `1.028m`）**、ウッドデッキ下面（`-0.084m`）とのクリアランス **`1.029m`** を数値保証。
     - `takeshibaCruiseBoats.ts` は CPU 共通波高関数 `sampleTakeshibaOceanWaveOffset()` の船首/船尾/左右舷 4 点サンプリングで 3D 酔いしにくい控えめなピッチ（`±0.028 rad`）・ロール（`±0.042 rad`）揺れ＋着岸時の水平収束＋船首 V 字白波＆船尾泡航跡（148 粒 1 DC）へ強化。
  2. **海・船・イベントの Web Audio プロシージャル全面刷新（`src/audio/soundManager.ts`）**:
     - 常設バスに「寄せては返す港の波音（0.145Hz LFO 変調ピンクノイズ）」「クルーズ低音エンジン脈動＋波を切る航行水音（加速/巡航/着岸連動）」を構築し、竹芝滞在中は昼/夕方に遠くのカモメ鳴き声を再生、エリア離脱・ミュート・`dispose()` で確実に減衰停止。
     - 和音＋空気立ち上がりの重厚な出航/帰港汽笛（`playShipHorn`）、イルカ水しぶき＆ホイッスル（`playDolphinSplash`）、クジラ大着水＆水柱（`playWhaleSplash`）、穏やかなホエールソング（`playWhaleCall`）、花火打ち上げ音＆炸裂音（`playFireworkLaunch` / `playFireworkBurst`）、発見カメラシャッター＆チャイム（`playCameraShutter`）を実装。
  3. **2 大イベントクルーズ＆きっぷうりば拡張・自動夜切替・発見ご褒美**:
     - `CruiseTicketModal.tsx` に 2 コースカード（`🐬 イルカ・クジラ ウォッチングびん ¥300` / `🎆 とうきょうわん やけい＆はなび クルーズ ¥300［じどうで よる に きりかえ！］`）を追加し、`PaymentPracticePanel` けいさんモード ON/OFF 両対応。
     - `やけい＆はなび` コースは昼・夕方購入でも出航時に自動で `night` へ即時切替＆`syncLightingAndTone()`＋海面大気完全同期し、下船後もライトアップ散歩が楽しめる設計。
     - イルカ並走／クジラ大ジャンプ＆潮吹き／打ち上げ花火の出現中に下部 `📸 しゃしんをとる！（はっけん！）` ボタン（タップ / `Space` / `E` / `F`）でシャッター音＆フラッシュ演出＆ご褒美（イルカ ¥100・クジラ ¥200・夜景鑑賞 ¥150・花火写真 ¥150、各コース最大 ¥300）を付与し、帰港後の結果バナーと `saveSystem.ts` 後方互換セーブへ累計発見回数を永続化。
- **M1 iPad Air (60FPS / VRAM) 配慮**:
  - 新規 GLB 0 件、`transmission` 0 件、`castShadow` 追加 0 件、新規テクスチャ最大 512px（512px 波法線 1 枚＋64〜128px パーティクル/波紋 3 枚＝追加 VRAM 約 1.5MB 程度）。海面 1 DC＋対岸夜景/東京タワー 5 DC（昼間は夜景灯非表示で 3 DC）、クルーズイベント最大 5 DC（非クルーズ時・市街地滞在時は完全非表示＆更新停止で 0 DC / 0 CPU）。
- **循環参照・静的監査・スモークテスト結果**:
  - Python Tarjan SCC（`src/` 全 134 TS/TSX ファイル）：破損相対インポート `0` 件・値レベル循環参照 `0` 件・変更/新規領域の型含む循環参照 `0` 件。
  - 変更/新規 15 ファイルの未使用インポート `0` 件・新規/主要ファイルの未使用ローカル `0` 件・`SharedPbrTexturePack`/`SoundManager`/`GameEngineHandle`/`BaysideCruiseStatusSnapshot` 整合 100%。
  - Node 22 `--experimental-strip-types`：11 `.ts` ファイル構文検証全件通過・波高クリアランス数値検証通過・`TakeshibaCruiseSystem`＆`saveSystem` 2 コース状態遷移/写真発見ボーナス/自動夜切替/旧セーブ後方互換/破損値ガード全アサーション通過。
- **検証ランク**: **状態B**（コード実装・循環参照 0 件チェック・静的型/未使用監査・Node 22 スモークテスト完了。環境制約により `npm run build` / `npx tsc` および実機確認［状態C・D・E］は未実施）

### 作業ID: PHASE 6-BAYSIDE-LIFE1（竹芝ベイサイドエリアの活気とインタラクション充実：全店舗開店＆店頭小物・お土産刷新、全イス・ベンチ着座対応、観光客NPC増員＆全NPC会話実装）
- **新規ファイル**:
  - `src/world/takeshibaBaysideShops.ts`（屋台 3 店舗の完全開放カウンター＆明るい店内・背面棚・カラーメニューポスター・店別調理小物・たこやき湯気パーティクル 18 粒［1 DC］・赤提灯 4 基・のぼり、およびたけしばマーケットの立体商品全面刷新［海のぬいぐるみ 4 種：イルカ/ペンギン/クジラ/カメ・イラスト菓子箱＆紙袋 512px アトラス・ミニチュア帆船ボトル・マリンマグ・キーホルダー掛けラック・ビーチグッズ・レジ＆注文トレイ・値札 POP］を頂点カラー結合メッシュ＋共有アトラスで低ドローコール構築）
  - `src/data/takeshibaDialogues.ts`（竹芝専用ひらがな併記会話カタログ全 32 パターン：店員 5 役割×3＋観光客 7 役割×2＋昼/夕方/夜・汎用連動＋エリアラベル自動判定）
- **変更ファイル**: `src/world/takeshibaBaysideConfig.ts`、`src/world/takeshibaBaysideStructures.ts`、`src/world/takeshibaBaysideLife.ts`、`src/world/takeshibaAreaBuilder.ts`、`src/data/npcDialogues.ts`、`src/gameplay/streetLife.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`docs/PROGRESS.md`
- **実装要点**:
  1. **屋台 3 店舗の閉鎖感解消＆全 5 店舗への店員配置＆リアル店頭小物**:
     - 旧ダーク木板の背面壁を撤去し、明るいクリーム色内装壁・2 段木製背面棚・カラーメニューボード・ペンダント灯 3 灯・高めオーニングへ刷新。
     - 全 5 店舗に等身大正規化済み店員 NPC を配置（ソフトクリーム屋台・たこやき屋台・クレープ＆ドリンク屋台・たけしばマーケット東オープンカウンター内［外棒立ち解消］・遊覧船きっぷうりば窓口内）。
     - たこやき（15 個鉄板グリル・舟盛りパック 3 舟［ソース/マヨ/青のり］・絞りボトル・赤提灯 4 基・のぼり・湯気パーティクル 18 粒）、クレープ（丸鉄板＆トンボ・三角クレープ 4 本ディスプレイ・ストロー付きドリンク・シロップボトル 4 本）、ソフトクリーム（サーバーマシン・コーンホルダー・渦巻きソフト見本 3 色・かき氷＆ソーダ）、全店共通レジ・注文トレイ・メニュー POP を整備。
  2. **おみやげ「たけしばマーケット」立体商品陳列全面刷新**:
     - 旧青/ベージュ単色円柱・箱を全撤去し、東ショーウィンドウ・南ショーウィンドウ・東オープンカウンター・店頭屋外ラックへ立体ぬいぐるみ 4 種（イルカ・ペンギン・クジラ・カメ）、512px イラスト＆文字入り菓子箱＆紙袋、ガラス製ミニチュア帆船ボトル、マリンマグ、キーホルダー掛けラック、浮き輪・ビーチボール、値札 POP スタンドを充実配置。
  3. **竹芝エリア全ベンチ＆テラス席イス着座対応（全 41 席中 38 空席）**:
     - `takeshibaBaysideConfig.ts` に全 41 席（海辺/プロムナード/駅前ベンチ 15 基＋パラソル付きテラス席イス 26 脚）を単一ソース定義し、NPC 着席済みの 3 席を自動除外して 38 空席で `🪑 すわる` 着座・眺めモードカメラ・OBB 外安全起立に対応（既存 `StreetLifeSystem` / `enterBenchSit` 再利用、元の街の自販機・景観スポットとの誤発火を完全分離）。
  4. **観光客 NPC 増員（計 19 名：店員 5 名＋観光客 14 名）＆全 NPC 会話機能**:
     - 既存 Mixamo 市民 5 テンプレートの `SkeletonUtils.clone` 再利用（新規 GLB 0）・等身大 Box3 正規化・立位水平押し出し衝突付きで観光客を 14 名へ拡充（散策 9 名・リターゲット `benchSit` テラス/ベンチ着席休憩 3 名・海/屋台眺め 2 名）。
     - 竹芝全 19 名に近接すると `💬 はなす` プロンプトを表示（クルーズ/駅/座席ボタンと自動段違いスタックで重なり 0）、会話中は自然に立ち止まってプレイヤーを向き（着席客は安全角クランプで首を向ける）、`会話を終える` ボタン・`Esc`・移動入力のいずれでもスムーズに閉じて元行動へ復帰。
- **M1 iPad Air (60FPS / VRAM) 配慮**:
  - 新規 GLB 追加 0、新規テクスチャは 512px×2＋64px×1（合計約 1.4MB・`transmission` 0 件・`castShadow` 追加 0）。マーケット商品・屋台調理小物は頂点カラー結合メッシュ＆共有アトラス統合でドローコール増を最小化、NPC 全員は共有テンプレート＋足元 AO 1 DC `InstancedMesh`、元の街滞在中は竹芝の描画・更新 0。
- **検証ランク**: **状態B**（コード実装・`src/` 全体循環参照 0 件チェック・未使用変数/型整合静的監査・Node 22 構文検証完了。環境制約により `npm run build` / `npx tsc` および実機検証［状態C・D・E］は未実施）

### 作業ID: PHASE 6-BAYSIDE-VISUAL（竹芝ベイサイドエリアの「ポリゴンベタ塗り・単純図形感」全面解消＆リアル建築・植栽・街具刷新）
- **新規ファイル**:
  - `src/world/takeshibaBaysideTextures.ts`（竹芝専用 512px 以下プロシージャル PBR テクスチャパック：自然石インターロッキング舗装・暖色砂岩アシュラー大通り・板目＆ビス頭入りウッドデッキ・打ち放し建築コンクリート［Pコン＆型枠目地］・商業石材タイル外壁・海辺シダー木目サイディング・立平葺き金属屋根・織り目キャンバスオーニング・水族館大水槽奥行きバックドロップ・排水グレーチング/チョークボード/分別ゴミ箱共有 512px アトラス・プランター培養土・環状節ヤシ樹皮・羽状複葉ヤシ葉アルファカットアウト＆アルファブリード・海辺常緑低木アルファカットアウト）
  - `src/world/takeshibaBaysideFloraAndProps.ts`（元の街 `vegetationSystem.ts` の `buildRealisticInstancedTrees` 直接再利用による多層カーブ葉カード広葉樹＋弓状 15 枚羽状葉ヤシ＋石材プランター＆培養土＆低木・マリン双頭ランタン街灯・アンカーボルト付係船ボラード・木製スラット＆肘掛け鋳鉄ベンチ・8本骨スカラップパラソル＆ビストロチェア・分別ゴミ箱・木製笠木ステンレス柵＆石材外周壁・排水グレーチング・ベイク接地影 AO をすべて `InstancedMesh`／結合メッシュで構築）
- **変更ファイル**: `src/world/takeshibaBaysideStructures.ts`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`docs/PROGRESS.md`
- **各施設・環境のリアル化要点**:
  1. **植栽＆ストリートファニチャー刷新（球木・棒＋球街灯を完全撤去）**:
     - 旧 `Dodecahedron` 球木 10 本を元の街共有 `buildRealisticInstancedTrees`（多層カーブ葉カード＋樹皮 PBR 分岐幹）へ置換、旧箱板ヤシ 10 本を曲線環状節幹＋15 枚 3D 弓状羽状葉アルファカットアウトへ刷新。全 20 基のプランターを多段石材縁取り＋培養土＋海辺低木 3 株付きへ強化し、芝生ポケット 3 箇所は元の街 `createRealisticLawnPbr`＋御影石縁石境界へ刷新。
     - 街灯 28 基をフルート鋳鉄台座＋アンカーボルト＋点検ハッチ＋曲線双頭アーム＋傘付きティアドロップガラスランタンへ刷新。ボラード・ベンチ・パラソルテーブル・分別ゴミ箱 8 基・木製笠木ステンレス柵・排水グレーチングを共有 PBR＋`InstancedMesh` 化。
  2. **おみやげ「たけしばマーケット」リアル商業建築化**:
     - 御影石基礎幅木・タイル石材外壁・縦シダールーバー・立平ブロンズ金属切妻屋根＋木目軒天＋雨どい/竪樋＋夜間ダウンライトへ刷新。
     - 東・南ファサードに奥行 1.3m の凹型 3D ショーウィンドウを構築し、アルミサッシ枠と低不透明反射ガラス（`opacity: 0.24`, `transmission` 不使用）越しに店内木床・3 段陳列棚・立体商品シルエット（箱・ボトル・ぬいぐるみ）が立体的に見える構造へ刷新（店頭店員 `(-30.15, 37.6)` と完全非干渉）。全看板にアルミ額縁＋スポット照明アームを追加。
  3. **「たけしば すいぞくかん」リアル臨海建築化**:
     - 打ち放し建築コンクリート躯体＆御影石基礎＋アルミ縦横マリオン大型ガラスカーテンウォール＋1.6m 奥の大水槽コースティクス/魚群バックドロップ＆2F アトリウムスラブ奥行き＋ブラッシュドチタン曲線波屋根＋4 本柱列ピロティ＆木目軒天＋自立式ショー案内板＋御影石縁＆パティナ金属彫刻の屋外クジラ/イルカ水槽へ刷新。
  4. **カフェ・レストラン・屋台 3 棟・きっぷうりば・桟橋シェルター統一リアル化**:
     - カフェは石材腰壁＋シダー木目外壁＋凹型ウィンドウ店内カウンター＆ペンダントライト＋A 型メニュー黒板（北側店員保護）。レストランは 1F 石材＋2F 木目＋2F ガラス風防バルコニー＋立平スレート屋根。屋台 3 棟は中空スタッフ接客空間（床 `y0+0.12`＝店員 `floorOffsetY` 一致）＋タイル腰壁＋木製天板＋黒板メニューへ刷新。きっぷうりばは `FIX-BAYSIDE-QUALITY1` の中空窓口＆係員視界を完全維持しつつ石材外壁・立平金属屋根・木目軒天・額縁看板へ統一。
  5. **地面・ウッドデッキ・観覧車質感強化＆第1弾修正保護**:
     - 512px 自然石インターロッキング舗装＆暖色砂岩大通り＋排水グレーチング、板目・継手・ビス頭入り 512px ウッドデッキ＋海側鋼製エッジトリム（`FIX-BAYSIDE-QUALITY1` のデッキ直下基礎 `Y=-0.10`・笠石 `topY=0.062`・桟橋杭 `topY=-0.23` およびリアル吊り橋を完全保護）。観覧車は打ち放しコンクリート段台座＋搭乗棟マリオン＋鋼製アンカーシュー＋トラス斜材＋窓枠付きパノラマゴンドラ 16 基へ強化。
- **M1 iPad Air (60FPS / VRAM) 最適化方針**:
  - 新規 GLB 追加 0、テクスチャ最大 512px（`transmission` 0 件・`castShadow = true` 追加 0）、元の街 `sharedPbr`・`createRealisticLawnPbr`・`buildRealisticInstancedTrees` を再利用し、竹芝初回進入時にのみ遅延生成＆離脱/破棄時に全解放。街具・植栽・グレーチング・ゴンドラ・トラスは `InstancedMesh`（型明示済み）およびマテリアル別 `mergeSimpleGeometries` でドローコールを最小化。
- **循環参照・静的監査結果**:
  - Python Tarjan SCC 依存グラフ検査（`src/` 全 131 TS/TSX ファイル）：**破損相対インポート 0 件・値レベル循環参照 0 件**・変更/新規領域の型含む循環参照 **0 件**。
  - 全変更・新規ファイルで未使用インポート `0`・未使用変数/関数/引数 `0`・`SharedPbrTexturePack` 全プロパティ整合・既存コライダー ID 全件一致（欠落 0 / 意図外追加 0）・Node 22 `stripTypeScriptTypes` ＋ `vm.Script` フル構文検証全件通過・ビルド表記を `PHASE 6-BAYSIDE-VISUAL` へ更新。
- **検証ランク**: **状態B**（コード実装・`src/` 全 131 ファイル循環参照 0 件チェック・未使用変数/型/コライダー/クリアランス静的監査・Node 22 構文チェック完了。環境制約により `npm run build` / `npx tsc` および実機検証［状態C・D・E］は未実施）

### 作業ID: FIX-BAYSIDE-QUALITY1（竹芝ベイサイド 品質修正：デッキ貫通・NPC身長正規化＆衝突・店員配置＆窓口立体化・吊り橋リアル化＆フォグ改善・HUD重なり解消）
- **変更ファイル**: `src/world/takeshibaBaysideStructures.ts`、`src/world/takeshibaBaysideConfig.ts`、`src/world/takeshibaBaysideLife.ts`、`src/world/takeshibaAreaBuilder.ts`、`src/world/timeOfDay.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/index.css`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **各修正項目の原因と対策**:
  1. **① ウッドデッキに灰色の多角形プレートが現れては消えるバグの根本修正（`takeshibaBaysideStructures.ts`）**:
     - **特定した3つの根本原因**:
       - **主因（桟橋上の複数箇所に現れる8角形の灰色プレート）**：桟橋下のコンクリート杭 20 本（`makeCyl(0.32, 0.38, 3.0, 8, px, -1.4, pz)`）の上面が `Y = -1.4 + 1.5 = +0.100m` となり、木製桟橋デッキ上面（`TAKESHIBA_PIER_Y = +0.082m`）より **`+1.8cm` 上へ突き抜けていた**。さらに `boardwalkDeckMat` に斜度依存の `polygonOffsetFactor: -2 / polygonOffsetUnits: -2` が設定されていたため、カメラ角度・距離により 8 角形コンクリート天面が床を突き抜けて明滅していた。
       - **副因（北岸・東岸デッキ縁＆桟橋入口の灰色帯）**：護岸笠石（`makeBox(150, 0.38, 0.72, -0.5, TAKESHIBA_BOARDWALK_Y - 0.12, -43.9)`）の上面が `Y = +0.146m`（デッキ上面 `0.076m` より `+7.0cm`・桟橋 `0.082m` より `+6.4cm` 突出）かつ桟橋入口 `X ∈ [-18, +4]` を横断していた。
       - **第3要因（デッキ全面直下の近接重なり）**：灰色コンクリート地盤 `TakeshibaLandApron`（上面 `Y = 0.060m`）が北岸・東岸ウッドデッキ（上面 `0.076m`）の全面直下にわずか `16mm` 差で重なっていた（さらに中央大通りと駅前広場も `Z ∈ [44, 58]` で同一面重複）。
     - **根本対策**:
       - 桟橋コンクリート杭 20 本を `makeCyl(0.32, 0.38, 2.7, 8, px, -1.58, pz)` へ下げ、天面を `Y = -0.230m`（桟橋床下面 `-0.258m` に `2.8cm` 接合・歩行面 `+0.082m` より `31.2cm` 下方）に確定。
       - 護岸笠石は桟橋入口 `X ∈ [-18, +4]` を開口分割し、ウッドデッキ完全外縁（`Z = -44.22` / `X = +74.22`）かつ上面 `Y = +0.062m`（デッキより `1.4cm` 下）＋下部水中基礎壁へ改修。
       - `TakeshibaLandApron` を内陸部（デッキ XZ 非重複）とデッキ直下基礎（上面 `Y = -0.100m`・デッキ下面 `-0.084m` より下）へ分割、`TakeshibaMainBoulevard` を `maxZ = 44.0` でクリップ、`boardwalkDeckMat` の不要な `polygonOffset` を除去、街灯地面光輪 `lampHaloMat` に `polygonOffset (-4, -4)` を付与。
  2. **② 竹芝 NPC の身長・比率統一＆水平押し出し衝突判定（`takeshibaBaysideConfig.ts`, `takeshibaBaysideLife.ts`, `takeshibaAreaBuilder.ts`, `scene.ts`）**:
     - `player.glb` 実測表示身長 `1.70m` を基準に、竹芝の全観光客 10 名・店員 4 名へロード／クローン後 `Box3` 実測（`Armature.scale=0.01` 時の骨格/ジオメトリ安全フォールバック付き）による等身大身長正規化（大人 `1.65〜1.76m`・子ども同伴役 `1.50〜1.52m`・デフォルメ頭身の `ch09` 及び旧 `0.72` 縮小係数を廃止）＋足裏 `minY = 0` 厳密接地（`Idle` リターゲット反映時に 1 回再確定）を適用。
     - `resolveNpcCollision()`（ゼロアロケーション・2 パス円形水平押し出し半径 `0.44m`＋中心一致時の決定論的側面退避）を追加し、`scene.ts` の `PlayerController` 衝突解決へ接続（押し出し後に静的 `CollisionWorld` 再クランプを行い壁挟み込みを防止）。歩行中の観光客がプレイヤー進路上で一時停止して譲る制御も追加。
  3. **③ 売り場への店員 NPC 4 名配置＋きっぷうりば窓口の立体化（`takeshibaBaysideStructures.ts`, `takeshibaBaysideConfig.ts`, `takeshibaBaysideLife.ts`）**:
     - きっぷうりばを中空壁・内部木製デスク＆床マット・256×128 航路/運賃案内ボード・暖色天井照明バー・アルミ縦マリオン＋中央チケット受け渡し開放開口（`y=1.06..1.44m`）＋軽量半透明ガラス（`opacity: 0.24`, `depthWrite: false`, `transmission` 不使用）へ改修（既存 OBB `bayside_cruise_ticket_booth` 完全維持）。
     - 既存共有 Mixamo リアル人物モデル（追加 GLB 0・②と同一身長正規化＆Idle 再生・共有 1 DC 足元 AO）で 4 名の店員・係員を配置：① 遊覧船きっぷうりば案内係員（窓口内）、② おみやげ たけしばマーケット店員（東オーニング下）、③ うみべのカフェ店員（北オーニング下）、④ 海辺の屋台［たこやき］店員（開放カウンター内）。プレイヤー接近時に自然な角度制限付き（`±0.92 rad`）で向き直り＋累積なしのさりげない会釈演出を実装。
  4. **④ 吊り橋（レインボーブリッジ風）のリアル化＆フォグ白飛び改善（`takeshibaBaysideStructures.ts`, `timeOfDay.ts`, `scene.ts`）**:
     - 吊り橋を単色白1メッシュ＆昼間カラフル球から刷新：512×256 海洋コンクリート（型枠目地・水平打継ぎ・雨垂れ・喫水線濡れ汚れ）の多段ケーソン橋脚＆大型アンカレイジ＆補助橋脚（1 DC）、ライトグレー鋼板＋水平リブ＋3 段立体クロスビーム＆ハンチ＋ケーブルサドルの H 型主塔（1 DC）、主塔頂部の赤航空障害灯 4 基（1 DC）、二層道路デッキ＆パラペット（1 DC）、開放型 3D 鋼鉄ワーレントラス（上下弦 1 DC＋54 スパン×両面 `InstancedMesh` 1 DC）、円筒メタリック鋼線メインケーブル＆等間隔垂直ハンガー＆締結バンド（1 DC）。昼間のカラフル球を全撤去し、夕方〜夜間のみ（`nf > 0.22`）主塔白色ライトアップ＋控えめなケーブル/道路街灯（`InstancedMesh` 2 DC・昼は `visible = false` で 0 DC）を点灯。
     - `TimeOfDayController` に `setAreaAtmosphereProfile('city' | 'takeshiba')` を追加し、`scene.ts` のエリア切替＆`syncLightingAndTone()` へ同期。竹芝滞在・クルーズ中のみ `FogExp2` 密度（`0.58 + 0.08 * nightFactor`）・晴天フォグ色（澄んだ湾岸ブルー寄り）・昼間露出（`0.92×`→夜 `1.00×`）を整え遠景白飛びを改善（元の街は完全不変、`FogExp2` 維持でシェーダ再コンパイル 0）。
  5. **⑤ 上部 HUD の重なり解消＆ビルド表記更新（`src/App.tsx`, `src/index.css`, `src/ui/DebugHud.tsx`）**:
     - `position: fixed; top: +12px; left: 50%` で `.gameplay-top-hud` と直接重なっていた `.train-area-badge` を `.gameplay-top-hud` 内の通常フレックス項目へ統合し、`flex-wrap: wrap`・`gap: 6px`・`white-space: nowrap` により「🌊 たけしば エリア」と「⚓ ゆうらんせん チケット」が iPad 横画面で重ならず整列するよう修正。
     - ビルド表記を `BUILD: FIX-BAYSIDE-QUALITY1` / `my-3d-game (FIX-BAYSIDE-QUALITY1)` へ更新。
- **循環参照・静的監査結果**:
  - Python Tarjan SCC 依存グラフ検査（`src/` 全 129 TS/TSX ファイル）：**破損相対インポート 0 件・値レベル循環参照 0 件**、今回変更領域の型含む循環参照 0 件。
  - 全変更ファイルで未使用インポート 0 件・未使用ローカル宣言 0 件・`SharedPbrTexturePack` / `LoadedPedestrianTemplate` プロパティ 100% 整合・括弧＆CSS 波括弧完全一致・Node 22 配置＆クリアランス検証全件通過を確認。
- **検証ランク**: **状態B**（コード実装・`src/` 全 129 ファイル循環参照 0 件チェック・未使用変数/型整合静的監査・Node 22 座標/クリアランス検証完了。環境制約により `npm run build` / `npx tsc` および実機検証［状態C・D・E］は未実施）

### 作業ID: PHASE 6-BAYSIDE2（竹芝ベイサイド 東京湾遊覧船クルーズ実装）
- **配置した無加工船 GLB（`public/assets/bayside/`）＆無破壊メタ情報チェック結果**:
  1. `public/assets/bayside/pirate_ship.glb`（主役：観光海賊船クルーズ用・`assets_staging/pirate_ship.glb` より無加工バイナリ同一コピー）
     - サイズ: `3,879,236 B`（`3.70 MB`） / SHA-256: `627b37893bab986b28e01e077ea575805437a59108e1e0086b870b31880f5445`
     - `KHR_draco_mesh_compression`: **なし**（`extensionsUsed=[]`, `extensionsRequired=[]`）
     - メッシュ数 / プリミティブ数: `13` / `13`、概算三角形数: `74,146 tris`、マテリアル: `11`、埋込画像: `0`
     - `KHR_materials_transmission`: **なし**
     - 実測ワールド AABB: `W=1531.89, H=2807.88, D=4768.43`（船首バウスプリット `-Z` 向き）→ ランタイム側で全長 `20.5m`・`+Z` 前進（`yawOffset = Math.PI`）・喫水線 12.5% へ自動正規化＋非金属木造マテリアル `metalness <= 0.22` 補正。
  2. `public/assets/bayside/tow_boat_lite.glb`（沖合すれ違いタグボート／フォールバック兼任・`assets_staging/tow_boat_lite.glb` より無加工バイナリ同一コピー）
     - サイズ: `2,815,916 B`（`2.69 MB`） / SHA-256: `b36ce31282cc491d4ad726cb3ab141f5b4800807fa59796b7d246aab2d665921`
     - `KHR_draco_mesh_compression`: **なし**（`extensionsUsed=[]`, `extensionsRequired=[]`）
     - メッシュ数 / プリミティブ数: `2` / `2`、概算三角形数: `34,954 tris`、マテリアル: `1`（`Tow_body`, `alphaMode=BLEND`）、埋込画像: `3`（各 `1024×1024` PNG）
     - `KHR_materials_transmission`: **なし**
     - 実測ワールド AABB: `W=3.85, H=5.67, D=11.14`（船首 `+Z` 向き）→ ランタイム側で全長 `12.0m`・`+Z` 前進・喫水線 14.5% へ自動正規化＋RGBA アトラスのソート崩れ防止（`alphaTest=0.42`, `depthWrite=true`, `transparent=false`）。
- **新規ファイル**:
  - `src/world/takeshibaCruiseBoats.ts`（`import.meta.env.BASE_URL` 基準＆竹芝初回進入時遅延ロード・`transmission` 0 リセット＆PBR/アルファ正規化・自動スケール/喫水/船首整列・読込失敗時フォールバック帆船・夕方/夜間デッキランタン＆影なし軽量 `PointLight` 1 基・1 DC 96 粒白波航跡 `THREE.Points`・閉ループ航路補間・①デッキ目線／②ふね全体ビューカメラ算出）
  - `src/gameplay/takeshibaCruiseSystem.ts`（Three.js 非依存の純粋状態機械：乗船券売所/乗船口近接判定・`¥300` チケット購入＆`paymentPractice` ボーナス連携・50 秒周遊進行・ひらがな観光アナウンス 5 段階・カメラ視点トグル＆ドラッグ見回し角度管理・帰港/エリア離脱クリーン停止）
  - `src/ui/CruiseTicketModal.tsx`（既存 `src/ui/paymentPractice` 再利用の乗船券売所モーダル：けいさんモード ON/OFF・ワンタップ購入・残高不足時の優しい案内）
- **変更ファイル**: `src/world/takeshibaBaysideConfig.ts`、`src/world/takeshibaBaysideStructures.ts`、`src/world/takeshibaAreaBuilder.ts`、`src/gameplay/index.ts`、`src/systems/saveSystem.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **東京湾周遊クルーズ仕様＆演出**:
  - **乗船券売所＆HUD**：桟橋入口（`(-14.2, -45.0)`・OBB `bayside_cruise_ticket_booth`）に「ゆうらんせん のりば / ¥300」キオスク＆桟橋先端にのりば案内サインを設置。所持チケットは上部 HUD へ `⚓ ゆうらんせん チケット` として表示し、`my3dgame.save.v1`（`trainTransit.cruiseTickets` オプション追加・旧セーブ完全後方互換）へ永続化。
  - **航路仕様（約 50 秒・閉ループ Catmull-Rom スプライン 11 制御点）**：桟橋先端停泊位置 `(-7.0, -68.5, yaw=-π/2)` を `-X` 方向へ滑らかに離岸 → 西沖 `(-64, -88)`・`(-68, -124)`（水族館一望）→ 遠景レインボーブリッジ沖 `(-32, -148)`・`(+20, -150)`（橋手前 22m クリアランス）→ 東沖 `(+78, -136)`・`(+96, -104)` → 灯台北側＆観覧車正面 `(+60, -96)`・`(+24, -80)`（灯台防波堤と 18m+ クリアランス）→ `(+8, -70)` → 桟橋先端へ同方位着岸。沖合楕円軌道（中心 `(+14, -120)`, 半径 `48m × 14m`）で `tow_boat_lite.glb` がすれ違い航行し、既存 1 DC カモメ群へ沖合 4 羽を追加（追加 DC 0）。
  - **視点切替・音響・安全下船**：クルーズ中専用 HUD にひらがな観光アナウンス 5 段階＋進捗バー＋右上「⚓ みなとに もどる」ボタン＋下部 1 タップ視点切替（① デッキ目線［帆非干渉の前部右舷展望位置・全画面ドラッグ見回し］⇄ ② ふね全体ビュー［三人称オービット＆ズーム］）を配置。出航時の Web Audio 合成汽笛（「ボーッ！」）・航行中の穏やかな波音・帰港ベルを鳴らし、帰港／スキップ時は桟橋中央安全床 `(-7.0, 0.082, -58.2)` へ確実下船＋`syncLightingAndTone()` 必須再同期。元の街滞在中は船モデル・更新・波音をすべて停止。
- **循環参照・静的検証＆スモークテスト結果**:
  - Python Tarjan SCC 依存グラフ検査（`src/` 全 129 TS/TSX ファイル）：**破損相対インポート 0 件・値レベル循環参照 0 件**、新規・変更領域の型含む循環参照 0 件。
  - 全 13 変更／新規ファイルで未使用インポート `0`・新規ファイル内トップレベル未使用宣言 `0`・括弧バランス全一致・`src/index.css` 波括弧 `983 == 983` 一致を確認。
  - Node 22 `--experimental-strip-types` スモークテストで、桟橋安全下船座標・航路 11 点の障害物クリアランス・残高不足/ワンタップ/計算モード購入・近接切替・50 秒周遊＆5 段階アナウンス・カメラ視点切替・エリア離脱停止・旧/新セーブ後方互換が全件通過することを確認。
  - ビルド表記を `BUILD: PHASE 6-BAYSIDE2` / `my-3d-game (PHASE 6-BAYSIDE2)` へ更新。
- **検証ランク**: **状態B**（無加工船 GLB 2 種の配置＆バイナリヘッダ検査・全コード実装・`src/` 全 129 ファイル循環参照 0 件チェック・未使用インポート＆構文監査・Node 22 スモークテスト完了。環境制約により `npm install` / `npm run build` はスキップ、GitHub Actions ビルドおよび状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: PHASE 6-BAYSIDE1（PLATEAU 撤去＆オリジナル「竹芝ベイサイドエリア」全面刷新）
- **削除ファイル**:
  - `public/assets/takeshiba/takeshiba_district_lite.glb`（旧 PLATEAU 7.70 MB GLB を完全撤去・読み込み参照＆ハイトフィールド処理を全削除）
- **新規ファイル**:
  - `src/world/takeshibaBaysideConfig.ts`（`three`・他モジュール依存 0 の純粋 TypeScript リーフモジュール：竹芝駅 `Y=0.06` 基準と 0mm 整合する地盤・プロムナード・ウッドデッキ・桟橋・全 10 施設 OBB・転落防止柵 11 区間・街具・遊覧船 2 隻・灯台・遠景吊り橋・観光客 10 名ルート・カモメ 8 羽軌道の単一ソース定義）
  - `src/world/takeshibaBaysideStructures.ts`（共有 PBR［`archConcreteNormalMap` / `groundSurfaceRoughnessMap` / `curbColorMap` / `galvanizedMetalNormalMap` / `galvanizedMetalRoughnessMap` / `buildingWindowEmissiveMap`］＋軽量 256〜512px `CanvasTexture`［日本語・ひらがな併記看板・石畳・ウッドデッキ・ショーウィンドウ・ストライプオーニング］による全 3D 構造物・動く演出・115 OBB コライダー生成）
  - `src/world/takeshibaBaysideLife.ts`（既存 `PedestrianManager` のロード済み Mixamo 市民 6 素体テンプレートを `SkeletonUtils.clone` 共有再利用する竹芝専用観光客 NPC 10 名［親子連れ 2 組含む・共有 1 DC 足元 AO］＋ GPU 頂点シェーダ羽ばたきカモメ 8 羽［1 DC `InstancedMesh`］）
- **変更ファイル**: `src/world/takeshibaAreaBuilder.ts`、`src/engine/scene.ts`、`src/gameplay/trainTransitSystem.ts`、`src/world/mapPoiRegistry.ts`、`src/ui/Minimap.tsx`、`src/ui/FullAreaMapModal.tsx`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **主な施設配置＆設計（竹芝駅 `X∈[-28.35,+33.30], Z∈[60.95,88.75]` 基準・幅 150m × 奥行 134m）**:
  1. **海辺のプロムナード＆船着き場・桟橋**：北岸ウッドデッキ（`X∈[-74,+74], Z∈[-44,-22]`）・東岸プロムナード（`X∈[+60,+74], Z∈[-22,+59]`）・中央メインストリート（`X∈[-20,+6], Z∈[-22,+58]`）・海へ突き出す木製桟橋（`X∈[-18,+4], Z∈[-64,-44]`）＆待合シェルター（`ふなつきば / ゆうらんせん`）。波法線 UV スクロール東京湾海面、穏やかに揺れる遊覧船「たけしばまる」＆「ベイサイド フェリー」2 隻、防波堤の灯台（夜間回転ビーコン付き）、対岸のレインボーブリッジ風吊り橋遠景（夜間イルミ付き）。
  2. **回る大観覧車（ランドマーク）**：北東ウォーターフロント（中心 `(+43, -8)`、ハブ高 `26.5m`、半径 `20m`、全高約 `47m`）。二重リム＆トラス＆16 スポーク＋常時水平を保つカラフルなゴンドラ 16 基（`InstancedMesh` 2 DC）＋夕方/夜間の多色 LED イルミネーション（32 球 `InstancedMesh` 1 DC）。
  3. **水族館（`たけしば すいぞくかん`）**：北西ウォーターフロント（`X∈[-61,-27], Z∈[-16,+6]`）。波モチーフ曲面屋根（`ExtrudeGeometry`）・白＆オーシャンブルー外装・パノラマガラスファサード・ペンギン＆クジラ入り日本語/ひらがな看板・正面広場（`(-44,+15)`）の屋外展示プール＆跳ねるイルカ/クジラモニュメント。
  4. **お土産屋さん（`おみやげ たけしばマーケット`）**：西メイン通り沿い（`X∈[-57,-31], Z∈[+28,+43]`）。テラコッタ切妻屋根・ストライプオーニング・商品棚が見えるショーウィンドウ `CanvasTexture`・店頭ディスプレイ棚・のぼり旗 4 本。
  5. **飲食店エリア（レストラン・カフェ・屋台 3 棟）**：東側に 2 階テラス付きシーフードレストラン（`うみべの レストラン`：`X∈[+34,+56], Z∈[+18,+34]`）、海辺カフェ（`うみべの カフェ`：`X∈[+10,+24], Z∈[+4,+16]`）、カラフルオーニングの屋台 3 棟（`ソフトクリーム` / `たこやき` / `クレープ＆ドリンク`：`Z∈[+38.5,+43.5]`）、パラソル付きテラス席 13 組。
  6. **完全当たり判定＆ミニマップ・全体マップ**：全 10 施設・転落防止柵＆線路フェンス＆西外周壁 11 区間・ベンチ 15 基・パラソルテーブル 13 組・係船ボラード 16 基・街灯 28 基・街路樹プランター 20 基・案内板/店頭棚の計 **115 OBB** を竹芝専用独立 `CollisionWorld` へ単一ソース登録。`Minimap.tsx` / `FullAreaMapModal.tsx` / `mapPoiRegistry.ts` を海・ウッドデッキ・桟橋・遊覧船・色分け施設・観覧車アイコン・ミニバッジ・9 POI へ刷新。
- **M1 iPad Air 60FPS 最適化＆循環参照チェック結果**:
  - 繰り返し街具（柵・ボラード・ベンチ・パラソルテーブル＆チェア・街灯＆光輪・街路樹＆プランター・ゴンドラ・LED・接地影 AO・カモメ）をすべて `InstancedMesh` または `mergeSimpleGeometries` でバッチ化、`castShadow` 追加 `0`、毎フレーム GC 確保 `0`。
  - 元の街滞在中は竹芝エリアの描画・更新（観覧車・波・船・灯台・観光客 NPC・カモメ）を完全停止し、竹芝滞在中は元の街の描画・更新を完全停止。既存 `syncLightingAndTone()` 経由でエリア切替後の自然な明るさを維持。
  - Python Tarjan SCC 依存グラフ検査により `src/` 全 126 TS/TSX ファイルで**破損相対インポート 0 件・値レベル循環参照 0 件**、変更・新規ファイル群の型含む循環参照 0 件を確認。
  - Node 22 `--experimental-strip-types` による構文検証＋`CollisionWorld` 実シミュレーション（115 OBB・全 10 観光客 NPC ルート＆線分クリアランス・駅から桟橋先端 `Z=-63.13`／北岸 `Z=-43.13`／東岸 `X=73.13`／西壁 `X=-73.11`／線路柵 `Z=58.43` 転落防止・駅非干渉）で **Issues = 0** を確認。
  - ビルド表記を `BUILD: PHASE 6-BAYSIDE1` / `my-3d-game (PHASE 6-BAYSIDE1)` へ更新。
- **検証ランク**: **状態B**（旧 PLATEAU GLB 撤去・新規 3 モジュール構築・`src/` 全 126 ファイル循環参照 0 件チェック・`SharedPbrTexturePack` プロパティ＆未使用インポート/ローカル変数静的監査・Node 22 `CollisionWorld` 115 OBB 歩行＆NPC 経路シミュレーションを完了。環境制約により `npm install` / `npm run build` はスキップ、GitHub Actions ビルドおよび状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: FIX-STATION-AND-LIGHTING（駅名看板見切れ・駅土台コンクリートめり込み・突然の暗転トーン不具合の根本修正）
- **変更ファイル**: `src/world/trainStationBuilder.ts`、`src/world/trainCabinView.ts`、`src/world/environment.ts`、`src/world/timeOfDay.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **特定した根本原因と修正内容**:
  1. **駅名看板の文字見切れ（中央駅・竹芝駅）**:
     - **原因**: `CITY_TRAIN_STATION_SPEC.stationName`（`'中央駅（竹芝線）'`）をそのまま `` `🚃 ${spec.stationHiragana}（${spec.stationName}）` `` として連結していたため括弧二重の極長文字列となり、さらに `createStationSignTexture()`（幅 512px）が固定 42px で `maxWidth` 指定なしに描画していたため左右が見切れていた。
     - **修正**: `TrainStationPlacementSpec.signTitle` を追加し、元の街側を「1行目: `ちゅうおうえき（中央駅）` / 2行目: `たけしば いき / ¥200`」、竹芝側を「1行目: `たけしばえき（竹芝駅）` / 2行目: `もとのまち いき / ¥200`」へ整理。`drawFittedCenteredText()`（`ctx.measureText` 動的フォント縮小＋`ctx.fillText(..., maxWidth)` 二重ガード）を導入し、全駅看板・券売機画面・車内 LCD が必ず看板幅の 86%（440px / 512px）以内に中央揃えで収まるよう修正。
  2. **駅改札入口・土台コンクリートへの身体めり込み（中央駅・竹芝駅）**:
     - **原因**: `station_only_lite.glb` の実測解析により、西側ホームのコンクリート土台は `lx ∈ [-15.024, -1.394]`, `lz ∈ [-44.516, +15.835]` 全域で高さ `Y = 1.324m` の水平床であった一方、従来の入口スロープ（`lx ∈ [-15.6, -11.2]`）が土台内部へ 3.82m 突き刺さっており、さらに `platform_main` が `lx = -11.4` からしか登録されていなかったため、入口付近でプレイヤーがコンクリート床の下（`Y = 0.15m → 1.32m`）を歩き身体の半分が埋まっていた。
     - **修正**: プラットフォーム高さを実測上面 +1mm の `TRAIN_STATION_PLATFORM_HEIGHT = 1.325m`（`RAW_PLATFORM_FLOOR_Y = -1.3175`）へ厳密整合。入口スロープ（歩行サーフェス・上面一致天板・楔状コンクリート基礎・両側手すり＆安全コライダー）をコンクリート土台北縁の完全外側 `lx ∈ [-18.55, -15.02]`（中央駅 `Z ∈ [142.65, 146.18]` で南外周歩道内・車道非干渉、竹芝駅 `Z ∈ [57.45, 60.98]`）へ移設し、`platform_main` を土台全域 `lx ∈ [-15.06, -1.38]`, `lz ∈ [-44.2, +15.8]` へ拡張（スロープ終端と 4cm 重複接続）。入口アーチ看板・ガラスフェンス・コンコース判定・券売機・改札機・乗降スポーン座標・`train_car_lite.glb`（車輪 `0.249m` / 線路 `0.239m`）をすべて床面高 `baseGroundY + 1.325m` と整合させた。
  3. **急に画面全体が暗いトーンに切り替わり暗部が真っ黒に潰れる不具合**:
     - **原因（主犯）**: `src/world/environment.ts` の非同期 Poly Haven `.hdr`（`kloofendal_38d_partly_cloudy_puresky_1k.hdr`）ロードが起動数秒〜十数秒後に完了した瞬間に、`pmremGenerator.fromEquirectangular(hdrTexture)` で `scene.environment` を突然差し替えていた。実写高ダイナミックレンジ HDRI の極端に暗い下半球および WebGL2/iOS Safari 上での `HalfFloatType` 非同期 PMREM 切替により、「昼・晴れ」UI 表示のまま突然全体が暗くなり、IBL 依存度の高いバス・バイク・駅舎（`Trim_Material` メタリック部等）の暗部が真っ黒に潰れていた。
     - **原因（副因）**: `src/engine/scene.ts` のエリア切替完了（`performTrainAreaSwitch`）・電車車内ビュー終了/降車（`onExitCabinView`, `resetTrainStationsAndCabin`）・時間帯/天候切替（`cycleTimeOfDay`, `cycleWeather`）・動的 DPR 調整時に一元同期関数 `syncLightingAndTone()` が呼ばれておらず、また `webglcontextrestored` 時の PMREM 環境マップ再生成も欠けていた。
     - **修正**: 非同期 Poly Haven `.hdr` ホットスワップを廃止し、都市コンクリート照り返し下半球＋反対側空バウンスフィル球を備えた昼光校正済みプロシージャル青空 PMREM（`createInitialDaySkyEnvTarget`）を起動フレーム 0 から終了まで単一安定ソースとして統一。`CityEnvironmentHandle` に `ensureEnvironmentAttached()` / `rebuildEnvironment()` を追加し、`TimeOfDayController.applyCurrentState()` で `dirLight.visible = true` / `hemiLight.visible = true` を常時保証、一元同期関数 `syncLightingAndTone()` を時間帯・天候切替、エリア移動完了、電車降車、DPR 調整、WebGL コンテキスト復旧（PMREM 再生成付き）のすべてへ接続。
- **循環参照・整合性チェック結果**:
  - `src/` 全 123 TS/TSX ファイルの `import` 依存グラフ検査を実施し、**値レベル循環参照 0 件**（`Value-import cycles: 0`）を確認。
  - 全 7 変更ファイルについて未使用インポート 0 件・厳密括弧レキサーエラー 0 件を確認し、Node 22 `--experimental-strip-types` による `CollisionWorld` 実コード走行シミュレーション（中央駅・竹芝駅とも往路/復路 0.1m 刻み歩行でエラー 0 件・沈み込み 0mm）を通過。
  - ビルド表記を `BUILD: FIX-STATION-LIGHTING` / `my-3d-game (FIX-STATION-LIGHTING)` へ更新（`import.meta.env.BASE_URL`・セーブ互換・起動エラーバナー・竹芝マップ刷新非着手すべて厳守）。
- **検証ランク**: **状態B**（`station_only_lite.glb` / `train_car_lite.glb` / `takeshiba_district_lite.glb` 実座標バイナリ解析、Node 22 `CollisionWorld` 往復歩行高さシミュレーション、`src/` 全 123 ファイル値レベル循環参照 0 件チェック、未使用インポート/構文整合の静的監査を完了。環境制約により `npm install` / `npm run build` はスキップ、GitHub Actions ビルドおよび状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: PHASE 6-MAP1（視認性を邪魔しない「詳細全体マップ切替＋目的地ピンガイド」の実装）
- **新規ファイル**:
  - `src/world/mapPoiRegistry.ts`（`three`・他モジュール依存 0 の純粋 TypeScript リーフモジュール：実コード座標準拠のエリアレイアウト［`city` / `takeshiba`］・ひらがな併記 POI レジストリ［もとのまち 13 件・たけしば 6 件＝計 19 件］・距離計算・10m 到着判定・2D Canvas 座標変換・フィット計算を一元管理。将来の竹芝施設追加は `MAP_POIS` へ 1 エントリ追加するだけで自動反映）
  - `src/ui/FullAreaMapModal.tsx`（3D カメラ追加ゼロ・軽量 2D Canvas 専用の全体マップモーダル。閉鎖中は未マウントで描画/更新負荷 0。`devicePixelRatio` 上限 2 対応・`もとのまち`⇄`たけしば` タブ切替［竹芝 GLB 未ロード時も静的レイアウト＋7 棟＋湾岸＋竹芝駅を描画］・1 本指ドラッグパン＆2 本指ピンチズーム＆マウスホイールズーム・`＋`/`−`/`ぜんたい`/`いまのばしょ` ボタン・北コンパス＆スケールバー・重なり回避付き POI ラベル・スポット一覧チップ・凡例・目的地選択カード）
- **変更ファイル**: `src/ui/Minimap.tsx`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **主な実装内容**:
  1. **普段の視認性を維持した起動・終了・排他導線**:
     - 通常プレイ画面のレイアウトを一切狭めず、既存円形ミニマップ本体（右下に控えめな `🗺` バッジ添え）タップ、または外付けキーボード `M` キーで詳細全体マップを開閉トグル。
     - タイトル画面・ポーズ画面・逮捕連行シネマティック・電車乗車/暗転中・券売機/コンビニ/ATM/自宅/ミッション/NPC会話モーダル中は開かない相互排他制御を実装。表示中は `engine.setFullMapOpen(true)` とイベント伝播停止により背面のタッチスティック・カメラ回転・キーボード移動/インタラクト貫通を完全遮断。
     - 右上の大きな `✕ とじる` ボタン、オーバーレイ背景タップ、`M` / `Esc` キーで即座にプレイ画面へ復帰。
  2. **目的地ピン＆方向ガイド機能**:
     - 詳細マップ上の POI または任意地点タップで選択カード（場所名・説明・同一エリア距離または別エリア時の「えき から でんしゃ に のろう！」案内・`📍 ここへ いく` / `ピンを けす`）を表示。
     - 目的地ピン設定中は、詳細マップ上の脈動ドロップピン＆破線ガイド、通常ミニマップ上の脈動ピン（レーダー範囲外は外縁方向矢印）、およびミニマップ直下のコンパクトナビチップ（例：`📍 ちゅうおうえき まで 85m` ＋ `✕` 解除）を同期表示。
     - 同一エリアで目的地半径 `10m` 以内へ到着すると自動でピンを解除し、お祝いトースト（`📍 ついたよ！`）を表示。タイトル復帰・ニューゲーム・セーブデータ初期化時もクリーンに整合を維持。
  3. **性能・循環参照・ビルド表記**:
     - 追加ドローコール `0`・新規 3D アセット `0`・`saveSystem.ts` / `index.html` 起動エラーバナー / `import.meta.env.BASE_URL` へ一切非干渉。
     - `src/` 全 123 TS/TSX ファイルの循環参照チェック（Tarjan SCC）で**値レベル循環参照 0 件**・**変更領域の型含む循環参照 0 件**を確認し、Node 22 `--experimental-strip-types` 単体テスト＆`CITY_METRICS` 座標整合スモークテストを通過。ビルド表記を `BUILD: PHASE 6-MAP1` / `my-3d-game (PHASE 6-MAP1)` へ更新。
- **検証ランク**: **状態B**（純粋ロジック単体テスト・`CITY_METRICS` 座標整合スモークテスト・`src/` 全 123 ファイル循環参照 0 件チェック・未使用インポート/ローカル変数/エクスポート整合の静的監査を完了。環境制約により `npm install` / `npm run build` はスキップ、GitHub Actions ビルドおよび状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: PHASE 6-TRAIN1b（分離済み駅＋動く電車・自動改札・明るい車内＆車窓ビュー・ひらがな往復体験）
- **配置アセット構成＆メタ情報検証（状態B）**:
  - `public/assets/train/station_only_lite.glb`（2.20 MB / 2,301,800 bytes・3 primitives = 3 DC・**30,929 tris**・8 images・BBox `min=[-20.87, -3.16, -62.90]`, `max=[+17.68, +7.81, +22.68]`・駅ホーム単体）
  - `public/assets/train/train_car_lite.glb`（2.57 MB / 2,695,412 bytes・4 primitives = 4 DC・**28,514 tris**・11 images・BBox `min=[-1.70, -2.81, -43.39]`, `max=[+1.70, +2.67, +15.75]`・実寸 幅 `3.40m` × 高 `5.49m` × 長 `59.14m`・ローカル Z 軸直進配置［先頭 `+Z`］）
  - 旧 `public/assets/train/train_station_merged_lite.glb` は削除し、読み込み参照を完全除去（二重ロード・VRAM 無駄消費ゼロ）。
  - ※ Google Drive プラグインの OAuth スコープ制約（`drive.file` のみ閲覧可）によりユーザーアップロード済みの `PROJECT_REAL_CITY/Train_Lite/` が直接列挙できなかったため、同一元ソース（59,443 tris・4マテリアル・11画像・同一原点）のリポジトリ内 `assets_staging/train_ride_lite.glb` から該当ノードを厳密分離・マテリアル統合し、三角形数（`30,929` / `28,514`）・バウンディングボックス寸法（`3.40m × 59.14m × 5.49m`）・glTF 2.0 バイナリ整合を完全一致検証して配置済み。
  - 両ファイルは `import.meta.env.BASE_URL` 基準 URL で 1 回のみロードし、中央駅・竹芝駅の双方で共有テンプレート再利用（読込失敗時も安全フォールバックで黒画面停止なし）。
- **新規ファイル**:
  - `src/world/trainCabinView.ts`（`three` と `type TimeOfDayMode` のみ依存する独立リーフモジュール：初回乗車時に遅延初期化し再利用する明るい日本の通勤電車内 3D ビュー［ベンチシート・揺れるつり革 18 基 `InstancedMesh`・手すり・両開きドア・左右大窓・ドア上 512×128 LCD 案内パネル］＋高架・架線柱・街並みビル・東京湾＆つり橋・雲の軽量スクロール車窓＋控えめな車体揺れ。非乗車時は更新/描画 0 DC）
- **変更ファイル**: `src/world/trainStationBuilder.ts`、`src/world/takeshibaAreaBuilder.ts`、`src/gameplay/trainTransitSystem.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TrainTicketModal.tsx`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **主な実装内容**:
  1. **子どもが一人で迷わず完結できる「①きっぷ → ②かいさつ → ③でんしゃ → 車内 → 到着 → 帰還」導線**:
     - コンコース・券売機・改札・ホームにひらがな併記の 3D 案内看板（`① きっぷうりば` / `② かいさつぐち` / `③ のりば`）と次ステップを強調点滅する床ガイド矢印を配置。
     - 券売機（既存 `paymentPractice` けいさんモード ON/OFF 連携・竹芝側無料帰還きっぷ維持）で「たけしば いき（¥200）」／「もとのまち いき（¥200）」を購入でき、切符所持中は街・竹芝問わず上部 HUD に `🎫 たけしば いき` / `🎫 もとのまち いき` を常時表示。
     - **自動改札機（チケットゲート）**: コンコース区画ガラスフェンス＋可動フラップ扉2枚＋LEDランプ＋動的コライダー（`ticket_gate_bar`）を配置。未所持接近時は進入ブロック＆「きっぷを かってね！」案内、切符所持接近／インタラクト時は「ピッ！」音でフラップとコライダーが自動開放。ホーム側からの退出時は常時自動開放し、ゲート境界の挟み込み防止安全ゾーン内ではコライダーを再有効化しない設計でスタックを構造上ゼロ化。
     - **動く電車（入線・停車・発車・到着待機）**: 切符所持で改札通過／ホーム進入すると `train_car_lite.glb` がローカル Z 軸方向から滑らかに減速入線して停車＆到着チャイム再生。乗車ボタンで切符消費・ドア閉め音・発車メロディとともに先頭 `+Z` 方向へ加速発車し、目的地ホーム到着時も停車中（減速停車直後）の電車の横へ降り立ち、離席後に自然発車する往復ループを実装。
  2. **乗車中の明るい車内・車窓体験＆音響（iPad Air 60FPS 維持）**:
     - 約 6.5 秒の `cabin_ride` フェーズ中は独立した超軽量 `cabinScene` のみを描画（市街地・竹芝シーンの描画/シャドウ計算を完全スキップ）、右上に 46px 以上の「スキップ ▶」ボタン、上部＆ドア上 LCD に「つぎは たけしば（竹芝）」→「まもなく たけしば（竹芝）」（帰りは「もとのまち（中央駅）」）を表示。
     - `SoundManager` に自動改札通過「ピッ！」（`playTicketGatePass`）・未所持警告（`playTicketGateReject`）・ドア閉めエア音（`playTrainDoorClose`）・入線チャイム（`playTrainApproachChime`）・Web Audio 合成「ガタンゴトン」走行リズム（`updateTrainCabinAudio`）を追加。
  3. **循環参照・TDZ・互換性チェック**:
     - `src/` 全 121 TS/TSX ファイルに対する Python 依存グラフ（Tarjan SCC）検査を実行し、**値レベル循環参照 0 件**、および新規・変更モジュール（`world/`・`gameplay/`・`ui/`・`audio/`・`engine/`）の**型 import 含む循環参照 0 件**を確認。
     - `FIX-BLACK-SCREEN` 起動エラーバナー・竹芝 GLB 遅延ロード・アクティブエリア限定更新/描画・`saveSystem.ts` 後方互換をすべて維持し、ビルド表記を `BUILD: PHASE 6-TRAIN1b` / `my-3d-game (PHASE 6-TRAIN1b)` へ更新。
- **検証ランク**: **状態B**（GLB 2 ファイル生成＆バイナリ構造/三角形数/寸法検証、`src/` 全 121 ファイル循環参照 0 件チェック、Node 22 `--experimental-strip-types` による V8 TDZ スモーク・`TrainTransitSystem` 往復/スキップ/セーブ互換テスト・自動改札挟み込み防止＆動く電車状態遷移テスト・未使用ローカル/インポート静的監査を完了。環境制約により `npm install` / `npm run build` はスキップ、GitHub Actions ビルドおよび状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: FIX-BLACK-SCREEN（本番起動時 `ReferenceError: Cannot access 'M' before initialization.` 根治・循環参照/TDZ 解消・起動エラーバナー導入）
- **新規ファイル**:
  - `src/world/normalTextureUtil.ts`（`createNormalTextureFromHeight` を `THREE` のみ依存の独立リーフへ分離）
  - `src/vite-env.d.ts`（`/// <reference types="vite/client" />` による `import.meta.env.BASE_URL` の厳密型定義）
- **変更ファイル**: `src/world/takeshibaAreaBuilder.ts`、`src/world/trainStationBuilder.ts`、`src/world/sharedPbrTextures.ts`、`src/world/vegetationSystem.ts`、`src/world/groundDetails.ts`、`src/world/eastJapanStreet.ts`、`src/world/westNewTown.ts`、`src/gameplay/homeGarageSystem.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`index.html`、`docs/PROGRESS.md`
- **特定した根本原因および潜在リスク**:
  1. **【確定真犯人・V8 再現確認済み】`src/world/takeshibaAreaBuilder.ts` 内の同期クロージャ TDZ**：
     - PR #10（`467aa24`）で追加された `createTakeshibaAreaController()` 内で、`const fallbackStation = ensureReturnStation()`（L421）が起動時に同期実行され、クロージャ `ensureReturnStation()` 内の `returnStation.setNightFactor(currentNightFactor)`（L415）が、7行下で宣言されている `let currentNightFactor = 0`（L428）を初期化前に読み取っていた。
     - `tsc` はアロー関数クロージャ内の参照順序を検査しないため CI ビルドを通過していたが、本番実行時には `ReferenceError: Cannot access '<minified name>' before initialization` が起動直後に 100% 発生し、`startGameEngine()` が即死して画面が真っ黒のまま停止していた。
  2. **モジュール間循環依存（型 import 含む `ALL-SCC`）とトップレベル即時評価の整理**：
     - 全 `src/` 依存グラフ解析により、値レベル閉路は 0 件である一方、`world/infraGeometry.ts` →（type）→ `world/sharedPbrTextures.ts` → `world/vegetationSystem.ts` → `world/parkPlaygroundBuilder.ts` → `world/infraGeometry.ts` の循環経路が存在した。`createNormalTextureFromHeight` を独立リーフ `src/world/normalTextureUtil.ts` へ切り出し、`world/` の依存を完全 DAG 化。
     - トップレベルで他モジュールの定数・関数を即時評価していた `src/App.tsx`（`INITIAL_STATUS`）および `src/gameplay/homeGarageSystem.ts`（`GARAGE_COMPATIBLE_IDS`）を、それぞれ `useState(createInitialStatus)`・`getGarageCompatibleIds()` の遅延初期化へ変更。
  3. **潜在的な関数内前方参照の解消**：
     - `src/engine/scene.ts` の `SoundManager` コールバック内 `emitStatus()` 前方参照（`emitStatusSafe` ガード化）および `performTrainAreaSwitch`/`executeTrainInteractAction` の `inputManager` 前方参照（宣言順序を前方へ移動）を解消。
     - `src/world/eastJapanStreet.ts`・`src/world/westNewTown.ts` の `void load...Glb()` 呼び出しを `applyNightState` 定義後へ移動。
- **サブパス対応・遅延ロード・再発防止**:
  - `TRAIN_STATION_GLB_URL` および `TAKESHIBA_DISTRICT_GLB_URL` を `import.meta.env.BASE_URL` 基準の URL 解決へ統一（`base: './'` および `/my-3d-game/` のいずれでも安全に解決）。
  - `trainStationBuilder.ts` に純粋座標計算 `computeTrainStationLayout()` を抽出し、`takeshibaAreaBuilder.ts` は起動時に `takeshiba_district_lite.glb`（7.7MB）も帰還用 3D 駅も生成せず、初回竹芝遷移時にのみ遅延構築するよう徹底。
  - `index.html` のモジュール読込前に軽量な `window.addEventListener('error' / 'unhandledrejection')` バナーを配置（通常時は非表示・DOM 生成ゼロ、エラー時のみ上部赤バナー表示）。
  - ビルド表記を `BUILD: FIX-BLACK-SCREEN` / `my-3d-game (FIX-BLACK-SCREEN)` へ更新。
- **検証ランク**: **状態B**（Node 22 V8 上で修正前 `createTakeshibaAreaController` の TDZ `ReferenceError` 再現および修正後の正常通過・全 `.ts` モジュール評価・依存グラフ閉路ゼロ・全関数前方参照ゼロを検証完了。環境制約により `npm install` / `npm run build` は未実行、GitHub Actions ビルドおよび状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: PHASE 6-TRAIN1a（駅・券売機・電車乗車による竹芝エリア往復移動基盤）
- **配置アセット＆メタ情報検査（状態B）**:
  - `public/assets/train/train_station_merged_lite.glb`（5.34 MB / 5,601,800 bytes・4 primitives = 4 DC・59,443 tris・`extensionsUsed: ['KHR_materials_emissive_strength']`・`extensionsRequired: None`・`KHR_materials_transmission` なし）
  - `public/assets/takeshiba/takeshiba_district_lite.glb`（7.70 MB / 8,077,852 bytes・7 nodes・126 primitives・77,613 tris・`extensionsUsed/Required: ['EXT_texture_webp']`・`KHR_materials_transmission` なし）
  - ※ 両ファイルともリポジトリ内 `assets_staging/` の軽量化済み同一アセットを `public/assets/` 配下へ配置＆メタ検証完了（`assets_staging/takeshiba_district_colliders.json` の実測建物座標も活用）。
- **新規ファイル**:
  - `src/world/trainStationBuilder.ts`（共有テンプレート1回ロード・中央駅/竹芝駅ビルダー・入口スロープ＆ホーム歩行面・転落防止OBB・3D自動券売機・案内サイン）
  - `src/world/takeshibaAreaBuilder.ts`（初回乗車時遅延ロード・独立 `CollisionWorld`・`TAKESHIBA_ROADS_GROUND` 96×96 2Dハイトフィールドベイク・7建物OBB＆東側海面護岸ガード・東京湾軽量海面1 DC・共有テンプレート帰還用竹芝駅）
  - `src/gameplay/trainTransitSystem.ts`（切符所持・残高/けいさんボーナス精算・近接検知・発車〜遅延ロード待機〜エリア切替〜到着トランジション状態機械）
  - `src/ui/TrainTicketModal.tsx`（`PHASE 5-KONBINI3b` の `src/ui/paymentPractice/PaymentPracticePanel` 再利用・けいさんモードON/OFF連動・通常ワンタップ発券＆残高不足表示）
- **変更ファイル**: `src/world/collisionWorld.ts`、`src/world/japaneseProps.ts`、`src/audio/soundManager.ts`、`src/systems/saveSystem.ts`、`src/gameplay/homeGarageSystem.ts`、`src/gameplay/index.ts`、`src/engine/scene.ts`、`src/ui/Minimap.tsx`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **配置座標**:
  - **中央駅（竹芝線）**: `origin = (-1.5, 0.0, 161.2)`、`rotationY = -Math.PI / 2`、`scale = 0.72`（フットプリント `X∈[-17.8, +43.8], Z∈[146.2, 173.9]`・駅前ロータリー正面の南外周道路外側歩道直結、南外周ガードレール `X∈[-16, +16]` を開口・重複街路樹 `x=±28, z=145.45` を整理）。ホーム床 `Y = +1.325m`、入口スロープ `Z∈[145.6, 150.0]`、券売機 `(-2.7, 1.325, 151.4)`、乗車口 `(-0.65, 1.325, 158.4)`。
  - **竹芝エリア＆竹芝駅（帰還用）**: `takeshiba_district_lite.glb` 原点 `(0, 0, 0)`、安全移動境界 `X∈[-84, +72], Z∈[-84, +88]`＋東側護岸ドロップガード2区間＋実測建物7棟 OBB。竹芝駅 `origin = (-12.0, 0.06, 76.0)`、`rotationY = -Math.PI / 2`、`scale = 0.72`（南側オープン広場・高層ビル群正面、北向き `-Z` 開放）。
- **iPad Air 60FPS / VRAM 対策**:
  - `takeshiba_district_lite.glb` は起動時には一切ロードせず、**初回竹芝行き乗車時のトランジション暗転裏で遅延ロード（lazy load）**。
  - 帰還用竹芝駅は中央駅で読み込み済みの `train_station_merged_lite.glb` テンプレートを共有クローン再利用（追加ジオメトリ/テクスチャ VRAM ほぼ 0）。
  - アクティブエリア限定描画＆更新構造を実装（竹芝滞在中は既存市街地の全ルートを非表示化し、NPC・AI交通・運転車両・パトカー・犬・野鳥・噴水・水たまり・自宅・コンビニ・街具の毎フレーム更新＆衝突判定を完全停止）。
  - `CollisionWorld` に `useCitySidewalkProfile` オプションを追加し、竹芝エリアは独立 `CollisionWorld` ＋ロード時1回ベイクの `96×96` 2D ハイトフィールド（約 36KB RAM・O(1) 補間・毎フレーム Raycaster 0）で落下ゼロ＆軽量接地を実現。全追加オブジェクト `castShadow = false`、毎フレーム GC 確保 0。
- **セーブ互換＆ビルド表記**: `my3dgame.save.v1` にオプショナル `trainTransit?: { toTakeshibaTickets, toCityTickets, hasVisitedTakeshiba }` を追加（旧セーブ互換厳守・再起動時は安全に中央シティへ復帰）。ビルド表記を `BUILD: PHASE 6-TRAIN1a` / `my-3d-game (PHASE 6-TRAIN1a)` へ更新。
- **検証ランク**: **状態B**（GLB 配置＆メタ情報検証・TypeScript 静的参照/構文整合チェック完了、`npm install`/`npm run build` は環境制約によりスキップ、状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: PHASE 6-IMPACT1（車両衝突時の街具傾き・倒壊＆45秒後自動復元）
- **新規ファイル**: `src/world/propImpactMath.ts`、`src/world/propImpactSystem.ts`
- **変更ファイル**: `src/world/collisionWorld.ts`、`src/vehicle/vehicleController.ts`、`src/vehicle/vehicleDamageEffects.ts`、`src/world/infraGeometry.ts`、`src/world/streetLights.ts`、`src/world/japaneseProps.ts`、`src/world/plazaParkStructures.ts`、`src/world/expandedWorld.ts`、`src/world/cityLotExteriors.ts`、`src/world/livingStreetProps.ts`、`src/world/japaneseLandmarks.ts`、`src/world/g2GlbEnhancements.ts`、`src/world/eastJapanStreet.ts`、`src/world/westNewTown.ts`、`src/traffic/trafficLights.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **実装内容**:
  1. **対象街具の特定と 3 ティア分類（建物・塀・生垣・公園外周柵・ベンチ・自販機・2本脚ファサード看板・架線一体電柱は除外）**:
     - **Light ティア**（車速 `>= 3.2 m/s`・法線 `>= 2.2 m/s`、自転車可）：道路標識 32基（`rs_*`）、駅前ロータリーボラード 20本（`plaza_bollard_*`）、商業駐車場ポール 12本（`lot_ppole_*`）、自販機横リサイクルボックス 13基（`living_bin_*`・`vehicleOnly: true` OBB 化）
     - **Medium ティア**（車速 `>= 5.0 m/s`・法線 `>= 3.4 m/s`、自転車不可）：通常街灯 67基（`street_light_*` / `wnt_conn_lamp_*` / `ejs_conn_lamp_*`）、公園・駅前グローブ灯 14基（`park_plaza_lamp_*`）、店舗パイロン看板 6基（`sign_*`）、歩道ガードパイプ 8区間（`lot_gpipe_*`・`rail_fold`）、赤い郵便ポスト 8基（`city2_postbox_*`）
     - **Heavy ティア**（車速 `>= 6.5 m/s`・法線 `>= 4.5 m/s`、自転車不可）：中央交差点信号機 4基（`traffic_light_pole_*`）、駅前・幹線大型ダブル街灯 4基（`g2_road_lamp_*`）、東側商店街独立電柱（架線一体除外・`horizSpan <= 3.5m` の `ejs_pole_*` 2基＋付属街灯アーム）、W型波型ガードレール（市街地・外周 `gr_*` の 14m 超を約 10m 区間へ分割した全区間＋西接続 2区間 `wnt_conn_guardrail_*`＋東接続 2区間 `ejs_conn_guardrail_*`・`rail_fold`）、石灯籠 8基（`city2_lantern_*`）
  2. **衝突時の傾き・倒壊アニメーション・コライダー無効化＆エフェクト**:
     - `CollisionWorld` に `disabled` フラグ・`setColliderEnabled`・`getCollider` を追加し、街具倒壊瞬間にコライダーを一時無効化して車両の進路を塞がないよう保護（`VehicleController` で 1 フレーム最大 2 街具まで連続倒壊＆再衝突解決、ティア別の速度維持率と車両ダメージスケール軽減を適用）。
     - `PropImpactSystem` により進行方向（`pole_fall`）またはレール垂直蝶番方向（`rail_fold`）への軽量キネマティック倒壊＆微小バウンド補間を再生し、倒壊した街灯は夜間動的 `PointLight` 候補除外およびハロー／ライトプール消灯へ連動。
     - `VehicleDamageEffects.emitPropImpactEffects`（既存火花/破片プール共有）＋既存 `SoundManager.playVehicleImpact` ＋カメラシェイク＋歩行者/ハト驚き反応を連動。
  3. **45 秒後・安全距離確認付き自動復元**:
     - 倒壊から `45.0s` 経過後、プレイヤーおよび全車両（運転可能・AI 交通・パトカー）が対象街具から安全距離外へ離れていることを確認したうえで `1.1s` の滑らかな直立補間を実行し、直立完了時にコライダーを再有効化（復元途中の再接近時は安全待機へ退避）。
- **ビルド表記・性能（iPad Air 60FPS 維持）**: `BUILD: PHASE 6-IMPACT1` / `my-3d-game (PHASE 6-IMPACT1)` へ更新。毎フレーム全街具を走査せず `activeProps` のみ更新（`fallen` 待機中の行列計算/GPU 転送 0）、追加ドローコール **0**、追加テクスチャ・VRAM **0 MB**、`castShadow` 追加 **0**、毎フレーム GC 確保 **0**。
- **検証ランク**: **状態B**（Node 22 `--experimental-strip-types` 単体テスト＆厳格手動監査完了、`npm install`/`npm run build` は環境制約によりスキップ、状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: HOME-05-07B-12（自宅内生活アクション：ソファ・椅子着座／シャワー入浴演出／クローゼット着替え）
- **新規ファイル**: `src/world/playerHomeLifeConfig.ts`、`src/player/playerOutfitCatalog.ts`、`src/player/playerOutfitAccessories.ts`
- **変更ファイル**: `src/systems/saveSystem.ts`、`src/player/playerWetness.ts`、`src/player/playerController.ts`、`src/world/playerHomeBuilder.ts`、`src/audio/soundManager.ts`、`src/gameplay/homeGarageSystem.ts`、`src/gameplay/index.ts`、`src/engine/scene.ts`、`src/ui/HomeGarageModal.tsx`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`docs/PROGRESS.md`
- **実装内容**:
  1. **HOME-05（自宅ソファ・書斎チェア着座＋首・頭ボーン安全角クランプ）**:
     - `player_home_luxury_v3.glb` の実頂点プロファイルに同期し、1F リビングソファ（`Sofa_01`・北向き着座）および 2F 書斎チェア（`GreenChair_01`・南向きデスク正面）を `HOME_SEAT_SPECS` へ定義。
     - `playerHomeBuilder.ts` に同フロア最近接判定と家具 OBB 外安全起立座標を追加し、既存 `.home-interact-btn`／`E`・`F` キーからシームレスに着座・起立可能とした。
     - 公園ベンチ `FIX-BENCH-HEAD` の角度クランプ式を共有純粋関数 `computeClampedSitHeadAngles`（左右 `±45°`・上下 `±20°`・傾き `±10°`）へ抽出し、自宅着座中も不自然な首垂れ・回転を根絶。着座・起立時のクッション＆布擦れ音（`SoundManager.playHomeSeat`）を連動。
  2. **HOME-07B（2F シャワー入浴演出＆清潔・リフレッシュ状態）**:
     - 2F 浴室レインシャワー（`Shower_RainHead` / `Bath_Stool` 付近、`X >= 5.35` ガラス壁外誤反応防止）から「🚿 シャワーを浴びる」を実行可能にし、既存バスタブお湯はりトグルと空間分離して共存。
     - `4.2s` の入浴演出（`evaluateHomeShowerPhase`）中は浴室室内待機＋緩やかパンカメラ・軽量ミスト進捗 UI・48 粒水滴＋24 粒湯気パーティクル（ゼロアロケーション、`PointsMaterial` 既存水滴テクスチャ共有）と Web Audio 開始/流水/完了チャイム（`playHomeShowerStart` / `playHomeShowerComplete`）を再生。
     - 入浴完了時に `PlayerWetnessController.dryImmediately()` で雨濡れと滴下パーティクルを即時リセットし、60 秒間の「✨ リフレッシュ」状態（移動スピード `+12%`、上部 HUD ピル表示）を付与。
  3. **HOME-12（2F クローゼット着替え＆セーブ後方互換）**:
     - 2F 主寝室南側の無窓ベタ壁（`X[0.85, 3.15], Z[3.38, 4.04]`）に和モダン・ホテルライククローゼット（ウォルナットルーバー引戸・全身鏡・天袋＆棚・ハンガーパイプ＆色違い衣類 5 着・内部温色 LED・接近/試着時右引戸自動スライド、`furn2f_closet` OBB、`28m` 内装距離カリング連動）を構築（追加テクスチャ 0・`castShadow = false`）。
     - 「スタンダード」「アーバンネイビー（メガネ）」「ストリートレッド（サングラス）」「クリーンホワイト」「フォレストカーキ（マフラー）」「ミッドナイトモード（サングラス＆マフラー）」の 6 パターンを `PLAYER_OUTFIT_CATALOG` へ実装。`Boy01_Body_MAT1` への単一統合 `onBeforeCompile` シェーダ（`phase5-home12-player-body-v2`、肌・顔・黒髪を保護し追加 DC/VRAM 0）＋共有軽量マージアクセサリー `PlayerOutfitAccessoriesController`（`createNormalizedBoneLookup` で `Head`/`Neck` 接続、未装着 `visible = false` +0 DC）でリアルタイム試着＆切替を実現。
     - 決定した服装 ID は `saveSystem.ts`（`my3dgame.save.v1` のオプショナル `playerOutfitId`）へ即時保存され、外出後や再読み込み後も維持。旧 v1 セーブ欠損・不正値時は `'default'` へ安全フォールバックし、New Game / 初期化時もクリーンリセット。
- **ビルド表記・性能（iPad Air 60FPS 維持）**: `BUILD: HOME-05-07B-12` / `my-3d-game (HOME-05-07B-12)` へ更新。追加テクスチャ・VRAM **0 MB**（既存水滴/湯気テクスチャ再利用）、すべての追加メッシュ/パーティクル `castShadow = false`、シャワーパーティクル・未使用アクセサリー・28m 遠方時は `visible = false`（+0 DC）、毎フレーム GC 確保 **0**。
- **検証ランク**: **状態B**（Node 22 `--experimental-strip-types` による `saveSystem.ts` 後方互換＆全6着ラウンドトリップ・`playerOutfitCatalog.ts`・`computeClampedSitHeadAngles` 角制限・`evaluateHomeShowerPhase` 進行・座席/クローゼット OBB クリアランス検証および全変更ファイル静的構文/strict 型監査完了／環境ルールに従い `npm install`・`npm run build` は未実行、GitHub Actions にてビルド検証予定／状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: PHASE 4-C（パトカー障害物回避＆スタック脱出・SWAT警官スポーン厳格化・自然な逮捕演出）
- **変更ファイル**: `src/world/collisionWorld.ts`、`src/police/policeCruiser.ts`、`src/police/policeSystem.ts`、`src/police/arrestCinematic.ts`、`src/pedestrians/pedestrianAnimation.ts`、`src/player/playerController.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **特定した原因**:
  1. **パトカーの障害物引っかかり＆スタック**: `PoliceCruiser` の前方センサーがカメラ遮蔽用 `raycastCameraOcclusion`（高さ `Y+0.9m` 固定、太さゼロ、`vehicleOnly` 除外、車体前方 `+2.2m` 起点）を流用していたため、ガードレール・ボラード・車両ガード・電柱等の細柱を見落としバンパー直前も死角になっていた。さらにバック切り返し時の逆向き操舵符号および左右開け側評価（`Math.min` による同値化）により壁際で抜け出せず立ち往生しやすかった。
  2. **走行中の SWAT 警官瞬間出現・点滅・瞬間移動**: `PoliceSystem.updatePursuitSwatOfficers()` が毎フレーム「`dist <= 22m` かつ `speed <= 3.8 m/s`」の単純閾値のみで `visible` を即切替し、停止継続タイマーやヒステリシスを持たず、さらに左右ドア側判定も毎フレーム反転していたため、減速・通過のたびに車体横へ点滅・ワープ出現していた。
  3. **確保時の突然の背面拘束ポーズ**: `PlayerController.setCinematicEscortPose()` が連行演出開始 `0.65s` 以降に腕ボーンへ背後回転（`slerp`）と首・背骨の前屈を強制適用していたため、警官に捕まる前から不自然に両腕を背中に回された状態になっていた。
- **修正・実装内容**:
  1. **パトカー軽量障害物回避＆スタック脱出（`collisionWorld.ts` / `policeCruiser.ts`）**:
     - `CollisionWorld.raycastVehicleSensor()`（ゼロアロケーション 2D 膨張 OBB レイキャスト）を新設し、`resolveVehicleCollision` と同一対象（`maxY >= 0.25` の建物・ガードレール・電柱・標識・ボラード・`vehicleOnly`・外周境界）を車幅マージン込みで検知。
     - 前方（中央・左斜め `±0.42 rad`・右斜め・広角 `±0.90 rad`）と動的車両障害物を統合評価してより広く空いている側へ回避ステア＋コミット保持を適用。
     - 追跡中に `1.5s` 以上車速が上がらず（または `1.65s` で変位 `< 1.4m`）立ち往生した場合は、`1.20〜1.45s` 間ハンドルを逆方向へ切ってバック切り返しを行い、脱出後の前進方向維持も追加（重い全マップ経路探索は不採用）。
  2. **SWAT 警官スポーン厳格化＆ヒステリシス状態遷移（`policeSystem.ts`）**:
     - 3 状態遷移（`'in_car' | 'chasing_foot' | 'returning'`）を導入し、「パトカーが確保接近距離内（徒歩 `9.0m` / 乗車 `10.5m`）で車速 `<= 0.25 m/s` の完全停止を `0.5s` 以上連続維持したとき」にのみドア脇へ出現（展開中はパトカーを停車ホールド）。
     - プレイヤー離脱時はヒステリシス（パトカーから `19.0m` 超／警官から `16.0m` 超、再接近 `11.5m` 以下で復帰）を設けて即消去せずパトカーの固定側ドアへ走って戻ってから乗車消去するよう改善。
  3. **逮捕・確保演出の自然化（`pedestrianAnimation.ts` / `playerController.ts` / `arrestCinematic.ts`）**:
     - `PlayerController.setCinematicEscortPose()` の強制背面拘束・頭下げボーンねじりを全廃し、自然な直立 `Idle` 待機へ統一（既存のベンチ着座頭制御 `FIX-BENCH-HEAD` は完全維持）。
     - `applyOfficerWarningGesture()`（ゼロアロケーション 2 関節 IK による片手制止・警告ポーズ）を追加し、`ArrestCinematicController` を「パトカー停車＆降車 → 警官がプレイヤーの `1.75m` 手前まで駆け寄り（追跡中だった場合はその位置をシームレス継承）→ 停止・警告モーション → 短い確保演出 → 既存罰金リザルト＆安全歩道復帰」へ刷新。
- **ビルド表記・性能（iPad Air 60FPS 維持）**: `BUILD: PHASE 4-C` / `my-3d-game (PHASE 4-C)` へ更新。新規モデル・テクスチャ・VRAM **0 MB**、追加ドローコール **0**、`castShadow` 追加 **0**、重い経路探索 **0**、毎フレーム GC 確保 **0**。
- **検証ランク**: **状態B**（Node 22 `--experimental-strip-types` による `raycastVehicleSensor`・逆転切り返し符号・SWAT 状態遷移ヒステリシス検証および差分・strict 型確認完了／オフライン環境制約により `npm install`・`npm run build` 未実行、GitHub Actions にてビルド検証予定／状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: FIX-NIGHT-LIGHTING（夜間視認性改善・月明かり底上げ＆街灯補完・軽量動的ライトプール［完全非破壊］）
- **変更ファイル**: `src/world/timeOfDay.ts`、`src/world/streetLights.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **課題と原因**:
  1. **夜間環境光・月光・悪天候夜の暗さ**: `PRESETS.night` の `hemiIntensity = 0.52`・`dirIntensity = 0.52`・`envIntensity = 0.25`・`exposure = 1.0` が控えめだったうえ、雨・曇りの夜には天候の `dirIntensityScale`（雨 `0.19`）がそのまま掛かり、月光がほぼ消失して歩道・縁石・障害物が黒潰れしていた。
  2. **街灯の空白区間と固定単一光源**: 既存街灯は 38 基（外周ループは 48m 間隔、80m〜121m の東西北延長幹線道路は街灯ゼロ）と疎であり、かつ実光源 `PointLight` は中央交差点 `(0, 7.2, 0)` の 1 基固定だったため、交差点から離れると街灯直下でも周囲の路面や障害物がまったく照らされなかった。
- **実装・調整内容**:
  - **1. 月明かり・星あかり＆夜間露出の自然な底上げ（`src/world/timeOfDay.ts`）**:
    - `PRESETS.night` を夜らしい深い紺青トーンを保ちつつ `dirColor: 0xa2c4fa` / `dirIntensity: 0.76`、`hemiSkyColor: 0x4a6aa8` / `hemiGroundColor: 0x2a364c` / `hemiIntensity: 0.82`、`envIntensity: 0.38`、`exposure: 1.08`、`fogColor: 0x14223d` / `fogDensity: 0.0029` へ調整。
    - `applyCurrentState()` に夜間専用の悪天候下限保護（`effectiveDirScale` 夜間下限 `0.58`、`effectiveHemiScale` 夜間下限 `1.0`）を追加し、雨や曇りの夜でも真っ暗にならないよう改善（昼・朝・夕方の見た目は完全不変）。
    - 昼・晴れ屋外での画面切替・UI開閉時の露出競合を監査し、`scene.ts` の動的 DPR 調整直後にも `rendererBundle.syncColorManagement()` を追加してカラー管理一貫性を補強。
  - **2. 街灯の補完配置と軽量な明かり表現（`src/world/streetLights.ts` / `src/engine/scene.ts`）**:
    - 既存 34 基の ID・座標を維持したまま、内側通り端（+4基）・80〜121m 拡張幹線延長道路（+9基）・外周道路ループ中間＆コーナー入口（+16基）の計 **29基** を追加し、東西接続 4 基を含め **計 67 基** へ拡充（すべて既存 4 `InstancedMesh` へ統合＝ドローコール増分 0、`groundDetails.ts` のベイク接地影 AO も自動同期）。
    - 地面の柔らかな光輪（ライトプール）を `7.8m → 10.8m`・夜間 opacity `0.28 → 0.40` へ拡大し、LED ランプ発光（`emissiveIntensity: 2.05 → 2.45`）と加算ハロー（`scale 2.45 → 2.75`, `opacity 0.56 → 0.64`）を適正化。
    - 中央交差点固定 1 灯の `intersectionLight` を、常設の影なし動的 `PointLight` 4 灯プール（`castShadow = false`, `distance = 26m`, `decay = 1.45`）へ置換し、`updateNearestLights(focusPos.x, focusPos.z)` で夜間のみプレイヤー／運転車両最寄りの最大 4 灯へゼロアロケーション割当（距離 30〜44m でスムーズ減衰、昼間は `intensity = 0`・更新即スキップ）。
- **ビルド表記・性能（iPad Air 60FPS 負荷対策）**: `BUILD: FIX-NIGHT-LIGHTING` / `my-3d-game (FIX-NIGHT-LIGHTING)` へ更新。新規テクスチャ・VRAM **0 MB**、街灯メッシュ追加ドローコール **0**、`castShadow` 追加 **0**、動的 `PointLight` 上限 **4 灯（全灯影なし・常設でシェーダ再コンパイルなし・昼間完全停止）**、毎フレーム GC 確保 **0**。
- **検証ランク**: 状態B（コードレビューおよび差分確認完了／オフライン環境制約によりローカル `npm install`・`npm run build` は未実行、GitHub Actions にて型・ビルド検証予定／状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: FIX-GARAGE-PAINT（自宅ガレージペイント選択不可バグ修正［完全非破壊］）
- **変更ファイル**: `src/ui/HomeGarageModal.tsx`、`src/gameplay/homeGarageSystem.ts`、`src/world/playerHomeBuilder.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/index.css`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **原因特定**:
  1. **未購入カラーの `disabled={!unlocked}` ロック（直接原因）**: `src/ui/HomeGarageModal.tsx` のペイントチップボタンが `disabled={!unlocked}` で制御されていたため、`unlockItemId === null` の「純正カラー」以外の全 6 色（ミッドナイトブルー〜マットブラック）が、ミッション画面で事前購入していない限りボタン自体が非活性となりタップ・選択・試着・購入が一切できなかった。さらに iPad タッチ環境では表示されない `title` 属性にのみ解放案内が置かれ、画面上に価格・所持金・購入ボタン・残高不足理由が表示されていなかった（実際の `onSelectPaint` ハンドラ `selectOrPurchasePaint` 自体は購入＋適用対応済みだった）。
  2. **ガレージ入庫車両の検知範囲・対象把握の不足（副次原因）**: `PLAYER_HOME_METRICS.garageParkDetectBounds` のシャッター側境界（`maxZ = LOT_ORIGIN_Z + 4.4`）が開口部から `0.54m` しか余裕がなく、街から乗り入れて入口付近へ停めた車両を取りこぼす可能性があった。また徒歩時の検出ループが配列先頭一致だったため、複数車両が近傍にある際にベイ中心の入庫車以外を拾う可能性があった。
- **根本修正**:
  - **1. 全色常時選択＆リアルタイム試着プレビュー＋適用/購入バー（`HomeGarageModal.tsx` / `scene.ts` / `App.tsx` / `index.css`）**:
    - ペイント色チップの `disabled` ロックを完全撤廃し、未購入・残高不足時を含めて全 7 色をいつでもタップして選択＆3D 車体ボディへリアルタイム試着（`previewCustomPaint`：ガレージ入庫中の対象 1 台のみに反映、窓・タイヤ・ライト・クリアコートは既存 `BODY_PAINT_MATERIAL_PATTERN` で除外、車両ごとにマテリアル複製済みのため他車へ波及なし）できるように改善。
    - 選択中のカラー名・サブタイトル・現在所持金・価格を明示する適用アクションバーを新設し、状態に応じて `✓ 適用中` / `このカラーを適用` / `購入して適用（¥...）` / `残高不足（あと ¥... 必要）` を日本語で明確表示。
    - 試着のままモーダルを閉じた場合やスロット操作時は `onPreviewPaint(null)` および `applySelectedPaintToAllPersonalVehicles()` で確定済みカラーへ確実に復元。適用・購入時は `my3dgame.save.v1`（`progression.unlockedItemIds` / `progression.selectedPaintId`）へ即時保存され、ガレージ外での運転・リスポーン・再読み込み後も維持（既存セーブ後方互換 100%）。
  - **2. 街から乗ってきた車の入庫判定・ペイント対応判定の改善（`playerHomeBuilder.ts` / `homeGarageSystem.ts`）**:
    - `garageParkDetectBounds` をシャッター開口アプローチ側まで余裕を持たせて拡大（`minX: -51.75`, `maxX: -45.95`, `minZ: -25.9`, `maxZ: -15.2`）し、徒歩時探索もガレージベイ中心最寄り車両を優先選択するよう変更。
    - `HomeGarageStatusSnapshot.storableVehiclePaintable` と `HomeGarageSystem.getStorableVehicle()` を追加し、入庫車両名とペイント対応状況をガレージ画面へ明示。
- **ビルド表記・性能**: `BUILD: FIX-GARAGE-PAINT` / `my-3d-game (FIX-GARAGE-PAINT)` へ更新。新規モデル・テクスチャ・VRAM **0 MB**、新規ドローコール **0**、`castShadow` 追加 **0**、毎フレーム GC 確保 **0**。
- **検証ランク**: 状態B（コードレビューおよび差分確認完了／オフライン環境制約によりローカル `npm install`・`npm run build` は未実行、GitHub Actions にて型・ビルド検証予定／状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: PHASE 3-B1（NPC横断歩道団子スタック・足踏み解消＆ベンチ中腰歩き根治［完全非破壊］）
- **新規ファイル**: `src/pedestrians/pedestrianBehaviorUtils.ts`（Three.js / DOM 非依存の純粋・ゼロアロケーション行動制御モジュール）
- **変更ファイル**: `src/pedestrians/pedestrianAnimation.ts`、`src/pedestrians/pedestrianAgent.ts`、`src/pedestrians/index.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **原因特定**:
  1. **中腰歩きの残留（ベンチ着座姿勢の引きずり）**:
     - `RealPedestrianActor.unbind()` / `bindCitizen()` で `AnimationMixer` アクション停止とボーンリセットが行われておらず、ベンチ着座（`benchSitAction`, `weight = 1.0`）で使われていたプールスロットが別 NPC へ再利用された際、`activeClipKind = 'none'` により `prevAction` なしのまま `walkAction.reset(); walkAction.play();` が実行され（Three.js `reset()` は `fadeOut` 後の `weight` を 1.0 に戻さず旧 `benchSitAction` も停止されない）、中腰姿勢のまま歩き続ける状態が発生していた。
     - `stand_up` 補間移動が実移動速度を急上昇させて `bench_sit → idle → walk` へ 2 フレームで遷移した際や LOD フレーム間引き時に `crossFadeTo` の残余ウェイトが残留し、フォールバック手続きアニメでも `hips.position`（`-0.34m`）および脚曲げがリセットされていなかった。
  2. **横断歩道付近の団子スタック＆その場足踏み**:
     - 横断歩道を通る全 9 名の NPC の待機目標座標が 4 隅同一座標（`(±8.4, ±7.1)` / `(±7.1, ±8.4)`）に集中しており、`HUMAN_STOP_DIST (0.82m) > WAYPOINT_REACH_DIST (0.56m)` のため後続が先頭に塞がれて目標へ到達できなかった。
     - `CitizenSimAgent.update()` が `!blockedByDynamic` をスタック検知条件にしていたため NPC 同士の詰まりでは毎フレーム `stuckTimer = 0` にリセットされ永久に解消せず、前方停止コーン（`fwdDot > 0.18`）も広すぎてすれ違い時に停止しやすかった。
     - `updateActualSpeed()` が NPC 分離押し戻し後のスカラー距離 `Math.hypot(dx, dz) / dt` のみを計測していたため、団子状態での `±数mm〜1.5cm/frame` の押し戻し振動で `actualSpeed >= 0.15 m/s` となり、進んでいないのに `walk` クリップ（足踏み）が再生され続けていた。
- **根本修正**:
  - **1. 中腰歩き根治（`pedestrianAnimation.ts` / `pedestrianBehaviorUtils.ts` / `pedestrianAgent.ts`）**:
    - `resetHumanoidRigToRest(rig)` を新設し、`hipsRestLocalPos`・体幹/脚/腕/指の `restLocalQ`・`hadActiveOverlay` を即時クリーン復元。
    - `RealPedestrianActor` に `hardResetPoseAndMixer()`（`setRetargetedClips` / `bindCitizen` / `unbind` で全アクション停止・ウェイト 0・骨格レスト復元）と `stepDeterministicClipWeights()`（5 スロット決定論的正規化ウェイト管理、`benchSubPhase === 'none'` 時は `forceClearBench` でベンチウェイトを即時 0 化し骨格レスト復元）を導入。ベンチキャンセル・アボート・起立完了時（`stand_up` 完了フレームは静止 Idle スナップ用に `true` 返却）に `torsoPitchCur`/`torsoYawCur`/`speedTracker`/`stuckState` も確実リセット。
  - **2. 足踏み解消（`pedestrianBehaviorUtils.ts` / `pedestrianAgent.ts`）**:
    - `updateRealSpeedTracker()` で「速度ベクトル平滑＋最小スナップ＋減速優先平滑＋シュミットトリガ・ヒステリシス（`WALK_ENTER_SPEED_MS = 0.22` / `WALK_EXIT_SPEED_MS = 0.14`）＋信号/車両/前走者停止時の `suppressPassivePush`」を導入し、押し戻し振動を除去して実移動が止まれば即座に自然な `Idle` へ遷移。
  - **3. 横断歩道分散待機＆段階的スタック解消安全弁（`pedestrianBehaviorUtils.ts` / `pedestrianAgent.ts`）**:
    - `computeCrosswalkWaitSlotOffset()` で歩道幅 4 列（`±0.78 / ±0.26m`）× 後方 3 段（`0 / 0.52 / 1.04m`）の 12 スロットへ市民 ID ハッシュで分散配置（車道・信号柱・建物から安全距離確保、対岸出口も穏やかに平行オフセット）。赤信号待ち先行者が前にいる後続 NPC は `crosswalk_wait` で静かに待機。
    - 対人停止判定を真正面コリドー（`fwdDot > 0.45 && latDist < 0.60`）へ絞り、減速レートを `18.0` へ引き上げ。
    - `stepStuckSafetyValve()` により赤信号待ち・車両停止中は発火させず、移動意欲がある状態で `1.5s` 以上停滞すると横方向回避ステア（`lateralSteerSign`）、`3.0s` 以上解消しない場合のみ **2.0 秒間** NPC 同士の停止・押し出し衝突だけを緩和して確実にすり抜けさせる安全弁（車両・プレイヤー・静的障害物コリジョンは常時維持）を実装。
- **ビルド表記・性能**: `BUILD: PHASE 3-B1` / `my-3d-game (PHASE 3-B1)` へ更新。新規 3D モデル・テクスチャ・VRAM **0 MB**、新規ドローコール **0**、`castShadow` 追加 **0**、NavMesh 等の重い経路探索 **0**、毎フレーム GC 確保 **0**。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト全 4 群［横断歩道 9/9 一意スロット＆歩道内クリアランス、実測移動速度＆押し戻し足踏み 0、1.5s/3.0s→2.0s 安全弁＆赤信号不発、5 スロット決定論的クリップウェイト］パス／オフライン環境制約によりローカル `npm install`・`npm run build` は未実行、GitHub Actions CI ビルド検証予定／状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: FIX-LIGHTING-TONE（昼・晴れの画面暗転・曇天寄りトーン落ち根治［完全非破壊］）
- **変更ファイル**: `src/world/timeOfDay.ts`、`src/world/environment.ts`、`src/world/weather.ts`、`src/engine/renderer.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **原因特定**:
  1. **初期 `RoomEnvironment` PMREM と非同期 Poly Haven HDRI（`kloofendal_38d_partly_cloudy_puresky_1k.hdr`）の輝度・空背景切替段差**: 起動直後は高輝度白スタジオの `RoomEnvironment` PMREM ＋ 鮮やかな青空 `TimeOfDaySkyDome` で明るく描画されるが、数秒後に非同期で Poly Haven の曇り混じり屋外 HDRI が到着すると、低照度の屋外 PMREM へ補正なし（同一 `environmentIntensity: 0.88`）で差し替わり、さらに `scene.background` も曇り空 HDRI へ上書きされて `skyDome` が非表示化されるため、画面全体が一段暗く曇天寄りへ落ちていた。
  2. **昼・晴れ基準ライト／露出の初期値不整合と環境光不足**: `renderer.ts` 初期 `toneMappingExposure = 1.0` と `TimeOfDayController` の `1.16` が不整合であり、さらに `PRESETS.day.hemiIntensity = 0.62` が朝（`0.66`）・夕方（`0.68`）より低く、`ACESFilmicToneMapping`＋屋外 HDRI 下で日陰や街並みが暗く沈みやすかった。
  3. **画面遷移・新規開始・復帰時の同期漏れ**: `startNewGame()` で `timeOfDayController.setModeImmediate('day')` が `weatherController.setModeImmediate('sunny')` より前に天候モディファイアなしで呼ばれており、`syncBackgroundVisibility()` も IBL・露出の再適用を行っていなかった。
- **根本修正**:
  - **`src/world/environment.ts`**: `RoomEnvironment` を廃止し、起動直後から昼・晴天の屋外照度に校正した軽量プロシージャル青空＋太陽 PMREM（`createInitialDaySkyEnvTarget`、ベイク後に一時メッシュ即破棄・追加 VRAM 0）へ置換。Poly Haven HDRI は `scene.environment`（PBR IBL 反射）専用とし、`scene.background` への曇り空上書きを廃止。
  - **`src/world/timeOfDay.ts` / `src/world/weather.ts`**: 昼・晴れ基準定数（`DAY_DEFAULT_EXPOSURE = 1.20`、`DAY_DEFAULT_DIR_INTENSITY = 2.75`、`DAY_DEFAULT_HEMI_INTENSITY = 0.95`、`DAY_DEFAULT_ENV_INTENSITY = 1.0`、`DAY_DEFAULT_FOG_COLOR_HEX = 0xcce6fc`、`DAY_DEFAULT_FOG_DENSITY = 0.00145`）を単一ソースとしてエクスポート。全時間帯・全天候で統一シェーダ青空 `TimeOfDaySkyDome` を維持しつつ、Poly Haven HDRI 適用時は `HDRI_IBL_COMPENSATION_SCALE = 1.28` で IBL 輝度を均一化。朝・夕・夜および曇り/小雨/本降り/霧・屋内（自宅・コンビニ）のバランスを整合し、`forceSync()` を新設。
  - **`src/engine/renderer.ts` / `src/engine/scene.ts`**: 初期 `toneMappingExposure`・`hemiLight`・`dirLight` を単一ソース定数へ統一し、`rendererBundle.syncColorManagement()` と `syncLightingAndTone()` を経由して起動時・HDRI ロード完了時・`startNewGame`（天候→時間帯の正しい順序へ修正）・`startContinueGame`・`resumeFromPause`・`returnToTitle`・設定変更・リサイズ・`visibilitychange`（復帰）・`pageshow`・`webglcontextrestored` で一貫してライティング＆露出を同期（`dispose()` でリスナー完全解放）。
- **ビルド表記・性能**: `BUILD: FIX-LIGHTING-TONE` / `my-3d-game (FIX-LIGHTING-TONE)` へ更新。新規ポストプロセス **0**、`castShadow` 追加 **0**、追加ドローコール **0**、毎フレーム新規確保 **0**。
- **検証ランク**: 状態B（コードレビューおよび差分確認完了／オフライン環境制約によりローカル `npm install`・`npm run build` は未実行、GitHub Actions にて型・ビルド検証予定／状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: FIX-BENCH-HEAD（ベンチ着座時の首垂れ・360°回転バグ根治［完全非破壊］）
- **変更ファイル**: `src/player/playerController.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`
- **原因特定**:
  - `PlayerController.enterBenchSit()` は `Sitting` クリップ（長さ 4.433 秒）を `LoopOnce` + `clampWhenFinished = true`（`time = 1.65`, `timeScale = 1.65`）で再生する。約 1.69 秒後にクリップ終端へ到達して停止すると、`mixer.update(clampedDt)` が `Head` ボーンの `quaternion` を毎フレームリセットしなくなる。
  - その状態で `PlayerController.updateBenchSit()` が毎フレーム `this.escortHead.quaternion.multiply(this.escortDeltaQuat)` を実行し続けていたため、前フレームの回転結果へ見回し角が毎フレーム累積乗算（60fps で毎秒数回転）され、首が垂れて 360° グルグル回転し続ける不具合が発生していた（`5-FIX5a` で正規化ボーン検索により `escortHead` が正しく取得されるようになったことで顕在化）。
- **根本修正（`src/player/playerController.ts`）**:
  - コンストラクタで不変レストスナップショット（`player.restSnapshot.bones`）から `neck` / `head` の正面レスト回転（`benchNeckRestQuat` / `benchHeadRestQuat`）を凍結キャッシュ。
  - `updateBenchSit()` の累積乗算（`quaternion.multiply` 連打）を完全廃止し、不変の正面レスト回転を基準とした絶対角計算（`applyBenchHeadPose`）へ置換。
  - 角度を正面基準の安全な範囲（左右 `±45°`、上下 `±20°`、ロール `±10°` 以内）に明示的にクランプし、着座直後（0.35 秒）の滑らかなランプインと首 35% / 頭 65% 配分で自然な周囲見回しを実現。
  - 着座開始時（`enterBenchSit`）も即時 `applyBenchHeadPose(0)` で正面基準へ整え、起立・ワープ時（`standUpFromBench` → `teleportTo`）は `benchSitTimeSec = 0` および `resetBenchHeadPose()` ＋ `Idle` 即時反映により通常の徒歩・視点連動制御へ滑らかに復帰。
- **ビルド表記・性能**: `BUILD: FIX-BENCH-HEAD` / `my-3d-game (FIX-BENCH-HEAD)` へ更新。`castShadow` 追加 **0**、新規モデル/テクスチャ/ライト追加 **0**、毎フレーム新規オブジェクト確保 **0**。
- **検証ランク**: 状態B（コードレビューおよび差分確認完了／オフライン環境制約によりローカル `npm install`・`npm run build` は未実行、GitHub Actions にて型・ビルド検証予定／状態C・D・E［iPad Air 第5世代実機検証］は未実施）

### 作業ID: 5-KONBINI3b（コンビニレジ お金の計算練習モード＆将来の駅券売機向け共通モジュール［完全非破壊］）
- **新規ファイル（独立・再利用可能モジュール）**:
  - `src/ui/paymentPractice/paymentPracticeLogic.ts`（React/Three.js 非依存の純粋 TypeScript：合計・お釣りクイズ生成、4択誤答生成、硬貨/お札トレイ計算、優しいヒント生成、安全上限付きけいさんボーナス算出）
  - `src/ui/paymentPractice/PaymentPracticePanel.tsx`（コンビニレジ・将来の駅券売機共通 UI パネル：出題形式切替・4択/テンキー切替・7種硬貨/お札ボタン・1枚戻す/やり直し・お祝い＆会計確定・タッチ伝播完全遮断）
  - `src/ui/paymentPractice/index.ts`
- **変更ファイル**: `src/systems/settingsSystem.ts`、`src/systems/saveSystem.ts`、`src/gameplay/homeGarageSystem.ts`、`src/gameplay/konbiniShopSystem.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/SettingsModal.tsx`、`src/ui/KonbiniShopModal.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`README.md`
- **1. モード切替と後方互換保存（`settingsSystem.ts` / `saveSystem.ts` / `homeGarageSystem.ts` / `SettingsModal.tsx` / `KonbiniShopModal.tsx`）**:
  - コンビニレジ画面ヘッダーおよび設定画面（`SettingsModal`）の双方にワンタップの「🧮 けいさんモード（ON / OFF）」切替を実装。
  - 独立設定 `my3dgame.settings.v1`（`paymentPracticeMode`、既定 `false`）および統合セーブ `my3dgame.save.v1`（オプショナル `paymentPracticeEnabled`）の双方へ完全後方互換で保存・同期。OFF 時は従来の即時購入 UI・挙動を 100% そのまま維持。
- **2. 独立共通モジュールによる計算・支払い練習体験（`src/ui/paymentPractice/`）**:
  - 出題形式セレクタ（`🎲 おまかせ` / `➕ ごうけい` / `💰 おつり` / `🪙 おかねで払う`）を実装。
  - **① 合計・お釣りクイズ**：4択ボタン（重複なし・よくある計算ミス誤答含む）と大きなテンキー（0〜9・C・⌫）をワンタップ切替可能。合計クイズ出題中は上部サマリーのカゴ合計を `？？？円` へマスクしてネタバレを防止（残金不足警告は維持）。
  - **② お金（硬貨・お札）を選んで支払う体験**：1円・5円・10円・50円・100円・500円・1,000円札の7種ボタン（44px以上・色分け・枚数バッジ付き）と「↩ 1枚戻す」「🔄 やり直し」「💴 これで払う！」を搭載。
- **3. 報酬・フィードバック・二重付与防止・操作保護（`konbiniShopSystem.ts` / `soundManager.ts` / `scene.ts`）**:
  - 正解時は日本語お祝い演出＋単発和音 SE（`playKonbiniRegisterSe('correct')`）＋`checkoutBasket()` 同一トランザクション内（再入ロック＋280ms クールダウン＋カゴクリア同時）で1回限りの「🌟 けいさんボーナス（+¥20〜¥50 還元、合計の20%＆合計額上限で無限金策防止）」を付与。
  - 不正解時はペナルティなしで優しい促し SE（`hint`）＋ヒント表示（例：「一の位や十の位から…」「おつりは 払ったお金 − 合計 だよ」「あと ¥○○ たりないよ」）し、何度でも再挑戦可能。
  - ポインタ・タッチイベント伝播遮断（`onPointerDown` / `onTouchStart`）とモーダル開閉時の `inputManager.clearAllInputs()` により、徒歩・視点スワイプとのタッチ競合を完全防止。
- **ビルド表記・性能**: `BUILD: 5-KONBINI3b` / `Phase 5-KONBINI3b` 同期。新規 3D モデル **0**、`castShadow` 追加 **0**、新規ライト **0**、外部 API/ライブラリ追加 **0**、常設 Web Audio ノード追加 **0**。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト全8件パス／オフライン環境および `git push` HTTP 403 制約によりローカル `tsc`/`vite build` および GitHub Actions CI ビルドは未実行／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-KONBINI3a（北通りコンビニ 棚選択＆買い物カゴ・レジ精算＆未精算持ち出し通報連携［完全非破壊］）
- **変更ファイル**: `src/gameplay/konbiniShopData.ts`、`src/gameplay/konbiniShopSystem.ts`、`src/gameplay/index.ts`、`src/world/konbiniNorthConfig.ts`、`src/world/japaneseLandmarks.ts`、`src/police/policeTypes.ts`、`src/police/policeSystem.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/KonbiniShopModal.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`README.md`
- **1. 店内3陳列棚ゾーン＆買い物カゴ機能（`konbiniShopData.ts` / `konbiniNorthConfig.ts` / `KonbiniShopModal.tsx`）**:
  - 既存6品を北通りコンビニ実在什器対応の3棚ゾーンへ割り当て：① **冷蔵ケース**（`cooler`: `world (-21.87, 0.321, -55.25)` / 緑茶 500ml ¥150・エナジードリンク ¥300）、② **食品棚**（`food_shelf`: `world (-25.30, 0.321, -58.00)` / 鮭おにぎり ¥180・幕の内弁当 ¥580）、③ **ホット＆コーヒー**（`hot_coffee`: `world (-21.15, 0.321, -56.95)` / 淹れたてコーヒー ¥200・からあげ串 ¥250）。全ゾーンは通路側配置で ATM（2.2m）・レジ前（2.3m）・全 OBB と非干渉。
  - 各棚パネルで手持ち現金・カゴ合計・購入後残り予定残金（予算オーバー時は赤系で不足額明示）を確認しながら `＋カゴに入れる` / `−棚に戻す`（1品最大9個・カゴ合計最大20点）が可能。カゴに1点以上ある間だけ画面上部へコンパクトなミニHUDバッジ `🧺 カゴ: ○点（合計 ¥○○○）｜残金 ¥○○○` を表示。
- **2. レジ一括精算＆次フェーズ `5-KONBINI3b` 疎結合設計（`konbiniShopSystem.ts` / `KonbiniShopModal.tsx` / `TouchControls.tsx`）**:
  - レジ前近接ボタンを状況連動化（カゴあり: `💴 レジで会計する（○点・¥○○○）`、空: `🛒 もちもの／レジ`）。既存「もちもの・使う」タブ導線を完全保護。
  - 一括精算 `checkoutBasket()` に連打二重引き落とし防止（再入ロック＋280ms クールダウン）・残金不足時の購入ブロック＆その場棚戻し＆店内 ATM 案内を実装し、次フェーズ `5-KONBINI3b`（お金の計算練習モード）を後付けしやすい `KonbiniCheckoutOptions` / `validator` ＆ `renderCheckoutBody` 拡張スロットを整備。
- **3. 未精算持ち出し検知→店員引き止め→逃走で警察通報＆手配連携（`konbiniShopSystem.ts` / `japaneseLandmarks.ts` / `policeSystem.ts` / `soundManager.ts` / `scene.ts`）**:
  - 店内滞在（ATM 利用含む）では警告を発火せず、未精算カゴを持ったまま自動ドアを越えて店外へ出た瞬間に第1段階（6秒猶予バナー＋単発警告SE `playKonbiniAlertSe('clerk_stop')`＋店員の安全範囲内向き直り＆呼び止め反応）を発動。猶予時間内かつ 9m 以内に店内へ戻ればカゴを維持したまま警告解除。
  - 6秒超過または入口から 9m 以上離脱で逃走確定とし、単発通報SE `playKonbiniAlertSe('police_report')`＋通知バナー＋`PoliceSystem.reportOffense('konbini_shoplifting', ...)` で手配レベルを最低 ★1 以上（手配中なら上限 ★3 まで +1）へ上昇させてパトカー追跡・逮捕罰金ループへ自然接続。逃走確定時は不正増殖防止のためカゴを空に安全リセット。
  - タイトル復帰・NEW GAME・逮捕・車両乗車・自宅ワープ・タイムアタックリトライ・セーブ再読込で一時カゴと警告タイマーを確実にクリアし、旧 `my3dgame.save.v1` 後方互換＆南通りコンビニを完全保護。
- **ビルド表記・性能**: `BUILD: 5-KONBINI3a` / `Phase 5-KONBINI3a` 同期。`castShadow` 追加 **0**、新規リアルタイムライト追加 **0**、毎フレーム新規確保 **0**、常設 Web Audio ノード追加 **0**。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト＆静的監査全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-KONBINI2（北通りコンビニ什器リアル化・レジ店員・買い物＆所持品セーブ連携［完全非破壊］）
- **新規ファイル**:
  - 共通施設プロップ GLB 3種（`assets_staging/` よりコピー配置・原本無変更・全テクスチャ `1024px` 以下・`KHR_materials_transmission` なし）:
    - `public/assets/props/facilities/triple_door_commercial_refrigerator_lite.glb`（659,448 bytes / 9,999 tris / 1× `1024×1024` JPEG）
    - `public/assets/props/facilities/cash_register_lite.glb`（1,381,436 bytes / 5,256 tris / 5画像すべて `1024px` 以下）
    - `public/assets/props/facilities/3d_shopping_basket_lite.glb`（488,672 bytes / 8,000 tris / 0画像 PBR）
  - ソースモジュール: `src/gameplay/konbiniShopData.ts`、`src/gameplay/konbiniShopSystem.ts`、`src/ui/KonbiniShopModal.tsx`
- **変更ファイル**: `src/world/konbiniNorthConfig.ts`、`src/world/japaneseLandmarks.ts`、`src/pedestrians/pedestrianManager.ts`、`src/systems/saveSystem.ts`、`src/gameplay/homeGarageSystem.ts`、`src/gameplay/index.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`
- **1. 北通りコンビニ什器のリアル GLB 置換＆0mm 接地・28m 内装カリング（`konbiniNorthConfig.ts` / `japaneseLandmarks.ts`）**:
  - 対象は北通りコンビニ（`city2_konbini_north`）のみに厳密限定し、南通りコンビニ（`city2_konbini_south`）を 100% 保護。
  - 旧箱型飲料ケース（`_3DGeom231` / `_3DGeom232`）と旧簡易レジ（`_3DGeom235〜_3DGeom242`）を北通り店舗のみ非破壊除外し、業務用3ドア冷蔵ケース（床面 `world Y = 0.321m` へ 0mm 接地）・リアルレジ 2 台（カウンター天板 `world Y = 1.105m` へ 0mm 接地・共有ジオメトリ/マテリアル）・買い物カゴ 4 個（1 DC `InstancedMesh`・入口脇2個＋レジ奥1個は床面 `world Y = 0.321m` 0mm 接地・カウンター上1個は天板 `world Y = 1.105m` 0mm 接地）をロード時 1 回の全実頂点走査 `computePreciseVertexBounds()` で配置。
  - 全追加什器を `KonbiniNorthInterior` 配下へ格納し既存 28m/30m 内装距離カリングへ完全連動、OBB は `northRoot.updateMatrixWorld(true)`＋`localToWorld` 基準で更新（自動ドア・店内通路・ATM・レジ前立ち位置を一切塞がない）。
- **2. レジ店員 NPC の配置（`pedestrianManager.ts` / `japaneseLandmarks.ts`）**:
  - 既存共有 Mixamo NPC（`claire`・8,181 tris・512px テクスチャ・追加 VRAM 0）を `SkeletonUtils.clone` でレジカウンター内側（`norm (3.30, 0.196, 4.98)` / `world (-21.82, 0.321, -61.30)`）へ 0mm 接地配置し `KonbiniNorthInterior` 28m カリング配下へ組み込み。28m 表示中のみ `RelaxedIdle` 再生＆接近時プレイヤー方向へ滑らかに向き直る（`dispose` 時は共有保護のため `root` 破棄前に切り離し）。
- **3. 買い物・もちもの使用・単発 SE・セーブ後方互換（`konbiniShopData.ts` / `konbiniShopSystem.ts` / `KonbiniShopModal.tsx` / `saveSystem.ts` / `soundManager.ts`）**:
  - 商品 6 品（鮭おにぎり ¥180・緑茶 500ml ¥150・淹れたてコーヒー ¥200・からあげ串 ¥250・エナジードリンク ¥300［30秒間 +18% 移動速度UP・重複時リセット］・幕の内弁当 ¥580）をデータ分離定義。
  - 連打二重引き落とし防止（再入ロック＋280ms クールダウン）・残高不足時の店内 ATM 案内・購入＆もちもの使用タブ切替 UI（HUD 非圧迫）・単発 Web Audio SE（`playKonbiniRegisterSe` / `playKonbiniConsumeSe`・常設ノード追加 0）・`my3dgame.save.v1` 後方互換 `inventory` 保存/復元＆`NEW GAME` 完全初期化を実装。
- **ビルド表記・性能**: `BUILD: 5-KONBINI2` / `Phase 5-KONBINI2` 同期。`castShadow` 追加 **0**、新規リアルタイムライト追加 **0**、`KHR_materials_transmission` 0、毎フレーム新規確保 **0**。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト＆静的監査全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-HOME6-FIX1（2F ベッド空中浮遊の根本修正＆自宅全配置家具のワールド接地 0mm 一括監査［完全非破壊］）
- **変更ファイル**: `src/world/homeFixturesLibrary.ts`、`src/world/furnitureLibrary.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`
- **原因特定（Node 22 GLB バイナリ実測）**:
  - `player_home_luxury_v3.glb` の `Home_Interior_1F` / `Home_Interior_2F` はいずれも恒等変換、`Floor_2F_West` 上面は `local Y = 3.4200m`（ワールド `3.5400m`）。
  - `modern_bedroom_bed__3d_model_lite.glb` に床下ゴミメッシュはなく、フレーム底面（`Object_4`）の実頂点最下端は `Y = 1.6255`、掛け布団（`Object_8`）の実頂点最下端は `Y = 1.7085`。しかし `Object_8` の親ノード `Plane.012_2` が傾斜回転（`quaternion = [-0.1736, -0.9848, 0.0011, 0.0062]`）を持つため、`homeFixturesLibrary.ts` の `new THREE.Box3().setFromObject(sceneRoot)`（既定 `precise=false`）がローカル AABB の 8 頂点変換で `box.min.y = 1.1396`（実最下端より `-48.59cm` 下の架空角）を算出し、`scaleY = 1.08` 適用後にベッド全体が **`+52.48cm`** 空中浮遊していた。同様に `toilet__bathroom_3d_model_lite.glb`（`Object_4`）も `box.min.y = 1.5980` vs 実頂点 `1.6075` により **`+7.58mm`** 浮いていた。
- **根本修正**:
  - `src/world/homeFixturesLibrary.ts` および `src/world/furnitureLibrary.ts` にロード時 1 回の全実頂点走査 `computePreciseVertexBounds(sceneRoot)` を導入し、`new THREE.Box3().setFromObject(sceneRoot)` を完全置換。
  - `5-HOME4` / `5-HOME5` / `5-HOME6` 全床置き家具 13 箇所の最終ワールド `minY − 各部屋実床上面 Y` がすべて **`0.00mm`（許容 ±2mm 以内）** であることを Node 22 ユニットテストで検証。TV 放映・洗面/流し台水道・バスタブ水面・冷蔵庫開閉・トイレ洗浄・ベッド休憩・全ドア/OBB を完全非破壊維持。
- **ビルド表記・性能**: `BUILD: 5-HOME6-FIX1` / `Phase 5-HOME6-FIX1` 更新。`castShadow` 追加 **0**・毎フレーム新規確保 **0**・新規アセット/ライト/Web Audio 追加 **0**。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` 全床置き家具接地 `±2mm` ユニットテスト全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-HOME6（自宅 v3 ホテルライク化 第3弾：1F システムキッチン・シンク・冷蔵庫リアル化＆水道/開閉ギミック同期［完全非破壊］）
- **新規ファイル**:
  - 共通住宅設備・家電 GLB ライブラリ 3種追加（`public/assets/props/home_fixtures/` へ `assets_staging/` よりコピー配置・`assets_staging/` 原本および他 GLB は一切無変更・全テクスチャ `1024px` 以下）:
    - `public/assets/props/home_fixtures/small_kitchen_with_oven_lite.glb`（1,643.6 KB / 18,000 tris / max 1024px・ランタイム `KHR_materials_transmission` 無効化＆不透明化）
    - `public/assets/props/home_fixtures/kitchen_sink_lite.glb`（275.4 KB / 4,822 tris / max 1024px / `transmission` なし）
    - `public/assets/props/home_fixtures/refrigerator_3d_model_-_kitchen_appliance_lite.glb`（155.8 KB / 1,963 tris / max 512×256 / `transmission` なし）
- **変更ファイル**: `src/world/playerHomeFixturesConfig.ts`、`src/world/homeFixturesLibrary.ts`、`src/world/playerHomeBuilder.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`
- **1. 1F システムキッチン＆ダブルボウル流し台の横連結・天板統一・水道 0mm 同期**:
  - 原本 `player_home_luxury_v3.glb` を無変更のまま、旧アイランドキッチン（`Kitchen_BaseCab`, `Kitchen_DrawerLine_*`, `KTop_*`, `IH_*`, `Kitchen_Pan*`, `Kitchen_Pot*`, `Sink_*`, `Faucet_*` 計25ノード）と旧冷蔵庫外装・旧大型棚（9静的ノード＋動的 `Door_Fridge_Upper`）を結合除外・非表示化。壁装飾 `Kitchen_Backsplash`・換気フード `Kitchen_Hood_*`・北壁カップボード＆電子レンジ/ケトルは非干渉のため維持、まな板/洗剤/スポンジは東側石天板へ 0 DC 再整列。
  - `small_kitchen_with_oven_lite.glb` を 1F 床 `Y=0.32m` 接地・天板 `Y=1.220m`・オーブン/コンロ側を `Kitchen_Hood_Canopy` 直下へ配置。`kitchen_sink_lite.glb` を東隣（リム下面 `Y=1.220m` 厳密着座・等方スケール `1.06`）へ連結し、既存 `Mat_WalnutWood` / `Mat_StoneBlack` 再利用の 2 DC 一体キャビネット＆石天板でリビング側背面封鎖とシンク下ボウル非干渉収容を実現。
  - `KitchenSinkFaucet` を垂直軸周りに `+0.74 rad` 旋回して西ディープボウルへ注水させ、既存キッチン水流・波紋・水音・インタラクトを実測吐水先端 `[-1.1402, 1.4464, -3.9873]` → ボウル内底 `Y=0.9469m`（波紋 `0.951m`）へ 0mm 同期。
- **2. 1F 両開きステンレス冷蔵庫＆Union-Find ヒンジ開閉ギミック完全接続**:
  - `refrigerator_3d_model_-_kitchen_appliance_lite.glb` 全9メッシュ（`Object_4〜11`, `Object_13`）を Node 22 実測し、`Object_4` が外殻本体（44 tris・前面開口済み）・右扉（119 tris）・左扉（150 tris）の 3 独立連結島で構成されることを確認。ロード時 Union-Find 分離で `Home6_FridgeCabinetBody` / `Home6_FridgeDoorRightPivot`（`+1.65 rad`） / `Home6_FridgeDoorLeftPivot`（`-1.45 rad`）へ無歪み両開きヒンジ化（等方 XZ スケール `0.222` で扉回転シア 0・北側カップボードと 12.3cm 離隔）。
  - 既存 `Mat_FridgeInner` / `Mat_GlassClear` 再利用の 2 DC 庫内ライナー＆強化ガラス棚 4 段を追加し、既存庫内飲食物・LED（`Fridge_Bottle/Can/Fruit/Milk/LED_Strip`）を `deltaZ = -0.20m` で庫内へ 0 DC 再整列して開扉時に明るく見渡せる構成を確立。
- **性能・ビルド表記**: `BUILD: 5-HOME6` / `Phase 5-HOME6` 同期。全配置メッシュ `Home_Interior_1F` 配下で **28m 内装距離カリング** 自動連動、`HOME6_OBB_OVERRIDES` 更新、`castShadow` 追加 **0**、全テクスチャ `1024px` 以下、`KHR_materials_transmission` ランタイム完全無効化、毎フレーム新規確保・レイキャスト・Web Audio 常設ノード生成 **0**、既存全機能＆セーブ完全非破壊。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト［3種 GLB バイナリ/1024px/transmission 検証・旧35ノード全実在・接地高さ/天板 `Y=1.220m` 統一・蛇口旋回吐水 0mm 同期・冷蔵庫9メッシュ Union-Find 100%分離＆扉開閉非干渉・OBB整合・静的60FPS監査］全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-HOME5（自宅 v3 ホテルライク化 第2弾：寝室・トイレ・洗面・浴槽・洗濯機・エアコン一新［完全非破壊］）
- **新規ファイル**:
  - 共通住宅設備・家電 GLB ライブラリ 7種（`public/assets/props/home_fixtures/` へ `assets_staging/` よりコピー配置・他 staging GLB 無変更・全テクスチャ `1024px` 以下・`KHR_materials_transmission` なし）:
    - `public/assets/props/home_fixtures/modern_bedroom_bed__3d_model_lite.glb`（1,680.8 KB / 25,580 tris / max 1024px）
    - `public/assets/props/home_fixtures/toilet__bathroom_3d_model_lite.glb`（106.2 KB / 2,609 tris / 0px PBR）
    - `public/assets/props/home_fixtures/toilet_paper_holder_-_12mb_lite.glb`（695.7 KB / 2,899 tris / max 1024px）
    - `public/assets/props/home_fixtures/modern_basin_with_cabinet_lite.glb`（2,399.6 KB / 7,336 tris / max 1024px）
    - `public/assets/props/home_fixtures/freestanding_bathtub_in_white_acrylic_finish_lite.glb`（663.7 KB / 28,324 tris / 0px PBR）
    - `public/assets/props/home_fixtures/washing_machine_lite.glb`（3,508.6 KB / 10,478 tris［余剰20m地面板 `Object_5`/`ground` 除外後］ / max 1024px）
    - `public/assets/props/home_fixtures/air_conditioner_lite.glb`（163.0 KB / 2,779 tris / 0px PBR・1F/2F共有クローン）
  - ソースモジュール: `src/world/playerHomeFixturesConfig.ts`、`src/world/homeFixturesLibrary.ts`
- **変更ファイル**: `src/world/playerHomeBuilder.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`
- **1. 共通住宅設備ライブラリ＆共有キャッシュ基盤（`homeFixturesLibrary.ts` / `playerHomeFixturesConfig.ts`）**:
  - 自宅・将来のホテル/住宅施設間で再利用可能な `loadHomeFixtureTemplate` / `instantiateSharedHomeFixture` を実装。`air_conditioner_lite.glb` は 1 モデル読込から 1F/2F へジオメトリ・マテリアル 100% 共有クローン。
  - 原点がオフセットされた GLB（ベッド `center=(15.81,2.18,4.88)`、トイレ `center=(10.87,2.21,-3.11)`、エアコン `center=(0.33,5.09,0)`、ペーパーホルダー mm 単位）を実測 AABB 基準で床接地・壁付けへ 0mm 自動整列し、`washing_machine_lite.glb` 内蔵の 20.4m 余剰地面板（`Object_5` / `ground`）をロード時除外。ホテル調白陶器・アクリル・ファブリック・ダーク金属の PBR 質感を自然範囲で微調整（`castShadow = false`・`transmission = 0` 強制）。
- **2. 自宅 v3 完全非破壊ノード置換＆生活ギミック精密同期（`playerHomeBuilder.ts`）**:
  - 原本 `player_home_luxury_v3.glb` を一切変更せず、旧図形ノード 45 件（`5-HOME4` の `Bed_Nightstand_*` 2件と合わせて `Bed_*` 全18件・`Toilet_*` 全11件・`Vanity_*` 全7件・`Bathtub_*` 全6件・`Washer_*` 全3件・`AC_Unit_1F/2F` 2件）を `BATCH_EXCLUDE_NAMES` へ追加して静的結合除外＆非表示化。全 8 箇所を `Home_Interior_1F` / `Home_Interior_2F` 配下へ格納し **28m 内装距離カリング** に自動連動。
  - **2F 主寝室ベッド**: `modern_bedroom_bed__3d_model_lite.glb` を床 `Y=3.42m` 接地・ヘッドボード北側（`-Z`）向きで配置し、`5-HOME4` 左右ナイトテーブルと両側 `21.5cm` クリアランス・既存 `homeBedInteractPos` 届きやすさを維持。
  - **1F 独立トイレ＆ペーパーホルダー**: `toilet__bathroom_3d_model_lite.glb` を床 `Y=0.332m` 接地・背面北壁・正面室内側へ配置、`toilet_paper_holder_-_12mb_lite.glb` を西壁 `X=1.95m`・床から `0.72m`（`Y=1.052m`）へ壁付け配置。`Door_Toilet_1F` 開扉時 `>=28cm` クリアランス＆既存洗浄インタラクト＆洗浄音を 100% 維持。
  - **2F ダブルボウル洗面化粧台＆水栓同期**: `modern_basin_with_cabinet_lite.glb` を床 `Y=3.432m` 接地・北壁付けで配置し、左右ボウル後部へ統合 1 DC クロームグースネック水栓（`Home5_VanityChromeFaucets`）を追加、既存水流・波紋・水音・インタラクトを右ボウル（`X=4.788, Z=-5.921`, 吐水 `Y=4.445 -> 4.248`）へ 0mm 同期して空中吐水を根絶。既存 `Wash_Towel1/2` も中央フラット天板へ 0 DC 再整列。
  - **2F 独立型オーバルバスタブ＆水面楕円同期**: `freestanding_bathtub_in_white_acrylic_finish_lite.glb` を床 `Y=3.432m` 接地配置（`Shower_*` / `Bath_Stool` / `Door_Bath_2F` と完全非干渉）。`Bath_Water_Surface` を実測楕円内寸（半径 `0.704m × 0.374m`・満水 `Y=3.872m` / 空水 `Y=3.592m`・水位連動ラジアル縮小 `0.88→1.00`）へ 0 DC 置換し、角はみ出しゼロで湯張り・湯気・シャワー演出を完全維持。
  - **2F 洗濯機＆1F/2F エアコン**: `washing_machine_lite.glb` を西壁寄せ・操作部/ドラム扉 `+X` 通路向きで床 `Y=3.432m` 接地配置（`Door_Washroom_2F` 非干渉）。`air_conditioner_lite.glb` を 1F 北壁 `Z=-6.24m`・2F 西壁 `X=-4.04m` 高所へ壁付け共有配置。
- **性能・ビルド表記**: `BUILD: 5-HOME5` / `Phase 5-HOME5` 同期。`castShadow` 追加 **0**、全テクスチャ `1024px` 以下、`KHR_materials_transmission` 0、毎フレーム新規確保・レイキャスト・Web Audio 常設ノード生成 **0**、既存全機能＆セーブデータ完全非破壊。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト［7種 GLB バイナリ/1024px/transmission 検証・旧47ノード全実在・接地高さ・壁付け・ナイトテーブル/ドア非干渉・`Bath_Water_Surface` 全周360°内寸収まり・洗面吐水/ベッド/トイレ座標整合・静的60FPS監査］全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-ATM1（北通りコンビニ店内リアル ATM 設置＋銀行口座［預入・引出・履歴・セーブ連携］［完全非破壊］）
- **新規ファイル**:
  - 共通施設プロップ GLB: `public/assets/props/facilities/atm_6_mb_lite.glb`（541,888 bytes / 9,999 tris / 4× `1024×1024` JPEG / `KHR_materials_transmission` なし）
  - ソースモジュール: `src/gameplay/bankSystem.ts`、`src/ui/AtmModal.tsx`
- **変更ファイル**: `src/world/konbiniNorthConfig.ts`、`src/world/japaneseLandmarks.ts`、`src/systems/saveSystem.ts`、`src/gameplay/index.ts`、`src/gameplay/homeGarageSystem.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`
- **1. 共通 ATM アセット配置＆北通りコンビニ店内設置（`konbiniNorthConfig.ts` / `japaneseLandmarks.ts`）**:
  - `assets_staging/atm_6_mb_lite.glb` を共通パス `public/assets/props/facilities/atm_6_mb_lite.glb` へコピー配置（他の staging GLB は無変更）。
  - 北通りコンビニ（`city2_konbini_north`）の `KonbiniNorthInterior` 配下へ、実寸高さ `1.70m`（幅 `0.675m` × 奥行 `0.872m`）に正規化して北壁際（`norm (3.28, 0.196, 2.20)` / `world (-24.60, 0.321, -61.28)` / `localYaw = -π/2`）へ床面厳密接地・店内通路側（通路幅 `1.90m` 確保）向きで配置。
  - **28m 内装距離カリング**に自動連動、`castShadow = false` 強制、`matrixWorld` 基準の最小 OBB 1基（`city2_konbini_north__atm_unit`）を追加登録。
- **2. 銀行口座システム＆セーブ完全後方互換（`bankSystem.ts` / `saveSystem.ts` / `homeGarageSystem.ts`）**:
  - 既存 `wallet.ts`（手持ち現金 `my3dgame.wallet.balance`）を無変更で維持し、預入（現金→口座）・引出（口座→現金）のアトミック精算、負数・0・小数・NaN・残高不足ガード、直近 15 件上限の入出金履歴を実装。
  - `GameSaveDataV1` に任意フィールド `bank?: { balance, history }` を追加し、旧セーブ欠損・破損時でも無例外で `{ balance: 0, history: [] }` へ正規化。`NEW GAME`（`startNewGame` / `resetHomeSaveData`）時に `my3dgame.save.v1` と独立キー `my3dgame.bank.v1` の双方を確実に初期化。
- **3. iPad 優先・日本語 ATM モーダル＆軽量電子音 SE（`AtmModal.tsx` / `TouchControls.tsx` / `soundManager.ts`）**:
  - 徒歩で店内 ATM 正面から `2.2m` 以内に接近時のみ「🏧 ATMを使う」ボタンを表示（乗車中・会話中・ポーズ中・タイトル中・屋外壁裏では完全非表示）。
  - 手持ち現金・銀行口座残高の大型表示、預け入れ／引き出しタブ切替、ワンタップ金額ボタン（`¥1,000` / `¥5,000` / `¥10,000` / `全額`）、直近 8 件の取引履歴、閉じるボタン（`Esc` キー対応）を実装し、表示中は徒歩スティック・視点スワイプ・他操作を完全ブロック。
  - 操作・取引確定時のみ Web Audio 単発電子音（`SoundManager.playAtmBeep`、常設ノード追加 0）を再生。
- **性能・ビルド表記**: `BUILD: 5-ATM1` / `Phase 5-ATM1` 同期。`castShadow` 追加 **0**、全テクスチャ `1024px` 以下、毎フレーム新規確保・レイキャスト・Web Audio 常設ノード生成 **0**、自宅 v3・コンビニ入店・既存セーブ完全非破壊。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト［ATM GLB 実測/1024px/配置・OBB整合・銀行預入/引出/ガード/15件上限/旧セーブ後方互換/NEW GAME初期化・静的60FPS監査］全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-HOME4（自宅 v3 家具リアル化 第1弾：Poly Haven CC0 5種導入・共通家具ライブラリ化［完全非破壊］）
- **新規ファイル**:
  - 共通家具 GLB ライブラリ 5種（Poly Haven CC0 1.0・全テクスチャ `1024px` 以下・`KHR_materials_transmission` なし）:
    - `public/assets/props/furniture/modern_wooden_cabinet_1k.glb`（2,784.0 KB / 24,976 tris）
    - `public/assets/props/furniture/modern_ceiling_lamp_01_1k.glb`（423.5 KB / 5,602 tris）
    - `public/assets/props/furniture/side_table_01_1k.glb`（492.5 KB / 2,756 tris）
    - `public/assets/props/furniture/wooden_display_shelves_01_1k.glb`（457.4 KB / 3,174 tris）
    - `public/assets/props/furniture/steel_frame_shelves_02_1k.glb`（526.6 KB / 4,348 tris）
  - ソースモジュール: `src/world/playerHomeFurnitureConfig.ts`、`src/world/furnitureLibrary.ts`
- **変更ファイル**: `src/world/playerHomeBuilder.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`
- **1. 共通家具ライブラリ化＆共有キャッシュ基盤（`furnitureLibrary.ts` / `playerHomeFurnitureConfig.ts`）**:
  - 将来の店舗・施設でも再利用可能な `loadFurnitureTemplate` / `instantiateSharedFurniture` を実装。同一アセットの複数箇所配置（照明2基・サイドテーブル3基）で `BufferGeometry`・`Material`・`Texture` を 100% 共有し、`castShadow = false` 強制・`KHR_materials_transmission` 無効化・床/天井 0mm 自動整列を統一。
- **2. 自宅 v3 非破壊ノード除外＆CC0 8箇所配置（`playerHomeBuilder.ts`）**:
  - 原本 `player_home_luxury_v3.glb` を一切改変せず、`TV_Board`/`TV_Board_LED`・1F/2F簡易ダウンライト6基・2F旧ナイトテーブル2基（計10ノード）を `BATCH_EXCLUDE_NAMES` で静的結合除外＆非表示化。
  - **1F TVボード刷新**: `modern_wooden_cabinet_1k.glb` を床 `Y=0.32m` へ接地配置（天板 `Y=0.898m`）、`TV_Frame`・`TV_Screen_Dynamic` を `-0.12m` 再整列して既存テレビ ON/OFF・ライブ3ch映像を 100% 維持。
  - **1F/2F 天井照明**: `modern_ceiling_lamp_01_1k.glb` を 1F リビング（頭上クリアランス `2.25m`）・2F 主寝室（`2.225m`）へ吊り下げ配置し、電球グローブ発光を `setNightFactor` へ連動。
  - **2F ナイトテーブル×2＆1F サイドテーブル**: `side_table_01_1k.glb` を 2F ベッド両脇（天板 `Y=3.900m` で既存ベッドランプ台座と 0mm 一致）と 1F ソファ西側へ共有配置。
  - **1F 飾り棚＆2F 書斎スチール収納棚**: `wooden_display_shelves_01_1k.glb` を 1F 西壁空きスペース、`steel_frame_shelves_02_1k.glb` を 2F 書斎の洗面所仕切り西壁沿い（窓・机・椅子・扉・ガレージ完全非干渉）へ接地配置し、最小限の新規 OBB 3基のみ登録。
  - 全8箇所を `Home_Interior_1F` / `Home_Interior_2F` 配下へ格納し、**28m 内装距離カリング**へ自動追従。
- **性能・ビルド表記**: `BUILD: 5-HOME4` / `Phase 5-HOME4` 同期。`castShadow` 追加 **0**、全テクスチャ `1024px` 以下、毎フレーム新規確保・レイキャスト・Web Audio ノード生成 **0**、既存セーブ（`my3dgame.save.v1` / `my3dgame.settings.v1`）無変更。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト［5種 GLB バイナリ/1024px/transmission 検証・置換10ノード実在・TV再整列整合・床接地/天井クリアランス `>=2.2m`・動線非干渉・静的60FPS監査］全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-KONBINI1（北通りコンビニ［旗艦店］入店可能化・自動ドア・店内歩行・28m内装カリング［完全非破壊］）
- **新規ファイル**: `src/world/konbiniNorthConfig.ts`
- **変更ファイル**: `src/world/japaneseLandmarks.ts`、`src/world/rainShelter.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`（新規GLB・高解像度テクスチャ・外部CDN・箱型仮家具追加 0）
- **1. GLB 実測・自動ドア分離・透過ガラス化（`konbiniNorthConfig.ts` / `japaneseLandmarks.ts`）**:
  - `public/assets/buildings/convenience_store.glb` の全348インスタンスを Node 22 で厳密実測し、正面アルミ枠 `_3DGeom317`／窓面 `_3DGeom318` が元々 `raw X[-1.95..+0.05]` に開口を持つこと、および `_3DGeom309`（ハンドル）・`_3DGeom311`（ドアガラス）・`_3DGeom312`（アルミ枠）が内側へ90°開いた左右各1.00mドア葉であることを特定。
  - 北通りコンビニ（`city2_konbini_north`）のみ `scaleXZ = 0.78 / scaleY = 0.98` を適用して入口開口実寸 **`1.56m × 2.01m`**・天井高 `2.99m` を確保（南通りコンビニ `city2_konbini_south` は従来どおり `scale = 0.78`・外観専用・1枚OBBで完全保護）。
  - GLTFLoader の重複ノード連番サフィックス（`_1`, `_2`, ...）を正規化しつつ左右ドア葉を蝶番基準で `∓π/2` 回転して内側トラック（`raw Z = -8.125`、Zファイティング0）へ配置、徒歩 `3.4m` 接近時に左右 `±0.764m` 滑らかスライド開閉を実装。正面窓 `_3DGeom318` とドアガラス `_3DGeom311` は `transmission = 0` の軽量透過ガラスへ差し替え。
- **2. 外壁分割＆店内什器 OBB・歩行サーフェス（実 `Object3D.matrixWorld` / `localToWorld` 統一）**:
  - 従来の1枚OBB `city2_konbini_north__body` を置換し、外壁＆軒先柱7基（正面左右壁で `1.60m` 開口確保）・車両専用ガード2基（`vehicleOnly = true`：四輪/二輪の店内進入を遮断しつつ徒歩・カメラは素通り）・店内什器7基（冷蔵ケース・窓際什器・4列ゴンドラ棚・レジカウンター）の計16 OBBを登録（全通路幅 `1.14m〜2.71m` 確保・閉じ込めゼロ）。
  - 駐車エプロン進入スロープ（`0.120m→0.272m`, `allowVehicle = true`）・エプロン平坦面（`0.272m`, `allowVehicle = true`）・軒先〜店内売場床（`0.321m`, `allowVehicle = false`）の3歩行サーフェスを登録。
- **3. 60FPS 死守の 28m/30m 内装距離カリング＆静的結合**:
  - 外観（109メッシュ→11 DC）・左右自動ドア（各4メッシュ→2 DC×2＝4 DC）を常時表示（遠方計 15 DC）、売場什器＆店内照明（164メッシュ→15 DC）＋非影 `PointLight`（`castShadow = false`・遠方 `intensity = 0`）を 28m 表示／30m 非表示ヒステリシスでカリング、閉鎖バックヤードの非視認67メッシュを描画除外。
- **4. 入店チャイム・屋内ハードフロア足音・雨音こもり・雨宿り乾燥＆確実復帰**:
  - 屋外→店内立ち上がりエッジで日本のコンビニ風2音電子チャイム（`SoundManager.playKonbiniChime`：A5→F#5・単発SE・3.5秒クールダウン）を再生。
  - 店内滞在中は屋内ハードフロア足音・既存常設雨音ローパスこもりフィルタ・`rainShelter.ts` 屋根下乾燥・屋内カメラ天井制限（`indoorCeilingY = 3.03m`）を連動し、退店・ポーズ・タイトル復帰・ニューゲーム・車両乗車時に店内状態＆雨音こもりを100%確実に解除。
- **性能・ビルド表記**: `BUILD: 5-KONBINI1` / `Phase 5-KONBINI1` 同期。`castShadow` 追加 **0**、新規外部アセット／追加テクスチャ・VRAM **0 MB**、毎フレーム新規確保・レイキャスト・Web Audio 常設ノード生成 **0**、既存セーブ（`my3dgame.save.v1` / `my3dgame.settings.v1`）無変更。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト［GLB全348インスタンス分類＆GLTFLoader連番正規化・開口通過/全外壁遮断/全通路回遊/車両ガード/歩行床高さ/雨宿り・28m/30mヒステリシス・自動ドア・3.5sチャイムクールダウン＆リセット・静的60FPS監査］全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-NPC4（NPC増員・服装＆髪型バリエーション拡充・距離別アニメ最適化＋スケール実測監査［完全非破壊］）
- **新規ファイル**: `src/pedestrians/pedestrianLod.ts`
- **変更ファイル**: `src/pedestrians/pedestrianCatalog.ts`、`src/pedestrians/pedestrianAccessories.ts`、`src/pedestrians/pedestrianRoutes.ts`、`src/pedestrians/pedestrianAgent.ts`、`src/pedestrians/pedestrianManager.ts`、`src/pedestrians/index.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`（新規GLB・高解像度テクスチャ・外部CDN追加 0）
- **1. 市民NPCの増員＆配置エリア拡充（`pedestrianManager.ts` / `pedestrianRoutes.ts`）**:
  - 同時3D市民プール上限 `MAX_ACTIVE_CITIZEN_POOL` を **12 → 20体** へ増員（既存6素体の共有キャッシュ再利用・余剰2スロットへ軽量 `claire` / `talking_phone` 優先割当・重要NPC田中/佐藤2名と警察SWATは別枠保護）。
  - シミュレーション市民を **28 → 36名** へ拡充し、新規8ルートを「自宅周辺・西住宅街歩道（2名）」「北/南コンビニ周辺歩道（2名）」「東側日本寺院＆鳥居参道（2名）」「さくら中央公園南西プロムナード（1名）」「東側大通り歩道（1名）」へ建物・車道・自宅玄関動線・田中/佐藤と完全非干渉に分散配置。全増員市民が既存 `5-NPC3a` 近接会話に自動対応。
- **2. 服装・髪型・小物の多様化＆共有マテリアルパレット（`pedestrianCatalog.ts` / `pedestrianAccessories.ts` / `pedestrianAgent.ts`）**:
  - 街着パレットを **18種**（`burgundy_coat_denim` / `white_shirt_charcoal` 追加）× 髪色 **8種**・全 **36決定レシピ** へ拡充し、身長倍率を `0.94〜1.05` 倍（`1.53m〜1.84m`・厳密接地 `Y=0` 維持）へ統一。
  - `PedestrianAccessoryRig` のアクター別マテリアル複製（旧9個×22体）を廃止し、カテゴリ×カラー単位の **共有アクセサリーマテリアルパレット** へ統合。さらに共有低ポリゴンの斜め掛け **`shoulder_bag`**（`Spine2`装着）と **`bob_volume`** 髪シルエット（`Head`装着）を追加し、`face_fixed` マテリアルも共有テンプレート再利用化（正規化ボーン検索・`castShadow = false` 厳守）。
- **3. 60FPS死守のための4段階距離LOD（`src/pedestrians/pedestrianLod.ts` / `pedestrianAgent.ts` / `pedestrianManager.ts`）**:
  - ゼロアロケーション再利用バッファ（`_lodStepOut`）で、近距離 `<=28m` または会話中＝毎フレーム、中距離 `28〜55m`＝2フレームに1回、遠距離 `55〜85m`＝4フレームに1回（スロット位相ずらし＆累積 `dt` 保存）、超遠距離 `>85m`＝`visible = false` 完全スキップを実装。
- **4. ワールドスケール比率の自動実測監査（調査のみ・コード無変更）**:
  - プレイヤー `1.70m`・市民 `1.53〜1.84m`・重要NPC `1.74/1.76m`・自宅v3（全高 `6.64m`・1F内法 `2.95m`・2F内法 `2.72m`・玄関戸 `2.23m`）・コンビニ `3.43m`・日本寺院 `12.80m`・鳥居 `5.40m`（柱間 `2.53m`）・主要車両・歩道 `3.5〜4.0m`・車線 `3.0/4.0m`・信号 `5.60m`・郵便ポスト `1.36m` を GLB 実測＋コード定数で一覧計測し、全体整合を確認。
- **性能・ビルド表記**: `BUILD: 5-NPC4` / `Phase 5-NPC4` 同期。`castShadow` 追加 **0**、新規外部アセット／追加 VRAM **0 MB**、毎フレーム新規確保・レイキャスト・Web Audio ノード生成 **0**、既存セーブ（`my3dgame.save.v1` / `my3dgame.settings.v1`）無変更。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト［36外見プリセット・18街着×8髪色・身長 `0.94..1.05`・ボーン名正規化・新規8ルート非干渉・4段階LOD累積 `dt`＆会話強制フルレート］＆静的監査［`castShadow` 追加 0・毎フレーム `new THREE.` 確保 0］＆GLBスケール実測監査全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-NPC3b（重要NPC 田中・佐藤・段階ストーリー会話・信頼度セーブ連動［2分割の後半・完全非破壊］）
- **変更ファイル**: `src/systems/saveSystem.ts`、`src/data/npcDialogues.ts`、`src/pedestrians/pedestrianRoutes.ts`、`src/pedestrians/pedestrianAgent.ts`、`src/pedestrians/pedestrianManager.ts`、`src/gameplay/homeGarageSystem.ts`、`src/engine/scene.ts`、`src/ui/DialogueModal.tsx`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`（新規GLB・高解像度テクスチャ・外部CDN追加 0）
- **1. 重要NPC 2名の常駐配置＆頭上マーカー＆近接優先（`pedestrianManager.ts` / `pedestrianAgent.ts` / `pedestrianRoutes.ts`）**:
  - 既存市民共有モデル（`ch09` / `ch01`）を `SkeletonUtils.clone` 再利用して常駐配置：
    - `npc_tanaka`「田中（街の案内人・商店連絡役）」：`(-33.2, 0.12, -9.4)`、`homeYaw = 0.25 rad`（西大通り北側歩道・自宅 `lot_nw_milestone` 玄関＆ガレージ動線・自販機・標識と完全非干渉）。
    - `npc_sato`「佐藤（ベテランドライバー・交通通）」：`(-9.2, 0.12, -56.5)`、`homeYaw = 1.571 rad`（北大通り西側歩道・北通りコンビニ＆バス停前・郵便ポスト/車道と完全非干渉）。
  - 既存 `PedestrianSpatialGrid` 自動安全スナップ、64m 距離/フラスタムカリング、25m+ 2フレーム間引き更新、既存1 DC足元AO・雨具InstancedMesh共有、42m距離カリング頭上ダイヤマーカー（共有1 DC・テクスチャ 0・`castShadow = false`・会話中は自動非表示）を実装。
  - `findNearestTalkableCitizen` で `2.8m` 以内に重要NPCがいる場合は一般市民より最優先し、会話開始時はプレイヤー方向へ滑らかに旋回して Idle 待機、終了時は元の向き＆Idle待機へ100%復帰。
- **2. 段階ストーリー会話＆選択肢分岐（`src/data/npcDialogues.ts`）**:
  - 田中・佐藤それぞれに Stage 0（初回自己紹介＆街/運転案内 → 完了で `storyStage: 1`）、Stage 1（時間帯/天候連動挨拶＋3択分岐）、Stage 2（配達・バス・タイムアタッククリア数やシティランク連動の特別台詞＆3択分岐）を実装。既存の自由探索・自由運転・ミッション導線は完全非破壊。
- **3. 信頼度＆会話記憶の後方互換セーブ連動（`saveSystem.ts` / `homeGarageSystem.ts` / `DialogueModal.tsx`）**:
  - `my3dgame.save.v1` に任意フィールド `npcRelations?: Record<string, NpcRelationRecord>` を追加（旧セーブ欠損時も例外ゼロで初期値補完、NEW GAME / `clearGameSave()` で確実初期化、`my3dgame.settings.v1` は維持）。
  - `NpcRelationStore` で初回会話・一意フラグ（`seenFlags`）・60秒クールダウンによる重複加算防止（連打無限加算ブロック）を実装。
  - `DialogueModal.tsx` は重要NPC会話時のみ役割バッジと控えめな信頼度ランク（はじめまして／顔見知り／顔なじみ／頼れるご近所／信頼できる仲間）を表示（一般市民会話の見た目は完全維持）。
- **性能・ビルド表記**: `BUILD: 5-NPC3b` / `Phase 5-NPC3b` 同期。`castShadow` 追加 **0**、新規外部アセット／追加 VRAM **0 MB**、毎フレーム新規確保・レイキャスト・Web Audio ノード生成 **0**。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト［田中・佐藤 Stage 0→1→2 遷移・選択肢分岐・信頼度一意加算＆連打防止・旧セーブ後方互換補完＆初期化リセット］＆静的監査［`castShadow` 追加 0・毎フレーム `new THREE.` 確保 0］全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-NPC3a（NPC会話基盤UI・近接会話・一般市民の状況連動会話［2分割の前半・完全非破壊］）
- **新規ファイル**: `src/data/npcDialogues.ts`、`src/ui/DialogueModal.tsx`
- **変更ファイル**: `src/pedestrians/pedestrianAgent.ts`、`src/pedestrians/pedestrianManager.ts`、`src/pedestrians/index.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`（新規GLB・テクスチャ・外部CDN追加 0、セーブキー無変更）
- **1. 一般市民NPC会話データ＆重複回避選択ロジック（`src/data/npcDialogues.ts`）**:
  - 次フェーズ `5-NPC3b`（重要NPC・信頼度連動）をそのまま追記できる拡張型設計で、時間帯（朝/昼/夕方/夜）・天候（晴れ系/小雨/大雨）・座標ベース軽量エリア判定（自宅周辺・公園・コンビニ前・東側寺院＆鳥居・駅前広場・東商店街・西新都心・中央大通り）・プレイヤー進行度（シティランク・累計クリア数）連動＋日常雑談の **計23パターン**（2〜3ページ、17パターンに2択分岐＋返答分岐を実装）を構築。
  - グローバル直近6件＋NPC個別直近4件の履歴リングバッファで重複回避ローテーションを実装。
- **2. ゼロアロケーション近接検知＆会話中NPC挙動（`pedestrianManager.ts` / `pedestrianAgent.ts` / `scene.ts`）**:
  - 徒歩プレイ中（運転・タイトル・ポーズ・他モーダル・ベンチ・遊具・連行中を除く）に可視3D市民プール（最大12体）のみを走査して約 `2.8m` 以内の最寄り市民を毎フレーム新規確保ゼロで検知し、`💬 話しかける` タッチボタンおよびキーボード `E`/`F` を表示・統合。
  - 会話開始時は対象市民の `actualSpeed = 0` で歩行を即時停止して既存 `Idle` モーションへ滑らか遷移（足踏み残りゼロ）・プレイヤー方向へ滑らかに旋回させ、プレイヤー操作・カメラ・乗降入力を安全ロック。終了／`Esc`／ポーズ／タイトル復帰／ワープ／逮捕時は歩行AI・操作・HUDを100%正常復帰。
- **3. iPad横画面最適化ダークグラス会話UI＆控えめUI単発SE（`DialogueModal.tsx` / `soundManager.ts`）**:
  - 画面下部にコンパクトなダークグラス調会話ウィンドウを配置し、街並みとNPCの顔が見える視界を確保。話者名・エリア表示・タップ／Enter送り・2択ボタン（タッチ＆↑↓/WS＋Enter）・常設「会話を終える」ボタンを実装。
  - 既存常設 `masterGain` のみを使ったイベント時ワンショット UI SE（`playDialogueUiSe`：開始・送り・選択・終了）を追加（新規常設ノード生成 0）。
- **性能・ビルド表記**: `BUILD: 5-NPC3a` / `Phase 5-NPC3a` 同期。`castShadow` 追加 **0**、新規外部アセット／追加 VRAM **0 MB**、毎フレーム新規確保・レイキャスト・Web Audio ノード生成 **0**。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト［状況別選択・重複回避・2択分岐・セッション遷移］＆静的監査［`castShadow` 追加 0・毎フレーム `new THREE.` 確保 0］全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態E iPad Air 第5世代実機未検証）

### 作業ID: 5-UI1（タイトル画面・メニュー・設定・ポーズ導線の実装［完全非破壊］）
- **新規ファイル**: `src/systems/settingsSystem.ts`、`src/systems/titleState.ts`、`src/ui/TitleScreen.tsx`、`src/ui/PauseMenuModal.tsx`、`src/ui/SettingsModal.tsx`、`src/ui/HowToPlayModal.tsx`
- **変更ファイル**: `src/engine/renderer.ts`、`src/camera/thirdPersonCamera.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`（新規外部3D/フォントアセット追加 0）
- **1. ライブ都市背景＋シネマティックタイトル画面（`TitleScreen.tsx` / `ThirdPersonCamera.updateTitleLiveCamera`）**:
  - 起動直後は `TITLE` モードで開始し、南東高台から富士山・中央大通り・西ニュータウン自宅エリアを一望するタイトル専用ライブカメラを事前確保 `THREE.Vector3` のみでゼロアロケーション周回・パン。AI交通・歩行者・鳥・噴水・時間帯・天候が背景として生き生きと動作しつつ、プレイHUD非表示＆プレイヤー/車両入力を完全ロック。
  - 左寄せダークグラス調パネル（システムフォント＋CSS・Safe Area対応・タッチ＆キーボード上下＋Enter/Esc両対応）に `PROJECT REAL CITY` ロゴ・既存セーブ概要カード（シティランク・所持金・ガレージ保管台数・最終セーブ日時）・メニュー4項目（つづきから / はじめから / 設定 / 操作ガイド）を配置し、左下極小ビルド表記 `BUILD: 5-UI1` を常時視認可能にした。
  - 「つづきから」決定時は iPadOS WebKit 向けに `SoundManager.unlock(false)` を同期発行しつつ、タイトルカメラから通常プレイカメラへ `0.85s` の滑らかなイージング補間（`beginTransitionFromTitle`）でシームレス遷移。「はじめから」は既存セーブ存在時に必ず確認ダイアログを表示し、確定時のみ `my3dgame.save.v1` を初期化（独立設定 `my3dgame.settings.v1` は維持）。
- **2. 独立設定システム＆共通設定モーダル（`src/systems/settingsSystem.ts` / `SettingsModal.tsx`）**:
  - `my3dgame.settings.v1` へ画質プリセット（軽量 0.65〜0.85 / 標準 0.75〜1.25［推奨］ / 高品質 0.90〜1.50：全プリセット `castShadow` 追加 0）・マスター音量（0〜100%）＆ミュート（既存常設 `masterGain` 連動・右上ミュートボタン同期）・カメラ感度（低 0.65x / 標準 1.0x / 高 1.45x）を安全保存・即時反映。
- **3. 操作ガイド＆プレイ中ポーズ・タイトル復帰導線（`HowToPlayModal.tsx` / `PauseMenuModal.tsx`）**:
  - iPad タッチ操作とキーボード・マウス操作を 1 画面 2 カラムで整理した操作ガイドをタイトル・ポーズ双方から開閉可能に実装。
  - プレイ中左上の非干渉位置（FPS HUD 直下）に控えめな `MENU` ボタン（PC: `Esc` キー対応）を追加。ポーズ中および「タイトルへ戻る」実行時は入力ロック・シミュレーション停止・`SoundManager.setMenuAudioMode` による連続音（エンジン・サイレン・水道・シャワー・スキッド）の無音化と雨音車内こもりフィルタ解除をクリーンに行い、再度「つづきから」で操作・車両・自宅v3ギミック・ミッションが正常復帰することを保証。
- **性能・ビルド表記**: `BUILD: 5-UI1` / `Phase 5-UI1` 同期。`castShadow` 追加 **0**、新規外部アセット／追加 VRAM **0 MB**、毎フレーム新規確保・レイキャスト・Web Audio ノード生成 **0**。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` ユニットテスト［設定保存/破損フォールバック・タイトル状態遷移・既存 `my3dgame.save.v1` 後方互換サマリー抽出］および静的監査［`castShadow` 追加 0・毎フレーム `new THREE.` 確保 0・構文/括弧整合］全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は **未検証**）

### 作業ID: 5-HOME3（自宅v3差し替え＆生活ギミック［靴脱ぎ・TV放映・水道・冷蔵庫・トイレ＆2F浴室］）
- **ステージング移動・旧v2クリーンアップ**:
  - `assets_staging/player_home_luxury_v3.glb` → `public/assets/buildings/player_home_luxury_v3.glb`（21,189,840 bytes / 106,198 tris / 123,310 verts / 722 raw meshes / 42 images すべて `<= 1024px`［40×1024px + 2×512px］）、`assets_staging/player_home_luxury_v3.glb` 削除完了。
  - 旧 `public/assets/buildings/player_home_luxury_v2.glb` 削除完了（他のステージングファイル `2024_gazel_next_ambulance_lite.glb`, `tow_boat_lite.glb`, `japanese_wood_bridge.glb`, `assets_staging/npc/` 等は無変更保護）。
- **新規ファイル**: `src/world/homeTvScreen.ts`
- **変更ファイル**: `src/world/playerHomeBuilder.ts`、`src/gameplay/homeGarageSystem.ts`、`src/gameplay/index.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`
- **1. 自宅 v3 サニタイズ・Z-fighting 自動監査＆動的ノード除外静的結合（`src/world/playerHomeBuilder.ts`）**:
  - 全722メッシュ `castShadow = false` 強制、`KHR_materials_transmission` 無効化、`Mat_GlassFrosted` / `Mat_BathWater` / `Mat_Mirror` / `Mat_FridgeLED` 適正化、Z-fighting 自動監査で `Slab_2F_*` (`Y[3.18, 3.35]`, 40mm分離)・`Door_Entrance/Balcony_Sliding` (9cmアウトセット分離)・`Roof_Main` (`Y[6.21, 6.64]`) の同一面重なり 0 件を確認。
  - 階層別静的結合時に `TV_Screen_Dynamic`, `Genkan_Player_Shoes`, `Bath_Water_Surface`, 全ドア/シャッターを厳密除外し独立制御を維持（28m 距離カリングで内装・室内3扉・冷蔵庫扉・靴・水流・湯気・TV更新・水道音を遠方 0 DC / 0 負荷化）。
- **2. 新間取り歩行床・階段入口開放・室内自動ヒンジ3扉＆OBB（`localToWorld` 統一）**:
  - 1F独立トイレ床（`x∈[1.85,3.55], z∈[-6.22,-4.35], y=0.332`）、2F洗面脱衣所床（`x∈[3.25,5.45], z∈[-6.22,-3.65], y=3.432`）、2Fホテル浴室床（`x∈[5.45,8.22], z∈[-6.22,-3.65], y=3.432`）を追加し、階段入口の旧観葉植物コライダーを撤去＆v3実測家具OBB（キッチン・冷蔵庫・便器・洗面台・洗濯機・バスタブ・2Fデスク/椅子/植物）へ完全同期。
  - `Door_Toilet_1F`（`+1.58 rad`）、`Door_Washroom_2F`（洗濯機 `Z[-5.10,-4.45]` と非干渉の2F廊下側 `-1.55 rad` へ実測調整）、`Door_Bath_2F`（`-1.58 rad`）の徒歩接近自動開閉（`1.85m`・同フロア高さ）＆動的OBB解除＋出入口クリアランス確保を実装。
- **3. 日本式「玄関で靴を脱ぐ」自動演出＆室内ソフト足音**:
  - レイキャスト0の座標判定（`evaluateHomeShoesOff`：`0.22〜0.26m` ヒステリシス付き）で玄関上がり框を越えると `Genkan_Player_Shoes` を表示（外へ出ると非表示）、クールダウン付き着脱SE（`SoundManager.playShoeChange`）＆控えめトーストを表示し、室内歩行中は `SoundManager.updateFootsteps(..., isIndoorSoft)` でフローリング／畳の柔らかな靴下・スリッパ音へ自動切替。
- **4. インタラクティブ生活ギミック6種（既存コンテキストボタン共用＆PC `E/F` 共通）**:
  - **📺 リビングTV（`src/world/homeTvScreen.ts`）**: `512×256` 単一 `CanvasTexture`（`flipY=false`・0.50MB・2fps 更新）で `OFF → Ch.1 天気予報 → Ch.2 ニュース＆交通情報 → Ch.3 リラックス風景 → OFF` を現在時刻・天気・所持金・シティランク連動でライブ放映。
  - **🚰 キッチン流し台＆🧼 2F洗面台の水道**: 初期化時1回生成の軽量流水＆波紋リング（`castShadow=false`・ゼロアロケーション）＋`SoundManager` 常設水道音バス（28m以遠・OFF・ミュート時100%無音復帰）。
  - **🧊 開き戸冷蔵庫（`Door_Fridge_Upper`）**: `+1.71 rad` ヒンジ開閉＋マグネットパッキン開閉SE＋離脱時自動閉鎖。
  - **🚽 1F 独立トイレ**: 洗浄水流＋タンク給水ワンショット Web Audio SE＆トースト。
  - **🛁 2F ホテル浴室**: `Bath_Water_Surface` お湯はり上昇＋レインシャワー水流メッシュ＋床波紋＋軽量湯気スプライト4枚＋常設シャワー音バス。
- **5. 出典・ビルド表記・性能**:
  - Poly Haven CC0 1.0 出典を v3 採用全13件（テクスチャ5種＋モデル8種、旧v2の3件削除）へ更新、`BUILD: 5-HOME3` / `Phase 5-HOME3` 同期。`castShadow` 追加 **0**、追加ランタイム VRAM 約 **0.77 MB**、毎フレーム新規オブジェクト確保・レイキャスト・Web Audio ノード生成 **0**。
- **検証ランク**: 状態B（Node 22 構文・括弧バランス・インポート・`ASSET_MANIFEST.json` 妥当性・60FPSルール監査・多層階［1F/トイレ/琉球畳/階段/2F/洗面/浴室/バルコニー］＆靴脱ぎ＆ドア干渉ゼロユニットテスト・ステージング重複0件＆旧v2削除確認全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は **未検証**）

### 作業ID: 5-HOME2b（2階床の白茶チラつき［Z-fighting］完全修正ホットフィックス）
- **変更ファイル**: `src/world/playerHomeBuilder.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`README.md`（GLB本体・`assets_staging/` 無変更保護）
- **原因**: `player_home_luxury_v2.glb` 内で `Home_Interior_1F` の `Slab_2F_West` / `Slab_2F_NorthEast`（白色 `Mat_CeilingInt`, `Y[3.180, 3.420]`）と `Home_Interior_2F` の `Floor_2F_West` / `Floor_2F_NE`（茶色 `Mat_WalnutFloor`, `Y[3.390, 3.420]`）の上面が `Y = 3.420m`（差 `0.00mm`・計 `105.123m²`）で完全一致していたため、2階歩行時に白茶の Z-fighting が発生。
- **修正（`src/world/playerHomeBuilder.ts` の静的結合前処理 `preventCoplanarZFighting`）**:
  - **2F床 vs 1F天井スラブ完全分離**: `Slab_2F_West` / `Slab_2F_NorthEast` の1F天井下面 `Y = 3.180m` を厳密維持したまま Y 方向縮小・中心補正し、スラブ上面を `Y = 3.350m`（`-70.0mm`）へ下げた。`Floor_2F_West` / `Floor_2F_NE`（`Y[3.390, 3.420]`・歩行サーフェス `3.420m` 完全一致）との分離幅は **下面 40.0mm / 上面 70.0mm** を確保。
  - **全607メッシュ一括監査による併発Z-fighting予防分離**:
    - `Roof_Main`（`Y[6.180, 6.620]`）vs `Wall2F_*_Ext_*` 上端（`Y = 6.620`, 12壁片・計 `~8.2m²`・差 `0mm`）→ `Roof_Main` を `+15.0mm` 上昇（`Y[6.195, 6.635]`）。
    - `Kitchen_Sink`（`Y = 1.235`）vs `Kitchen_Top`（`Y = 1.230`, 差 `5.0mm`）→ `Kitchen_Sink` を `+6.0mm` 上昇（分離幅 `11.0mm`）。
    - `Bed_LED_Under`（`minY = 3.438`）vs `Bed_Base`（`minY = 3.440`, 差 `2.0mm`）→ `Bed_LED_Under` を `-4.0mm` 下降（分離幅 `6.0mm`）。
    - `Mat_GlassClear` / `Mat_GlassRail` に軽量 `polygonOffset`（`-1, -1`）を付与し玄関引戸ガラス (`EntDoor_Glass` vs `EntDoor_Panel`, 差 `5.0mm`) の遠距離チラつきも予防。
    - 屋外 `cityLotExteriors.ts` 敷地舗装（`Y = 0.1224..0.1238`）vs ガレージ床（`Y = 0.180`）・ポーチ1段目（`Y = 0.200`）は `56mm〜76mm` 以上離れており重なりなしを確認。
- **ビルド表記・性能**: `BUILD: 5-HOME2b` / `Phase 5-HOME2b` へ更新。`castShadow` 追加 **0**、ドローコール増減 **0**、毎フレーム新規確保・レイキャスト・Web Audio ノード生成 **0**。
- **検証ランク**: 状態B（Node 22 構文・括弧バランス・60FPS監査・結合前分離幅の数値シミュレーション確認、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D・E 実機目視は **未検証**）

### 作業ID: 5-HOME2（2階建て高級和モダン自宅 `player_home_luxury_v2.glb` 差し替え＆2F階段・琉球畳実装）
- **ステージング移動＆重複元削除**:
  - `assets_staging/player_home_luxury_v2.glb` → `public/assets/buildings/player_home_luxury_v2.glb`（21,499,068 bytes / 100,572 tris / 115,942 verts / 47 images すべて `<= 1024px`［46×1024px + 1×512px］）、`assets_staging/player_home_luxury_v2.glb` 削除完了（他ステージングファイル無変更保護）。
- **変更ファイル**: `src/world/playerHomeBuilder.ts`、`src/world/collisionWorld.ts`、`src/player/playerController.ts`、`src/camera/thirdPersonCamera.ts`、`src/world/rainShelter.ts`、`src/world/cityLotExteriors.ts`、`src/gameplay/homeGarageSystem.ts`、`src/engine/scene.ts`、`src/ui/HomeGarageModal.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`
- **1. GLB サニタイズ・階層グループ制御・28m 内装距離カリング＆静的結合（`src/world/playerHomeBuilder.ts`）**:
  - 区画 `lot_nw_milestone`（基準原点 `[-41.8, 0.12, -20.8]`、回転なし）へ `player_home_luxury_v2.glb` を配置し、読み込み時に全メッシュ `castShadow = false` 強制、`KHR_materials_transmission` 完全無効化、`Mat_GlassClear` / `Mat_GlassRail` / `Lantern_01_glass` の安全標準 PBR 透過（`depthWrite = false`・`DoubleSide`）、全テクスチャ最大 `1024px` 確認・`anisotropy <= 4` を適用。
  - 各階層グループ（`Home_Exterior`, `Home_Interior_1F`, `Home_Interior_2F`, `Door_Entrance_Sliding`, `Door_Balcony_Sliding`, `Garage_Shutter`）内部をマテリアル別静的結合（反転鏡像ノードの巻き順補正付き）し、607 メッシュ → 遠方表示時 **~21 DC**（近接時 **~68 DC**）へ大幅削減。
  - `Home_Exterior` は常時表示、`Home_Interior_1F` / `Home_Interior_2F` および室内暖色 `PointLight`（`castShadow = false`）は自宅中心から約 `28m` 以内のみ表示（遠方走行中 `0 DC`）。
  - `Door_Entrance_Sliding`（ローカル `[2.5, 0.16, 4.2]` 付近・1F徒歩 `2.6m` 接近で `+1.48m` スライド開閉＆OBB解除）、`Door_Balcony_Sliding`（ローカル `[-1.8, 3.42, 4.2]` 付近・2F徒歩 `2.6m` 接近で `+2.45m` スライド開閉＆OBB解除）、`Garage_Shutter`（車路入口 `[-7.1, 0.0, 6.5]`〜駐車ベイ `[-7.1, 0.06, -0.2]`・上部リンテル `Y=2.82` 基準ロールアップ開閉＆大型車ガード維持）を実装。
- **2. 多層階（1F/小上がり琉球畳/連続階段/2F/南バルコニー）歩行サーフェス＆1mm 精度 `localToWorld` OBB**:
  - `CollisionWorld.getGroundHeightAtY(x, z, currentY, forVehicle)`（ゼロアロケーション・`surfY <= currentY + 0.58` 到達可能フィルタ）を新設し、`PlayerController` および `scene.ts` カメラ地面高さを多層階対応化（1F 歩行中に 2F 床へワープする現象を構造的に防止）。
  - 全歩行サーフェス（ガレージ床 `0.06`＋入口スロープ、玄関ポーチ `0.08/0.16`、玄関たたき `0.16`、勝手口ステップ `0.20/0.28`、1F LDK `0.32`［たたき・畳除外］、小上がり琉球畳 `0.50`［+18cm］、連続階段スロープ `x∈[6.25, 8.25], [7.0, 0.32, 3.35] → [7.0, 3.42, -1.95]`＋頂上踊り場ブリッジ、2F西/北東床 `3.42`［吹き抜け非床］、2F南バルコニー＆敷居 `3.42`）と薄い静的 OBB（1F/2F外壁・吹き抜けガラス手すり・階段西側3段手すり・バルコニー手すり・キッチン/冷蔵庫/ソファ/ベッド/デスク等大型家具・玄関＆勝手口 `vehicleOnly` ガード）をすべて `root.updateMatrixWorld(true)` 後の `localToWorld` で登録。
- **3. 2F 主寝室ベッド休憩＆セーブ・1F/2F/ガレージ対応室内カメラ・AO・雨宿り・CC0 1.0 クレジット**:
  - ベッド休憩＆セーブ地点を 2F 主寝室ベッド前（ローカル `[-1.6, 3.42, -1.45]`・高さ差 `<= 1.2m` チェック付きで 1F からの誤発動を防止）へ更新し、復帰位置（自宅玄関前 / 2Fベッド脇 / 中央交差点）・4時間帯休憩・マイガレージ 4 スロット・`5-LOOP1` 統合ミッションとの完全整合を確認。
  - `ThirdPersonCamera.setIndoorConstraint` へ滑らかな天井高さ上限補間（`currentIndoorMaxCamY`）を追加し、1F（`~3.05m`）・2F/吹き抜け（`~5.94m`）・ガレージ（`~2.90m`）のすべてで外壁・天井めり込みをゼロアロケーション防止。
  - 外周ベイク接地影 AO（1 DC `InstancedMesh`, `castShadow = false`）・`rainShelter.ts` 屋根範囲・`cityLotExteriors.ts` 外構フットプリント・`Minimap` 輪郭を新建物寸法へ同期し、Poly Haven CC0 1.0 出典（テクスチャ4種＋3Dモデル9種）を `docs/ASSET_MANIFEST.json` と `README.md` へ完全記録。
  - 画面左下ビルド表記を `BUILD: 5-HOME2`、`DebugHud` を `Phase 5-HOME2`（`Indoor 1F` / `Indoor 2F` / `Garage` / `Outdoor` 表示対応）へ更新。
  - `castShadow` 追加 **0**、最大テクスチャ **`1024px`**、毎フレーム新規アロケーション **0**・毎フレームレイキャスト **0**・毎フレーム Web Audio ノード生成 **0**。
- **検証ランク**: 状態B（Node 22 構文・括弧バランス・インポート・`ASSET_MANIFEST.json` 妥当性・60FPSルール監査・多層階 `getGroundHeightAtY` 1F/畳/階段/2F/バルコニー昇降＆壁OBBユニットテスト全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は **未検証**）

### 作業ID: 5-LOOP1（遊びのサイクル化：配達・路線バス運行・タイムアタック報酬連携／アンロック＆カスタムペイント）
- **新規ファイル**: `src/gameplay/missionLoopSystem.ts`、`src/ui/MissionLoopModal.tsx`
- **変更ファイル**: `src/systems/saveSystem.ts`、`src/gameplay/wallet.ts`、`src/gameplay/timeAttack.ts`、`src/gameplay/homeGarageSystem.ts`、`src/gameplay/index.ts`、`src/vehicle/vehicleDamageVisuals.ts`、`src/vehicle/vehicleController.ts`、`src/vehicle/index.ts`、`src/audio/soundManager.ts`、`src/ui/Minimap.tsx`、`src/ui/HomeGarageModal.tsx`、`src/ui/DebugHud.tsx`、`src/engine/scene.ts`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`（新規外部GLB追加なし・`assets_staging/` 無変更保護）
- **1. 統合ミッションシステム（`src/gameplay/missionLoopSystem.ts`・厳密な相互排他＆途中中断対応）**:
  - **共有3D目標ビーコン**: 初期化時に1組のみ生成した地面回転リング＋半透明光柱（稼働時 2 DC / 待機時 `visible=false` で 0 DC・`castShadow = false`・毎フレーム新規アロケーション／レイキャスト 0）を目的地切替時の座標移動のみで再利用。
  - **ミニマップ＆上部進行バナー**: `Minimap.tsx` へゼロアロケーション参照渡し（`fillMinimapTarget`）の目標ピン＆遠方外縁方向矢印を追加。ミッション中のみ画面上部中央へコンパクトな進行バナー（ミッション名・次目的地・ステップ進捗・残り時間・距離・バス停乗降ゲージ・中断ボタン）を表示。
  - **① デリバリー配達ミッション（3ルート・徒歩/自転車/バイク/車対応）**: コンビニ2店舗・さくら中央公園売店・駅前広場・日本寺院・西ニュータウン自宅前・東側商店街を結ぶ3〜4箇所連続ルート（初級/中級/上級）。到着ごとにチェックポイント報酬、全箇所完走で完走ボーナス＋残り時間ボーナスをウォレットへ加算。
  - **② 路線バス／観光バス運行ミッション（2ルート・バス停1.5秒安全停車ループ）**: 未乗車時に開始すると最寄りの路線バス／観光バスへ青いビーコンで誘導し乗車で自動運行開始。各バス停ゾーン内で低速〜停車を約1.5秒維持すると乗降ゲージが満タンになり、ドアベル風チャイム（`playBusStopChime`）＋運賃報酬を加算して次停留所へ進行、全停完走で安全運行ボーナスを付与。
  - **③ 既存タイムアタック（`timeAttack.ts`）完全連携**: 配達・バス運行との相互排他を整合（ミッション中の START ゲート通過抑止・TA 開始時の自動中断）し、ゴール完走時に完走報酬（+¥900）・新記録ボーナス（+¥500）・速達ボーナス（+¥200〜¥400）をウォレット・ベスト記録・シティランクへ反映。
- **2. 報酬＆アンロック／ショップ・シティランク・実績（追加 VRAM 0MB）**:
  - **愛車カスタムペイント（純正＋特別6色）**: `VehicleDamageVisualController.setCustomPaint` で GLB の車体ボディ塗装マテリアル（`paint*` / `blue_paint` / `car_body` / `body`）のみを安全着色し、窓・タイヤ・ライト・単一アトラス二輪車・バスを保護（雨天濡れ・ダメージ擦り傷演出と完全共存）。`HomeGarageModal.tsx` からも解放済みカラーをワンタップ切替可能。
  - **マイカー呼び出し（デリバリー召喚・¥2,500）**: 手配中・連行中・遊具/ベンチ利用中・運転中を安全ガードした上で、マイガレージの愛車を既存 `VehicleController` の最寄り安全道路移動（`findNearestSafeRoadPose` + `repairAndRespawn`）のみで召喚（街全体1台限定スーパーカー／クラシックカーの二重増殖を構造的に防止）。
  - **スペシャルホーン（標準＋3種：スポーツ／レトロ／メロディ）**: `SoundManager.playCarHorn` をイベント時のみワンショット Web Audio で拡張（試聴ボタン付き、バスは純正エアーホーン維持）。
  - **シティランク5段階＆達成実績6種**: 累計クリア回数・累計獲得報酬からランク自動算出＆進捗バー表示。
- **3. ローカルセーブ後方互換（`src/systems/saveSystem.ts`）・UI・性能**:
  - `GameSaveDataV1` へ任意フィールド `progression?: MissionProgressRecord` を追加し、旧 `5-HOME1` セーブデータ（`progression` 未定義）をエラーなく安全読み込み。所持金・累計報酬・配達/バス/TAクリア回数・ベストTA記録・アンロックID一覧・選択中ペイント/ホーンを自動保存＆ベッドモーダル初期化で完全リセット。
  - ミニマップ左横（自宅ボタン左隣）へ非干渉の「📋 ミッション」ボタン（PC `J` キー開閉）＋3タブ統合モーダル（`ミッション受注` / `アンロック・特典` / `戦績・ランク`）を配置し、画面左下ビルド表記を `BUILD: 5-LOOP1`、`DebugHud` を `Phase 5-LOOP1` へ更新。
  - `castShadow` 追加 **0**、新規外部GLB追加 **0**、追加 VRAM **0 MB**、ドローコール追加 **待機時 0 DC / ミッション稼働時 +2 DC**、毎フレーム新規アロケーション **0**・毎フレームレイキャスト **0**・毎フレーム Web Audio ノード生成 **0**。
- **検証ランク**: 状態B（Node 22 `--experimental-strip-types` 構文・括弧バランス・インポート・60FPS/ゼロアロケーション/`castShadow=0` 監査、`saveSystem.ts` 旧v1後方互換＆バリデーションユニットテスト全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は **未検証**）

### 作業ID: 5-HOME1（主人公の自宅［内装・ベッド休憩＆ローカルセーブ］＆マイガレージ［愛車保管］）
- **新規ファイル**: `src/systems/saveSystem.ts`、`src/world/playerHomeBuilder.ts`、`src/gameplay/homeGarageSystem.ts`、`src/ui/HomeGarageModal.tsx`
- **変更ファイル**: `src/world/timeOfDay.ts`、`src/world/weather.ts`、`src/audio/soundManager.ts`、`src/world/cityLayout.ts`、`src/world/cityLotExteriors.ts`、`src/world/livingStreetProps.ts`、`src/world/japaneseProps.ts`、`src/world/rainShelter.ts`、`src/vehicle/vehicleController.ts`、`src/camera/thirdPersonCamera.ts`、`src/ui/Minimap.tsx`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/engine/scene.ts`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`README.md`（新規外部GLB追加なし・`assets_staging/` 無変更保護）
- **1. 西住宅区画（`lot_nw_milestone`）への主人公の自宅＆マイガレージ配置・開口整合**:
  - 西大通り沿いの事前確保済み区画 `lot_nw_milestone`（`X∈[-52.4, -31.2], Z∈[-29.4, -12.2], baseY=0.12`）から旧 `nw_milestone_house` および付属室外機2台を差し替え、現代和モダン住宅＋ビルトイン車庫を構築。
  - 西大通りガードレール開口を `x=-53.5..-46.2`（幅 `7.3m`）へ拡張し、`cityLotExteriors.ts` の南面ブロック塀開口（ガレージ車路 `x=-51.9..-46.1`［屋外白線/車止め省略］・玄関アプローチ `x=-41.2..-37.2`）と完全整合。
  - `MY HOME` 発光表札付き門柱・暖色ポーチ灯・2Fバルコニー窓・室内照明・ガレージLEDを `setNightFactor` 連動で夜間点灯。自宅1F・玄関庇・ガレージ屋根を `rainShelter.ts` へ O(1) 登録し、雨天時に濡れから保護。
- **2. シームレス入室可能な1F内装・自動引き戸・室内カメラめり込み対策**:
  - ロード切替なしで道路→アプローチ→玄関ポーチ（`Y=0.18`）→室内フローリング（`Y=0.24`）へ徒歩で連続入室可能（玄関 `vehicleOnly` ガードで車両の室内進入を防止）。
  - 徒歩接近で自動スライド開閉する和モダン引き戸（開放時は動的 OBB 解除で引っかかりゼロ）。
  - 内装一式（オークフローリング・漆喰内壁・シダー化粧梁付き密閉天井・透明ガラス窓＋アルミサッシ＋リネンカーテン・ベッド［枕×2・掛け布団・ヘッドボード・サイドランプ］・3人掛けソファ・ローテーブル・TVボード＆TV・書斎デスク＆モニター＆チェア・シューズボックス・`LatheGeometry` 観葉植物×2・シーリング照明）をマテリアル別結合＋実 `Object3D` 行列（`localToWorld`）薄い静的 OBB で構築。
  - `ThirdPersonCamera.setIndoorConstraint` により自宅内（距離上限 `2.35m`・天井クランプ `3.00m`）およびガレージ内（距離上限 `2.85〜3.85m`・天井クランプ `3.04m`）で壁抜け・天井抜けをゼロアロケーション防止。
- **3. ベッド休憩（朝07:00/昼12:00/夕方17:30/夜21:00）＆バージョン付きローカルセーブ基盤**:
  - `TimeOfDayMode` へ爽やかな朝プリセット `'morning'`（07:00）と即時切替 `setModeImmediate` を追加（`soundManager.ts` 朝の鳥さえずり・`playSaveChime` 連動）。
  - ベッド接近で「🛏️ 休む・セーブ」（`E/F` 併設）を表示し、モーダルから4時間帯休憩（軽量CSS暗転フェード＋自動セーブ＋通知トースト）、今の時間のまま即時セーブ、次回起動の復帰場所選択（自宅玄関前／ベッド脇／中央交差点）、2段階確認付きセーブ初期化を実行可能。
  - `src/systems/saveSystem.ts`（`my3dgame.save.v1` / `version: 1`）で `try/catch`・型バリデーション・破損時フォールバックを実装し、時間帯・天候・復帰設定・ガレージ4スロット・コイン累計参照を保存・復元。
- **4. マイガレージ（最大4スロット保管・展示1台・大型車ガード・重複スポーン防止）**:
  - ガレージ間口 `4.8m` × 高 `2.75m` × 奥行 `8.32m`（床 `Y=0.125` 歩道シームレス接続・ロールアップ式自動シャッター＋ワークベンチ/ツールチェスト/スペアタイヤ棚）。
  - 乗用車・スポーツカー・スーパーカー・クラシックカー・バイク・自転車に対応。路線バス・観光バスなど大型車両は進入時にシャッターを閉鎖維持＆トースト通知で安全ガード。
  - 最大4スロットへ愛車を保管・即時セーブしつつ、ガレージ内に3D実体表示するのは現在選択中の1台のみ（他スロット車両は `VehicleController.setGarageStored(true)` で非表示・0 DC・コライダー除外）とし、追加 VRAM 0 および街全体1台限定車両（スーパーカー／クラシックカー）の二重増殖を構造的に防止。
- **5. ナビゲーション・性能・ビルド表記**:
  - `Minimap.tsx` へ自宅＆ガレージ輪郭＋🏠アイコン（遠方時は外縁方向ピン）をゼロアロケーション参照渡しで描画し、ミニマップ左横へ控えめな「🏠 自宅」ショートカットボタンを追加。
  - 画面左下ビルド表記を `BUILD: 5-HOME1`、`DebugHud` を `Phase 5-HOME1` へ更新。
  - `castShadow` 追加 **0**、最大テクスチャ **`512px`**（追加 VRAM ミップ込み約 **1.88 MB**）、自宅＆ガレージ合計 **26 DC**（マテリアル別結合＋ベイクAO 1 DC）、毎フレーム新規アロケーション **0**・毎フレームレイキャスト追加 **0**。
- **検証ランク**: 状態B（Node 22 TS/TSX 静的構文・ブラケット・未使用インポート・60FPS/ゼロアロケーション/`castShadow=0` 監査、`saveSystem.ts` 破損データ＆重複排除ユニットテスト全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は **未検証**）

### 作業ID: 5-CITY2（ステージングGLB自動整理＆日本のランドマーク・街並み象徴アセット導入）
- **新規ファイル**: `src/world/japaneseLandmarks.ts`
- **ステージング移動＆元ファイル削除（計8 GLB・CC-BY-4.0 確認済み・全テクスチャ ≤ 1024px）**:
  - `assets_staging/` → `public/assets/buildings/`: `mount_fuji_volcano_wide_area_model_-_japan.glb`, `convenience_store.glb`, `japanese_temple.glb`
  - `assets_staging/` → `public/assets/props/`: `convenience_store_stand.glb`, `japanese_red_post_box.glb`, `japanese_cherry_tree_low-poly.glb`, `japanese_stone_lantern.glb`, `japanese_set.glb`
  - **見送り（残置）**: `japanese_wood_bridge.glb`（下部橋脚 `Y=-0.92m`＋アーチ橋構造だが現行マップに川・池がなく平坦地で浮き/不自然段差が生じるため将来水辺フェーズ向けにステージングへ残置）
  - **次フェーズ用残置**: `2024_gazel_next_ambulance_lite.glb`, `bridge_road_lowpoly.glb`, `dae_final_assignment_milestone_house.glb`, `japan_cyberpunk_scene.glb`, `japanese_ramen.glb`, `japanese_town.glb`, `pirate_ship.glb`, `tow_boat_lite.glb`, `poppy_playtime_3_toy_store.glb`（版権リスクのため絶対不使用）, `assets_staging/buildings`, `assets_staging/npc/.gitkeep`, `assets_staging/npc/棚卸しレポート.md`
  - **ステージング未存在だった対象・除外リスト**: `assets_stagging/`、`lightning_mcqueen_cars_3.glb`、`fennec_-_rocket_league_car.glb`、`police_station_in_kobe_japan_lite.glb`、`9-stored_apartment_house_lite.glb`
- **変更ファイル**: `src/world/timeOfDay.ts`、`src/world/japaneseProps.ts`、`src/world/cityLotExteriors.ts`、`src/engine/scene.ts`、`src/ui/Minimap.tsx`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`README.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`
- **1. 遠景ランドマーク：富士山（`mount_fuji_volcano_wide_area_model_-_japan.glb` / 1 DC / 8,192 tris）**:
  - 北西の都市景観軸 `(-680, -6.0, -1380)` へ広域裾野が市街地・西側新都心（`Z > -230`）へ侵入しないスケール（`XZ=0.038 / Y=0.095`、標高見かけ約 `340m`）で配置。
  - `camera.far` を `760 → 2800`、`TimeOfDayController` スカイドーム半径を `640 → 2400`（星空 `2320m`・太陽グロー `2100m`）へ拡大。
  - 都市 `FogExp2` による真っ白・消失を防ぐため `mat.fog = false` とし、`onBeforeCompile` 高度別大気遠近法シェーダ（`TimeOfDayController.getFogColor`＋`WeatherController` 連動）により晴天昼は冠雪くっきり・夕方は赤富士トーン・夜間は暗色シルエット・曇り/小雨/本降り/霧では自然に霞む演出をゼロアロケーションで実装。
- **2. 大通り沿いコンビニ2店舗（`convenience_store.glb`）＆売店2基（`convenience_store_stand.glb`）**:
  - `convenience_store.glb` の 348 サブノード（うち負の行列式鏡像ノード42件の三角形巻き順を自動反転補正）をロード時1回のみマテリアル別結合し、`InstancedMesh`（2店舗完全共有・看板＆店内照明の夜間発光対応）で北通り西側 `(-26.8, -58.0)`・南通り東側 `(26.8, 69.5)` に配置。
  - `japaneseProps.ts` ガードレールに各駐車場出入口（北 `Z=-63.5..-52.5`・南 `Z=64.5..76`）を開口し、`cityLotExteriors.ts` に商業駐車場舗装・3台白線・車止め・背面のみ低背ブロック塀の2区画を追加。建物外壁フットプリントのみ実 `Object3D` 行列（`localToWorld`）で OBB 登録し前面エプロン＆駐車場は車・徒歩で完全通行可能。
  - `convenience_store_stand.glb` はカウンター開放面（`-Z` → `+Z` 補正）を揃え、さくら中央公園西ポケット `(17.4, -108.4)`・駅前広場北西 `(-36.6, 88.6)` へ2基共有配置。
- **3. 赤い郵便ポスト8基・桜の木18本・石灯籠8基・東側静謐区画の日本寺院＆参道鳥居**:
  - **赤い郵便ポスト（8基 / 1 DC `InstancedMesh`）**: 投函口（`+Z`）を歩道側向きでコンビニ前・大通り角・駅前広場・公園南口へ配置（横断歩道・バス停・自販機・ベンチ完全非干渉）。
  - **桜の木（18本 / 7 DC `InstancedMesh`）**: 幹根元実測中心 `(0.316, 0.486)` を原点揃え・花びら `BLEND` を `alphaTest=0.42` 切り抜き化・雨天湿り連動・幹のみ極小 OBB（`0.5m`）で公園8本・寺院境内5本・大通り/駅前5本を配置。
  - **石灯籠（8基 / 4 DC `InstancedMesh`）**: 寺院参道4基＋公園四隅4基。和紙火袋（`paper`）が夕方〜夜に温かく発光。
  - **日本寺院1棟（1 DC）＆参道鳥居1基（1 DC）**: さくら中央公園南東の空き独立区画 `(110.0, -66.0)` へ `japanese_temple.glb`（高12.8m）、参道入口 `(96.5, -66.0)` へ `japanese_set.glb` から鳥居のみ抽出配置（左右柱個別 OBB で鳥居くぐり通行可能）＋共有 PBR 石畳アプローチ（1 DC）を整備。
- **4. ビルド表記・性能・非干渉検証**:
  - 画面左下ビルド表記を `BUILD: 5-CITY2`、`DebugHud` を `Phase 5-CITY2`、`Minimap` へコンビニ2棟・寺院1棟を追加。
  - `castShadow` 追加 **0**、`KHR_materials_transmission` 無効化、全導入テクスチャ最大 **`1024px`**、毎フレーム新規確保/レイキャスト **0**、全40配置点×既存482地点（NPCルート・犬・コイン・自販機・ベンチ・街路樹・街灯・遊具・車両）の干渉チェック **0件**。
- **検証ランク**: 状態B（Node 22 静的構文・ブラケット・ゼロアロケーション・`castShadow=false`・非干渉テスト全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-CITY1（全建物の敷地当たり判定統一＆日本らしい外構整備［InstancedMesh］）
- **新規ファイル**: `src/world/cityLotExteriors.ts`
- **変更ファイル**: `src/world/cityLayout.ts`、`src/world/cityBuilder.ts`、`src/world/g2GlbEnhancements.ts`、`src/world/japaneseProps.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`（新規外部素材の追加・ダウンロード・`assets_staging` 移動なし）
- **1. 全建物の敷地当たり判定を「実外壁基準」へ統一＆実 `Object3D` 行列変換化**:
  - `src/world/cityLayout.ts`: これまで全体バウンディングボックスで区画を塞いでいた `japanese_restaurant_inakaya`（2棟）に4分割の実外壁 OBB（`front/mid/rear/sign_pillar`）を導入し正面 4.5m の石畳広場＆西側凹み中庭を開放。`psx_japanese_house`（4棟）に実外壁2分割 OBB（`main/front_wing`）を導入し軒先見えない壁解消＆正面右玄関アルコーブ開放。`dae_final_assignment_milestone_house`（4棟）を実測L字2分割 OBB（`main/front_wing`）へ刷新し左前庭（5.7m×1.5m）を開放。`japanese_house`（6棟）および `tokyo_japanese_house`（2棟）の外壁 OBB も実測壁面へ精密同期（全20棟 100% `localColliders` 統一）。
  - `src/world/cityBuilder.ts` / `src/world/g2GlbEnhancements.ts`: 手動回転式（`cosY`/`sinY`・`toWorldXZ`）を全廃し、`wrapper.updateMatrixWorld(true)` 後の実 `Object3D` 変換行列（`model.localToWorld`）から外壁 OBB・歩行可能サーフェス・プライマリフットプリント（AC室外機／AOデカール同期）を算出する構造へ統一。
  - `src/world/japaneseProps.ts`: 内側4街区および外周道路の既設 W 型ガードレールに対し、全住宅車庫・商業駐車場の出入口（6〜12m幅）を開口し、車道から 0.12m 縁石スロープ経由でそのまま敷地内駐車場へ進入・駐車可能化。
- **2. `InstancedMesh` による日本らしい敷地舗装・境界外構＆次フェーズ基盤（`src/world/cityLotExteriors.ts`）**:
  - **21区画メタデータ（`CITY_LOT_RECORDS`）**: 全20棟＋ガソリンスタンド参照区画の座標・向き・地区種別・建物占有・駐車スペース・玄関アプローチ・空き庭領域・`futureSlotTag`（`home_garage_candidate` / `konbini_candidate`）を単一ソース化（次フェーズ `5-CITY2` 街小物・`5-HOME1` 自宅＆ガレージが手戻りゼロで参照可能）。
  - **敷地ベース舗装（5 DC / Z-fighting ゼロ設計）**: 住宅区画は刷毛引き土間コンクリート（駐車枠）・敷石アプローチ・砂利／芝生庭ベース、商業区画はインターロッキング舗装＆アスファルト駐車場をタイル分割 `InstancedMesh` 化（内側 `Y=0.1224/0.1238`・外周 `Y=0.0014/0.0038`＋`polygonOffset` で歩道・AOデカールと完全非干渉、雨天濡れ＆植生天候連動対応）。
  - **日本らしい境界外構＆駐車場パーツ（昼間 8 DC / 夜間 9 DC）**: CBコンクリートブロック塀（基礎帯＋CB本体＋笠木：327モジュール）・上段アルミ縦格子フェンス（227モジュール）・面取り多段刈り込み生垣（109モジュール）・玄関脇機能門柱（14基＋夜間表札灯）・日本式白〜シルバー系歩道ガードパイプ（43モジュール）・駐車場白線（62本）・面取り台形コンクリート車止めブロック（26基）・商業駐車場ポール（12基）。
  - **動線保護＆NPC空間グリッド整合**: 塀・フェンス・生垣・門柱・ガードパイプ・駐車場ポールの 102 OBB コライダーを `CollisionWorld` へ登録（`PedestrianSpatialGrid` 自動同期）、舗装・白線・車止めは非衝突でスタック防止。玄関アプローチ・駐車場出入口・28 NPC ルート＆POI・全 AI 交通＆路線バスルート・13自販機・14ベンチ・10看板・38コイン・3犬ルート・街路樹・公園4ゲート・駅前バス停と 100% 非干渉を確認。
- **3. ビルド表記・性能**:
  - 画面左下ビルド表記を `BUILD: 5-CITY1`、`DebugHud` を `Phase 5-CITY1` へ更新。
  - 追加ドローコール: 昼間 **+13 DC** / 夜間 **+14 DC**（全 `InstancedMesh` で `computeBoundingBox`/`computeBoundingSphere`＋`frustumCulled = true` 適用）、追加テクスチャ: 256×256 × 6枚（ミップ込み約 **2.00 MB VRAM**、法線/粗さ/白線は 5-G4a/5-G4c 共有再利用）、`castShadow` 追加 **0**、毎フレーム GC 確保 **0**、毎フレームレイキャスト **0**。
- **検証ランク**: 状態B（Node 22 静的構文・区切り文字・`castShadow=false`・フラスタムカリング・実行列変換監査パス、全20棟外壁 vs 庭/中庭/玄関アルコーブ通行テストパス、全28 NPC ルート・AI交通＆路線バスルート・13自販機・10看板・公園ゲート・バス停・10運転車両・38コイン・3犬・16街路樹・20区画駐車場出入口の非干渉 0 件および `PedestrianSpatialGrid` 自動同期・`dispose` 完遂テスト全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-WTH1（晴天の直射日光リアリティ強化＆小雨モード追加・心地よい雨音チューニング）
- **変更ファイル**: `src/world/weather.ts`、`src/world/timeOfDay.ts`、`src/world/environment.ts`、`src/world/rainPuddles.ts`、`src/pedestrians/pedestrianAgent.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/index.css`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`GEMINI.md`
- **1. 晴天（Sunny）の直射日光コントラスト・露出・フォグ・太陽表現強化**:
  - `PRESETS.day`（`src/world/timeOfDay.ts` / `src/engine/scene.ts`）の太陽光 `DirectionalLight` を `1.55 → 2.45`（`#fff4e0 → #fff6e5`）、斜光オフセット `(18, 30, 14) → (26, 26, 16)`（仰角約 53°→40.5°）へ引き上げ、`HemisphereLight` を `0.72 → 0.62`（空 `#a8d5ff` / 地面 `#787d85`）へ整理することで直射/環境光比を `2.15 → 3.95` へ拡大し、建物の日向面（暖かく明るい）と日陰面（澄んだ空の青み）のコントラストを明確化。
  - 時間帯×天候連動の `ACESFilmicToneMapping` 露出カーブ（`day: 1.16`, `sunset: 1.04`, `night: 1.00` × 天候 `exposureScale`、夜間は減光影響を 75% 抑制して星空・窓発光を保護）を導入。
  - 晴天フォグを `0xb8d4eb / 0.0024 → 0xc6e2fb / 0.00165` へ透明化・遠方見通し拡大。
  - 128×128 手続き型放射グラデーションの軽量太陽ディスク＆柔らかグロー `THREE.Sprite`（約 85KB VRAM、`castShadow = false`、晴天/夕方のみ +1 DC・曇り/小雨/本降り/霧/夜間は `visible = false` で 0 DC）を太陽光方向へ追従配置し、Poly Haven HDRI 背景表示中も日差し方向を直感的に視認可能化。
- **2. 雨の2段階化（`drizzle` 小雨 ＋ `rain` 本降り）**:
  - `WeatherMode` を `sunny → cloudy → drizzle（小雨） → rain（本降り） → fog（霧）` の5段階へ拡張し、UIボタン（専用小雨アイコン・カラー）および `DebugHud` へ統合。
  - **小雨（`rainAmount = 0.34`）**: 既存 850 粒 `LineSegments`（1 DC 再利用）に対し `setDrawRange` で本数 38%（約 323 粒）・落下速度 `0.79x`・筋長 `0.75x`・高透過（`opacity ≈ 0.25`）を動的制御（ドローコール増 0）。水たまりは双方向収束（目標約 `0.41`）＋ゆったりした波紋速度（`0.72x`）＋控えめ水しぶき（`0.64x`）。NPC は傘担当 50% がフルサイズ傘を差し、残り 50% はカッパ・過度な急ぎ足を抑えて落ち着いて歩行。
  - **本降り（`rainAmount = 1.0`）**: 従来の迫力ある雨粒・水たまり・波紋・水しぶき・NPC 3タイプ（傘50%・カッパ20〜25%・急ぎ足25〜30%）・プレイヤー濡れ表現を完全維持。
- **3. Web Audio 雨音の耳障り解消＆心地よい環境音チューニング**:
  - 高域耳障り（3.5kHz〜8kHz）を `rainMasterLowpass`（屋外 `2.4〜2.95kHz`）＋ `rainHighShelf`（`3.2kHz / -9.5dB`）＋ピンクノイズ基準の `rainPatterFilter`（`1550〜1790Hz, Q=1.8`）で除去し、`rainBodyHighpass`（`180Hz`）〜 `rainBodyLowpass`（小雨 `~1320Hz` / 本降り `~1880Hz`）で温かみのある中低域を確保。
  - 2系統の極低速正弦波 LFO（帯域揺らぎ `0.095Hz`・音量うねり `0.072Hz ±11%`）で単調な機械ノイズ感を解消し、`setTargetAtTime` で天候切替時クリックノイズ 0 の滑らかクロスフェードを実現。
  - 四輪車乗車中は `rainMasterLowpass` を `1050Hz`・`rainBodyLowpass` を `0.48x`・`rainHighShelf` を `-14dB`・ゲイン `0.72x` へ自動切替し、降車時は `tc=0.14s` で屋外音へ 100% 復帰（毎フレーム新規ノード生成 0・GC 0）。
- **4. ビルド表記・性能**:
  - 画面左下ビルド表記を `BUILD: 5-WTH1`、`DebugHud` を `Phase 5-WTH1` へ更新。
  - ドローコール増減: 晴天/夕方のみ太陽グロー **+1 DC**（曇り/小雨/本降り/霧/夜間は **+0 DC**）、追加 VRAM 約 **0.085 MB**、`castShadow` 追加 **0**、毎フレーム GC 確保 **0**。
- **検証ランク**: 状態B（ローカル静的構文・ブラケット・ゼロアロケーション・`castShadow` 追加 0 監査パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-NPC2（リアルNPCの姿勢・モーション根本修正＆障害物回避・生活感のあるリアル行動AI強化）
- **新規ファイル**: `src/pedestrians/pedestrianSpatialGrid.ts`
- **変更ファイル**: `src/world/collisionWorld.ts`、`src/player/playerModel.ts`、`src/pedestrians/pedestrianAnimation.ts`、`src/pedestrians/pedestrianRoutes.ts`、`src/pedestrians/pedestrianAgent.ts`、`src/pedestrians/pedestrianManager.ts`、`src/pedestrians/index.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`、`GEMINI.md`
- **1. 旧実装の「変な構え・空歩き」根本原因の特定と根治**:
  - **原因①（ライブ稼働モデル参照バグ）**: `scene.ts` がライブ再生中の `playerModel.model` を `PedestrianManager` へ渡していたため、NPC 7素体の非同期ロード完了時点では `player.glb` が既に `Idle` / `Walking` を再生済みになっており、`retargetMixamoClip` が Tポーズではなく再生中姿勢を基準に差分を計算して Tポーズ化・ねじれ姿勢が発生していた → `loadPlayerModel` 完了直後（`AnimationMixer` 実行前）に不変の `SourceRigRestSnapshot` を凍結キャプチャしてリターゲット基準へ統一。
  - **原因②（`player.Idle` の戦闘構えポーズ）**: `player.glb` の `Idle` クリップ自体が腰を落としたアクション構え（左腿前出 32°・右腕後方引き 40°）であった → `StartWalking` 第0フレームの完全な脱力直立姿勢（`LArm=(+0.24,-0.96,-0.14)`, `RArm=(-0.24,-0.97,-0.08)`）から滑らかな 4.0s 呼吸＋微体重移動ループ（`buildRelaxedIdleClipFromSource`）を生成し全7素体へ共有。併せて `Sitting` 3.35..4.38s 往復ループ（`buildBenchSitClipFromSource`）と `Talking_On_Phone` 10.5..34.0s 通話本編クリップ（`buildPhoneCallClipFromSource`）も不変スナップショットから安全共有（全7素体で Node FK 検証 7/7 パス）。
  - **原因③（前腕軸バグ＆絶対オイラー上書き）**: 旧 `applyPostMixerHumanoidOverlay` が Tポーズ前腕長軸（`±X_char`）へ大きな回転を掛けて前腕をドライバーのようにねじり、バッグ持ち個体でも毎フレーム腕を上書きしていた → 絶対オイラー上書きを全廃し、実測ボーン長ベースのゼロアロケーション 2関節解析アーム IK（`solveNpcArmToCharTarget`：傘・スマホ通話/確認・自販機ボタン・会話身振り・コーヒー保持）と現在ボーン姿勢からのキャラクター空間相対回転（`addCharDeltaToCurrentBone`：首振り・頷き・お辞儀・前傾）へ刷新。バッグ手持ち時は自然なミキサー腕振りを維持し指カールのみ適用。
  - **原因④（意図速度基準の空歩き＋静的障害物回避欠落＋POIめり込み）**: 衝突解決後の移動量が 0 でも `currentSpeed` 基準で歩行アニメを再生し続け、自販機等への静的回避・スタック脱出がなく、一部ウェイポイントが自販機 OBB 境界と重複していた → 衝突解決後の実測移動速度 `actualSpeed` 算出＆`actualSpeed < 0.15 m/s` で強制 `Idle` クロスフェード＋`timeScale` 厳密比例へ刷新。
- **2. 2D 空間ハッシュグリッド障害物回避・スタック脱出・POI自動安全スナップ**:
  - `PedestrianSpatialGrid`（10mセル・`CollisionWorld.getColliderVersion()` 連動の遅延再構築・`queryStamp` 重複排除によるゼロアロケーション＆レイキャスト 0）を新設。
  - 前方 1.4〜2.2m の静的障害物（自販機・街灯・電柱・ボラード・ベンチ・木・建物角）および近傍車両・他NPCを検知し、左右の広い隙間へ旋回角速度制限付きで滑らかステアリング回避。
  - 0.8s 間で前進 0.15m 未満のスタックを即時検知し、開けた横方向への迂回ウェイポイント生成または小休止→次ウェイポイント再ルーティングで確実に脱出（押し続けゼロ）。
  - 全28ルートの POI および 13基実 GLB 自販機正面（`0.95〜1.35m` 手前）を自動安全スナップ。
- **3. リアルな生活行動の強化**:
  - **自販機4段階購入（`vending_buy`）**: 自販機正面へ到着→向き直り→2.6s商品選び（上下左右の視線＆首傾げ）→右手ボタン押し（2関節IK）→取り出し口への軽い前傾確認→テイクアウトカップ保持（任意）して歩き出し。
  - **空きベンチ占有着座（`bench_sit`）**: `BenchOccupancyManager` により公園10脚＋駅前4脚（計14脚）の NPC 同士・プレイヤー重複着座を完全防止。ベンチ前到着→背を向けて回転→座面へ滑らか着座（`benchSit` クリップ）→11〜20s 周囲眺め＆スマホ確認→立ち上がり復帰。
  - **2人組立ち話（`chat_pair`）**: 駅前広場・さくら中央公園・中央商業通りの3箇所（計3組6名）に配置。約 1.24m で向かい合い、3.5〜5.2s 毎に話し手（自然な手振り＆体幹微動）と聞き手（自然な頷き・相槌）を交代し、17〜28s 後に軽く会釈して解散→散歩→再合流のサイクルを自律実行。
  - **信号待ち・ウィンドウ鑑賞・歩きスマホ／立ち通話・接近反応**: 赤信号即 `Idle`＋左右確認／スマホチラ見＋青信号の一拍反応、店先ウィンドウ鑑賞、歩きスマホと立ち通話の自然混在、接近プレイヤーへの自然な視線・譲り・クラクション時の落ち着いた振り返り＆横ステップを統合。
- **4. 性能・ビルド表記**:
  - ドローコール増減 **0**、追加テクスチャ・VRAM **0 MB**、`castShadow` 追加 **0**、毎フレーム GC 確保 **0**、毎フレームレイキャスト **0**。同時3Dプール上限12体・フラスタムカリング・25m以遠2フレーム間引きを完全維持。
  - 画面左下ビルド表記を `BUILD: 5-NPC2`、`DebugHud` を `Phase 5-NPC2` へ更新。
- **検証ランク**: 状態B（Node 22 TS構文/未使用シンボル/ゼロアロケーション監査パス、実7体 NPC GLB 全素体での `RelaxedIdle`/`Walking`/`Running`/`BenchSit`/`PhoneCall` FK 検証 7/7 パス、実13自販機 POI 安全スナップ＆前方回避＆ベンチ占有テスト全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-VEH1（新4車種［路線バス・観光バス・スーパーカー・クラシックカー］導入＆乗降運転・バスAI交通連携）
- **新規ファイル**: `src/vehicle/vehicleAssetCache.ts`
- **移動（追加＋重複元削除）**: `assets_staging/vehicles/` → `public/assets/vehicles/`（`city_bus_-_rigged__-5236.glb`, `hcr_tourist_bus.glb`, `fictional_supercar_-_v12_goblin.glb`, `free_193839_vairogs_v.2_new_version.glb` の4ファイルを移動し、空になった `assets_staging/vehicles/.gitkeep` を削除。対象外の `assets_staging/npc/` 配下は無変更保護）
- **変更ファイル**: `src/vehicle/vehicleConfig.ts`、`src/vehicle/vehicleModel.ts`、`src/vehicle/vehicleLights.ts`、`src/vehicle/vehicleDamageVisuals.ts`、`src/vehicle/vehicleController.ts`、`src/vehicle/index.ts`、`src/camera/thirdPersonCamera.ts`、`src/audio/soundManager.ts`、`src/traffic/roadNetwork.ts`、`src/traffic/trafficConfig.ts`、`src/traffic/trafficVehicle.ts`、`src/traffic/trafficManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/Minimap.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`README.md`、`docs/ASSET_MANIFEST.json`、`docs/PROGRESS.md`、`GEMINI.md`
- **1. GLB 構造解析・PBR互換変換・厳密正規化**:
  - **スーパーカー (`fictional_supercar_-_v12_goblin.glb`, 86,623 tris)**: Three.js 0.170 非対応の `KHR_materials_pbrSpecularGlossiness`（`extensionsRequired`）を Khronos glTF 2.0 準拠の標準 `pbrMetallicRoughness` へ変換し、`car_shadow`（巨大影プレーン）除外・約 1/40 スケール＆`-Z` 正面（`Math.PI`）を `4.60m × 2.03m × 1.17m`・`Y=0` 接地・独立4輪＋ブレーキキャリパー連動へ正規化（街全体1台限定: `x=-4.35, z=18.5`）。
  - **路線バス (`city_bus_-_rigged__-5236.glb`, 5,561 tris)**: 巨大 `ShadowPlane`（`7.6m × 16.29m`）を除外し、スキニング済みバインドポーズ実測のうえ `-Z` 正面（`Math.PI`）を `10.20m × 2.42m（実車体幅）× 3.04m`・`Y=0` 接地へ正規化。`transmission` 無効化＋`RoAZ_5236` `depthWrite=true` ソート補正＋非スキニング独立4輪（`Wheel_FL/FR/RL/RR`）の真円補正付き回転・操舵を実装（駅前ロータリー東側バス乗降シェルター前: `x=17.4, z=104.0`）。
  - **観光バス (`hcr_tourist_bus.glb`, 38,435 tris)**: `+Z` 正面・`8.60m × 2.45m × 3.36m`・`Y=0` 接地・独立4輪（真円補正付き）＋ステアリング連動・ガラス `transmission` 無効化（駅前ロータリー西側・中央駅南口前: `x=-17.4, z=104.0`）。
  - **クラシックカー (`free_193839_vairogs_v.2_new_version.glb`, 79,324 tris)**: `+Z` 正面・`4.60m × 1.81m × 1.62m`・`Y=0` 接地・前輪初期ステア角（`+22.0°`）を `initialYawCorrection = -0.3837 rad` で完全直進補正・独立4輪＆ブレーキドラム＆ベークライトハンドル連動・前後レンズ `transmission` 無効化＆夜間/ブレーキ発光同期（街全体1台限定・さくら中央公園西入口路肩: `x=4.35, z=-102.0`）。
- **2. 車種別ドライビング・カメラ・ライト・音響・乗降・HUD**:
  - **運転特性＆カメラ**: バス2種は重厚な加速・大回りホイールベース（`5.3〜5.5m`）・緩やかな外傾ロール・高めの引きカメラ（`10.4〜10.8m` / 高さ `2.55〜2.75m`）、スーパーカーは 190km/h・鋭い加速＆応答・低重心カメラ（`5.55m` / 高さ `1.18m`）、クラシックカーは穏やかな中速街乗り＆柔らかめロール（`-0.068 rad`）。降車時は実 `root.localToWorld` で車幅対応の安全ドア位置へ配置し、カメラ・操作・ボーンを100%徒歩復帰。
  - **ブレーキ灯・車種別ホーン・エンジン音・HUD**: 昼間ブレーキでも赤色点灯する `setBraking`、バス低音エアーホーン／スーパーカー高音デュアルホーン／クラシックカー温かみホーン、`bus`/`classic` 専用エンジン音プロファイル、速度計 HUD 上部への車種名表示（「路線バス」「観光バス」「スーパーカー」「クラシックカー」等）、ミニマップ固定プール拡張（運転車両16・AI車両12）を実装。
- **3. 共有キャッシュ＆ベイク接地影＆バス AI 交通（60FPS・VRAM 保護）**:
  - `vehicleAssetCache.ts` によりプレイヤー用路線バスと AI 路線バス2台で同一 GLB テンプレート（ジオメトリ・テクスチャ）を完全共有（`SkeletonUtils.clone` ＋ 運転車両は Copy-on-Write 凹み保護で AI 車両への波及防止、追加 VRAM 0）。
  - 全車両へ共有 128px ベイク接地影（AOデカール・約0.08MB VRAM・`castShadow` 追加 **0**）を実車フットプリントに合わせて配置。
  - `roadNetwork.ts` に狭い住宅街へ進入しない2つの大通り専用ループ（中央信号交差点直進↔北外周公園 CCW ループ、および外周環状大通り駅前南〜公園 CW ループ）を追加し、超軽量 `city_bus` 2台（計 +11,122 tris）を左側通行・信号停止・車間維持で運行。
  - 画面左下ビルド表記を `BUILD: 5-VEH1`、`DebugHud` を `Phase 5-VEH1` へ更新。
- **検証ランク**: 状態B（全4 GLB 構造・PBR変換・寸法・ホイール直進補正・バスループ幾何・Node 22 TS静的チェックパス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証済み／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-NPC1（リアル3D NPC［市民6素体＋警察SWAT］導入・見た目アレンジ多様化・目的駆動型ライフAI）
- **新規ファイル**: `src/pedestrians/pedestrianAnimation.ts`
- **移動（追加＋重複元削除）**: `assets_staging/npc/` → `public/assets/characters/npc/`（市民6体：`claire.glb`, `Ch09_nonPBR.glb`, `Ch29_nonPBR.glb`, `Ch01_nonPBR.glb`, `Talking_On_Phone.glb`, `Ch42_nonPBR.glb`、警察用：`Swat.glb` の計7ファイルのみ移動し、対象外の `assets_staging/npc/棚卸しレポート.md`・`.gitkeep` は無変更保護）
- **変更ファイル**: `src/player/playerModel.ts`、`src/pedestrians/pedestrianCatalog.ts`、`src/pedestrians/pedestrianAccessories.ts`、`src/pedestrians/pedestrianRoutes.ts`、`src/pedestrians/pedestrianAgent.ts`、`src/pedestrians/pedestrianManager.ts`、`src/pedestrians/index.ts`、`src/police/arrestCinematic.ts`、`src/police/policeSystem.ts`、`src/engine/scene.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`README.md`、`docs/ASSET_MANIFEST.json`、`docs/PROGRESS.md`、`GEMINI.md`
- **1. アセット正規化・PBR修正・安全な見た目多様化（28パターン）**:
  - ロード時バウンディングボックス／ジオメトリ実測による基準身長（`1.63〜1.75m`・SWAT `1.80m`・個体差 `0.94〜1.06` 倍）＆ `minY = 0` 接地統一。Mixamo non-PBR 特有の `metallicFactor = 0.5` および `Ch29_Body` / `Ch01_body` / `Ch42_Hair` の `alphaMode = BLEND` ソート破綻を自動正規化。
  - 分離メッシュ素体（`Ch01`, `Ch42`）は `Shirt`/`Pants`/`Shorts`/`Sneakers`/`Hair1` のみクローン＆布目維持ティント（`Body`/`Eyelashes` 肌・顔完全保護）。単一アトラス素体（`claire`, `Ch09`, `Ch29`, `Talking_On_Phone`）は肌色相・顔前面保護マスク付き共有シェーダ（`pedestrian-real-atlas-v3`）で服・靴・髪のみ現実的な日本街着パレット16種へ色替え（`Girl_Eyes`/`Brows`/`Mouth` 完全保護）。
  - 正規化ボーン（`Head` / `HeadTop_End` / `Spine2` / `LeftHand` / `RightHand`）のワールドスケール実測（`Armature scale=0.01` cm空間自動補正）により、共有ジオメトリ小物（キャップ帽・ニット帽・ヘアバンド・髪色同期ポニーテール/お団子・メガネ/サングラス・リュック・トートバッグ・ビジネスブリーフケース・スマートフォン・テイクアウトコーヒーカップ）をミリ単位でフィットさせ、計 **28 種類の個性ある住民バリエーション** を生成。
- **2. モーション制御（Tポーズ滑走 0%）＆警察 SWAT 刷新**:
  - `player.glb` の `Idle` / `Walking` / `Running` および `Talking_On_Phone.glb` の `PhoneCall` クリップを、ワールド空間デルタ回転＋Hips垂直ボブ変換（`retargetMixamoClip`）により全7素体（`mixamorig:` / `mixamorig1:` / `mixamorig6:` / `mixamorig12:` 接頭辞差異＋`Armature rotX(+90°)` を完全吸収）へロード時1回リターゲット共有。
  - リターゲット待機中や失敗時も正規化ボーン手続き型歩行・ジョグ・待機アニメーション（`applyProceduralHumanoidLocomotion`）へ自動フォールバックし Tポーズ滑走を 0% に防止。傘持ち・スマホ通話/確認・コーヒー保持・視線・指握り込みはすべて `AnimationMixer.update()` 直後に適用＋`updateMatrixWorld(true)` 実行。
  - 既存の逮捕連行シネマティック（`arrestCinematic.ts`）および追跡停止・確保接近時の警察隊員（`policeSystem.ts`：最大2名プール）をリアル 3D `Swat.glb` へ全面刷新（足元ベイク接地影 AO 付き・`castShadow = false`）。
- **3. 目的駆動型ライフAI（6ロール・28住民・時間帯＆雨天連動）**:
  - `commuter`（6名）・`shopper`（5名）・`park_visitor`（5名）・`caller`（4名）・`jogger`（4名）・`resident`（4名）の計28名を中央市街地・駅前ロータリー・さくら中央公園・東側日本商店街・西側新都心へ配置。
  - 信号機/横断歩道ルール、建物/ボラード OBB 回避、プレイヤー/車両への視線・回避・驚きリアクション、昼/夕/夜の活動度変化（夜間は明るい駅前・大通り・提灯商店街中心へ落ち着く）、雨天（傘50%・カッパ22%・傘なし急ぎ足28%＋屋根下判定）を完全統合。
- **4. M1 iPad Air（8GB）60FPS 最適化**:
  - 軽量シミュレーション層（28住民）と 3D `SkinnedMesh` 描画プール（半径 56m 取得 / 64m 解放・最大同時表示 12体＋警察アクティブ時最大 2体）を完全分離し、O(1) ゼロアロケーション再バインドを実現。
  - カメラフラスタム外の `AnimationMixer` / ボーン更新スキップ、中距離（25m以遠）の 2フレームに1回間引き更新、共有 1 DC の 64px 足元ベイク接地影 AO デカール、`castShadow` 追加 **0**、毎フレーム GC 確保 **0**。
  - 画面左下ビルド表記を `BUILD: 5-NPC1`、`DebugHud` を `Phase 5-NPC1` へ更新。
- **検証ランク**: 状態B（Node 22 TS文法パース・ゼロアロケーション監査・全7 GLB 19/19コアボーン一致検証・28プロファイル/28ルート整合検証パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-FIX5c（バスケットブランコ「青いリング縁」両手握り化 ＆ スプリング木馬の頭パーツ分身バグ根治・中央サドル騎乗姿勢修正）
- **変更ファイル**: `src/world/parkPlaygroundBuilder.ts`、`src/player/playgroundPose.ts`、`src/player/playerController.ts`、`src/gameplay/parkPlaygroundPlay.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`（`5-FIX5a` の自転車ペダリング・ボーン正規化検索・滑り台座り姿勢および `5-FIX5b` の滑り台2基ルート＆向き＆すり抜け防止は一切未変更で完全保護）
- **1. バスケットブランコ（`g2_park_swing_nw`）：「青いリング縁」両手握り＆前縁着座（案A）へ刷新**:
  - **背景**: バスケット直径が約 `1.8〜2.0m` あり、中央着座では `player.glb` の片腕リーチ（肩〜手首 `411.6mm`＋掌中心 `68mm`）で左右吊りロープに物理的に届かなかった。
  - **実装**: `sampleBasketSwingRingAnchorsCm` を新設し、ロード時1回のみ可動バスケットの青いリング実メッシュ（`swing_D_B_0`）からリング中心半径・チューブ断面高さ・前縁着座点（`seatCm`：チューブ中心より約 `3.5〜4.5cm` 内側、リング最頂面から断面半高さ馴染みで浮き・沈みゼロ）・太もも横 `±0.26〜0.34m`（目標 `±0.275m`）の実青いリングチューブ上面把持点（`leftRingGripLocalInPivot` / `rightRingGripLocalInPivot`）＆外側向き接線方向をキャッシュ。
  - **姿勢・追従・検証**: `syncPlayerOnSwing` を青いリングと `1.0x` 同一座面ピッチ（`-sw.angle`）へ同期し、`PlaygroundPoseController.applySwingPose` に掌下向きリング上面把持（`computeHandTargetForRingRim`＋掌中心オフセット `(0,+0.068,+0.022)` 逆算＋肩リラックス下げ `0.32 rad`＋肘外側〜やや後方ポール `(±0.72,-0.25,-0.65)`＋Z整列自動リーチ調整＋全30指ボーンのリング縁包み込み `applyRingGripFingers`）を実装。`player.glb` 実88ノード骨格での `±0.86 rad × pump` 63姿勢 FK 検証にて **両掌〜青いリング上面誤差 `0.000 mm`（最大誤差 `0.000mm`、`palmNormalY = -0.700`）**・降車時全88ノード復元誤差 `0.000000` を確認。
- **2. スプリング木馬（`g2_park_spring_ne`）：頭パーツ分身バグの真因特定・根治 ＆ 正しい中央サドル騎乗姿勢へ修正**:
  - **分身バグの真因**: 旧 `buildSpringRidersUnit` が `swing_D_white_0` 単体の 0.5cm 連結島（`>=120` tris）を木馬1基と仮定して複数 `SpringRiderPivot` を生成し、全マテリアル三角形を島重心への Voronoi 最近傍距離（上限 `75cm`）で振り分けていたため、1基の木馬内で白色パーツが頭/左右パネル/胴体で複数島に分かれていると**頭だけ独立した別ピボットへ分離（または片側だけ動いて残りが静止ピボット・`staticTris` へ残留）して分身**し、さらにその頭島単体から座面・向きを算出して**頭の上へ不自然な向きで着座**していた。
  - **根治実装**: `clusterSpringHorseAssembliesCm`（クロス・マテリアル 4cm 3D ボクセル26近傍 Union-Find ＋ XZ 重なり統合 `gap <= 5cm` ＋微小部品3D AABB吸収）を新設。地面土台（コンクリート基礎＆コイルスプリング下端 `ty < springCutY`）のみを静的側へ分離し、塗装木馬パーツ（`white`/`_R_`/`_B_`/`_Y_`）全三角形と上部金属パーツを**重複ゼロ・三角形100%保存**で木馬1基ごとの単一可動グループ `SpringRiderPivot_0..2` へ完全統合した。
  - **サドル＆騎乗姿勢**: 統合済み木馬全体から `analyzeSpringHorseProfileCm` が長辺軸・最上部22%頭部重心による正面方向（`headDir`）・頭部後方の凹み谷における上向き面＆バリセントリック実測サドル座面（頭上着座を構造的に禁止）・サドル位置実測胴体半幅・前方金属ハンドル/首元把持点・足置きを1回だけ計測。`ParkPlaygroundPlaySystem` のロール傾き符号逆転も修正して木馬とプレイヤーを完全同符号ロックステップ化し、`applySpringRiderPose` の2関節IK＋全30指握り込み（`player.glb` 全ピッチ/ロール検証でハンドル把持誤差 **`0.000 mm`**）と OBB 外横降り安全復帰・全88ノード復元誤差 `0.000000` を確認。
- **3. ビルド表記更新**: `src/App.tsx`（`BUILD: 5-FIX5c`）および `src/ui/DebugHud.tsx`（`Phase 5-FIX5c`）へ更新。
- **性能**: ドローコール増減 **0 以下**（旧頭部分離ピボット解消により同等〜削減）、`castShadow` 追加 **0**、追加テクスチャ・VRAM **0 MB**、毎フレームヒープ確保 **0**。
- **検証ランク**: 状態B（Node 22 静的ゼロアロケーション/構文/未使用シンボル監査パス、`player.glb` 実88ノード骨格でのブランコ63姿勢＆木馬3基フル揺れ検証・頭分割耐性＆100%三角形保存テスト全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-FIX5b（滑り台2基のルート・進行方向・すり抜け・ワープ完全修正：コンクリート滑り台Uターン正規化＆お城型後ろ向き登り解消）
- **変更ファイル**: `src/world/parkPlaygroundBuilder.ts`、`src/gameplay/parkPlaygroundPlay.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`（`5-FIX5a` の `playgroundPose.ts`・`bicycleRiderPose.ts`・`playerModel.ts`・`playerController.ts`・ブランコ・木馬は一切未変更で完全保護）
- **1. 大型コンクリートすべり台（`g2_park_slider_ne`）：ジャングルジム逆走解消＆Uターン正規ルート確定**:
  - **真因**: `analyzeRealSlideChutesCm` に奥側ジャングルジム＆カーブはしご（`Z > +120`）の空間除外がなく、`slider_2_gray_0` 内の `+Z` 斜面を誤選出するか抽出失敗時の旧フォールバック（`slideDirLocal = +Z`・`deckBox.maxZ → allBounds.maxZ`）へ落ちてジャングルジム側へ逆走していた。また踊り場経路が直線1本のみで右回りUターンが存在しなかった。
  - **修正**: 中央階段（`slider_2_concrete.1_0`, `X∈[415.3,495.3], Z∈[-271.2,-88.0]`）を常に `+Z` 登りとして確定し、`wideChuteSlopedFilter`（`X∈[500,712], Z∈[-345,-75], downZ < -0.55`）および専用実メッシュサンプラー `sampleConcreteWideChuteSurfaceCm` により **奥側（`Z > +120`）ジャングルジム＆左細シュート（`X < 500`）を完全除外** し右幅広シュート（`X≈603.5, Z=-88→-334`, `-Z` 滑降）のみを抽出。頂上踊り場（`Z≈-40..+20`）に6点円弧状の右回りUターン歩行ウェイポイント列（総歩行距離 `2.072m` / `1.73s @ 1.2 m/s`）を新設。
  - **実測ワールド座標（`yaw = -π/2`, `localToWorld` 変換）**: トリガー `(81.710, 0.000, -109.223)`、階段 `(81.260, 0.000, -109.223) → (78.428, 1.571, -109.223)`（向き `(-1,0,0)` / `yaw=-90.0°`）、踊り場Uターン `WP[0..5]` `(78.428,-109.223)→(78.048,-108.482)→(78.738,-107.741)`、滑走 `(78.978, 1.538, -107.741) → (81.408, 0.182, -107.741)`（向き `(+1,0,0)` / `yaw=+90.0°`、ジャングルジム側 `X < 76.87` へ一切進入せず）。
- **2. お城型複合すべり台（`g2_park_castle_nw`）：後ろ向き登り・踊り場ワープ・開始すり抜けの3点根治**:
  - **真因①（後ろ向き登り）**: `analyzeStairProfileCm` が `maxZ - minZ >= maxX - minX` のみで昇降軸を仮定していたため幅広3段ステップで軸・符号を誤判定し得たこと、単一島条件（`minY < +42 && maxY > +45`）が分離3段ステップを取りこぼすとハードコード `-Z` ＆ `landing = slideEntryWait` へ落ちたこと、および `slide_approach` 終了前に階段正面へ向き切り終える旋回猶予が不足していたこと。
  - **真因②（踊り場ワープ）**: 階段未検出時の `landingCm = slideEntryWaitCm` 潰れ、直線1本移動、および `slide_prepare` 後半（`u >= 0.65`）でまだ歩行中なのに `slideYaw` へ早期回転していたこと。
  - **真因③（開始時すり抜け）**: 近接トリガーに横ズレ幅（`lateralStair`）・OBB内側判定・トリガー線分OBB交差判定がなくシュート出口や側面から発動できたこと、および2次ベジェ曲線がOBB角をショートカットしていたこと。
  - **修正**: シュート優先解析 → 実踊り場床範囲計測（`computeWalkableDeckBoundsCm`） → 多島クラスタリング階段検出（単一島・3分離ステップ両対応） → X/Z両軸面積加重踏面回帰（`analyzeStairProfileCm`）へ刷新。`updateMatrixWorld(true)` 後の `unitNode.localToWorld`／`wrapper.worldToLocal` のみで全座標・方向・OBBクリアランスを算出し、`PlayerController.update` と完全統一の `directionToPlayerYaw(dx, dz) = Math.atan2(dx, dz)` へ全7フェーズを統一。トリガーを階段入口真正面 OBB 外コリドー（`distTrig<=2.15, alongStair<=0.15, lateralStair<=1.15, outsideObb, clearToTrigger`）へ厳格限定し、OBB非交差の2区間折れ線アプローチ＋弧長 `1.2 m/s` 先読み旋回付き踊り場連続歩行を実装（60FPS遷移ジャンプ: `slide_approach→climb 0mm`, `climb→prepare 0〜19.7mm`, `prepare→sit_down 0mm`, `sit_down→ready 1.5mm`, `ready→down 0mm`, `approachObbClip=false`, `climbMinDot=1.0000`, `slideMinDot=1.0000`）。
- **3. ビルド表記更新**: `src/App.tsx`（`BUILD: 5-FIX5b`）および `src/ui/DebugHud.tsx`（`Phase 5-FIX5b`）へ更新。
- **性能**: ドローコール増減 **0**、`castShadow` 追加 **0**、追加テクスチャ・VRAM **0 MB**、毎フレームヒープ確保 **0**。
- **検証ランク**: 状態B（Node 22 静的ゼロアロケーション/構文監査パス、コンクリート滑り台Uターン＋敵対的ジャングルジム除外・お城型単一幅広＆3分離ステップ両パターンの全7フェーズ60FPS連続シミュレーション全パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-FIX5a（骨格ボーン制御の共通バグ根治：自転車ペダリング不動・ブランコ手離し・滑り台立ち滑走の修正＆極小ビルド表示追加）
- **変更ファイル**: `src/player/playerModel.ts`、`src/player/bicycleRiderPose.ts`、`src/player/playgroundPose.ts`、`src/player/playerController.ts`、`src/player/playerWetness.ts`、`src/gameplay/parkPlaygroundPlay.ts`、`src/App.tsx`、`src/ui/DebugHud.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`（`parkPlaygroundBuilder.ts` は意図通り未変更）
- **1. 発見した真因（3不具合の共通根本原因）**:
  - `public/assets/characters/player.glb` の全83骨格ノード名は生データ上でコロン付き（`mixamorig:Hips` 等）だが、実ブラウザの Three.js `GLTFLoader` はロード時に `THREE.PropertyBinding.sanitizeNodeName()` でコロン（`:`）を除去し **`mixamorigHips`** 等へ変換する。
  - ① **自転車の脚が垂れたまま不動**: `src/player/bicycleRiderPose.ts:124-143` が `model.getObjectByName('mixamorig:Hips')` 等のコロン付き固定名で検索していたため全20ボーンが `null` になり、同 `:203` の `if (!this.hips) return;` で毎フレーム即座に無動作終了していた（`Driving` クリップの脚が垂れた姿勢だけが再生され続けた）。
  - ② **ブランコで紐を握らなかった**: `src/player/playgroundPose.ts:130-169` が `mixamorig:` 付き固定名で全52ボーン（指30本含む）を検索していたためすべて `null` になり、同 `:252` の `if (!this.hips) return;` で毎フレーム無動作終了していた（`Driving` クリップのまま空を掴む姿勢で揺られていた）。
  - ③ **`5226d83`（`723c8b1`）後に滑り台が立ったまま滑走へ悪化**: 以前は `updatePlaygroundSlideDown` が `Driving` クリップ（元々座り姿勢）を再生していたため `playgroundPose.ts:452` の `if (!this.hips) return;` 無動作が隠蔽されていたが、`723c8b1` で `src/player/playerController.ts:608` が基準クリップを立位の `'Idle'` へ変更した結果、`applySlideDownPose` 無動作が露呈し立位 `Idle` のまま滑走する状態へ悪化した。
  - 併せて `src/player/playerController.ts:126-134`（逮捕連行・ベンチ見回し7ボーン）および `src/player/playerWetness.ts:139-147`（雨粒滴下5ボーン）でも同一の `mixamorig:` 検索欠落を確認し一括修正した。
- **2. 根治実装内容**:
  - **正規化ボーン検索へ統一（`src/player/playerModel.ts`）**: `normalizeBoneName` / `createNormalizedBoneLookup` を新設し、コロン・アンダースコア・ハイフン・ドット・空白・大文字小文字を無視してモデル配下＆`SkinnedMesh.skeleton.bones` を一括インデックス。必須コアボーン（腰・両脚・両腕）と任意ボーン（背骨・首・頭・鎖骨・手首・足首・つま先・指30本）を分離し、鎖骨や指など任意ボーン欠損でも全身 IK がスキップされない構造へ刷新。
  - **実行順・行列即時反映・完全復帰（`src/player/playerController.ts` / `parkPlaygroundPlay.ts`）**: 全手続き型ボーン書き込み直後に `player.root.updateMatrixWorld(true)` を実行し、ブランコ・木馬ピボットも `updateMatrixWorld(true)` で最新ワールド行列を保証。`teleportTo` で `activeAction.timeScale = 1.0` を明示復元し降車・終了時の徒歩100%復帰を強化。
  - **自転車ペダリング＆ブランコ握り＆滑り台着座の堅牢化**: 自転車 `SEAT_HIPS_Y = 0.908, SEAT_HIPS_Z = -0.205` 微調整で下死点含む360°全域の足裏追従誤差を改善（最大ギャップ 33.7mm → 5.4mm）。ブランコ `applySwingPose` に把持座標の妥当性検証＆安全フォールバック＋リーチ超過時のロープ軸スライドクランプを追加し、揺れ中も両腕が確実にロープ方向へ上がって握り続けることを保証。滑り台 `applySlideDownPose` に全引数 `Number.isFinite` 防御を追加し `slide_ready` / `slide_down` の着座姿勢を完全保証。
  - **極小ビルド表示追加（`src/App.tsx` / `src/index.css` / `src/ui/DebugHud.tsx`）**: 画面左下最隅（操作UI非干渉・半透明・`9.5px` 等幅・`pointer-events: none`）に `BUILD: 5-FIX5a` を常設。
- **性能**: ドローコール増減 **0**、`castShadow` 追加 **0**、追加テクスチャ・VRAM **0 MB**、毎フレームヒープ確保 **0**。
- **検証ランク**: 状態B（Node 22 で `GLTFLoader` `PropertyBinding.sanitizeNodeName` 相当のサニタイズ名 `mixamorigHips` / アンダースコア / 番号付き / プレフィックス無し全4形式で 52/52 ボーン完全一致、ゼロアロケーション監査パス、360°自転車ペダルリーチ検証パス、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-F3c-FIX1（公園遊具アクション精密修正：ブランコ実ロープ両手握り・滑り台2基ワープ/空中滑走/逆走＆すり抜け一括修正）
- **変更ファイル**: `src/world/parkPlaygroundBuilder.ts`、`src/player/playgroundPose.ts`、`src/player/playerController.ts`、`src/gameplay/parkPlaygroundPlay.ts`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`
- **1. ブランコ（`g2_park_swing_nw`）：実ロープ両手握り＆全振れ角完全追従**:
  - ロード時1回だけ可動ロープ実メッシュ（`swing_D_metal_0`）を座面基準目標高さ `Y≈0.67m`（cm換算 `~62cm` 前後）で水平スライス＋半径 `7.5cm` クラスタ分離（`sampleSwingRopeGripsCm`）し、V字2本ロープ構造でも空中平均を取らず実ロープ断面中心と上下 `±16cm` からの上向き実ロープ軸を `ParkPlaygroundAnchor.swing`（`swingPivot` ローカル座標）へキャッシュ。
  - 毎フレーム `swingPivot.matrixWorld` → `player.root.matrixWorld^-1` へのゼロアロケーション変換により、回転角位相差を完全解消。
  - `PlaygroundPoseController.applySwingPose` に掌中心オフセット `(0, +0.068, +0.022)` 逆算＋実ロープ軸整列＋肘ポール `(±0.62, -0.74, -0.26)` の2関節解析 IK、左右全30指ボーン（`Thumb1..3`〜`Pinky1..3`）の対向握り込み、およびリーチ超過を防ぐ上体後傾自動制限を実装。降車時は `reset()` で指ボーン含む全88ノードを誤差 `0.0` で即時完全復元。
- **2. 滑り台2基（`g2_park_castle_nw`・`g2_park_slider_ne`）：連続7段階遷移＆実表面密着滑走**:
  - ロード時1回のみの実メッシュ三角形解析を実装：`analyzeStairProfileCm`（16分割上向き踏面線形回帰＋12点単調踏面プロファイル）、`findLandingFloorYCm`（水平上向き面 `ny>0.88` の面積加重ヒストグラムで屋根・手すりを除外した真の踊り場歩行床Yを実測）、`analyzeRealSlideChutesCm`（斜面ベッド `0.42<=ny<=0.94` を XZ AABB 隙間 `<=22cm` で独立レーン分離し、側壁・手すり・階段を完全除外した中央60%帯の17点バリセントリック実表面Y＆実傾斜角 `slopeRad` をキャッシュ）。
  - 連続7段階状態遷移へ刷新：`slide_approach`（OBB角を2次ベジェ回避する自然歩行）→ `slide_climb`（実踏面プロファイル＋`computeCurrentLowestSoleY` 動的足裏接地補正で旧 `-7.4cm` めり込み解消）→ `slide_prepare`（通常 `Walking`・約 `1.2 m/s`・自然旋回＆足音で踊り場を一歩ずつ移動）→ `slide_sit_down`（`0.35s` のゼロアロケーション全身ボーン補間で立位→座位へ滑らか遷移）→ `slide_ready`（滑走口で密着着座待機）→ `slide_down`（実シュート表面Y＋実傾斜角 `chutePitch=slopeRad` 密着、`hipsY=0.105, hipsZ=-0.04, ankleY=0.098, ankleZ=0.515, solePitch=-1.25` でお尻・かかと非浮き＆非貫通）→ `slide_land`（座位→立位ボーン補間で自然着地・100%徒歩復帰）。
- **3. 大型コンクリートすべり台（`g2_park_slider_ne`）：階段⇔滑走ルート逆転＆開始すり抜け完全修正**:
  - 階段（`slider_2_concrete.1_0`）の上向き踏面線形回帰から真の昇り口・登り方向を決定し、滑走シュート（`slider_2_gray_0` の幅広シュート優先）の下り方向を階段の向きに依存せず実斜面法線 `(nx, nz)` から独立照合（ユニット `yaw = -Math.PI/2` 適用後のワールド空間へ `cmToWorld`/`localDirToWorld` で厳密変換）。
  - 危険だった中心距離フォールバックを廃止し、両滑り台とも発動トリガーを階段入口手前の OBB 外側地上スペース（`stairTriggerWorld`、距離 `<= 2.4m` かつ階段手前半空間 `alongStair <= 0.55m`）へ限定。裏側・側面・出口側からの本体すり抜け開始を構造的に根絶。
- **性能**: ドローコール増減 **0**、`castShadow` 追加 **0**、追加テクスチャ・VRAM **0 MB**、毎フレームヒープ確保 **0**（既存 GLB・OBB・5-G4b AO・噴水・ベンチ・犬・自転車・雨天表現・AI交通・警察への影響 0）。
- **検証ランク**: 状態B（Node 22 静的ゼロアロケーション/構文監査 0件、`player.glb` 実88ノード骨格 IK＆30指ボーン復元誤差 `0.0`・ブランコ両掌誤差 `0.00mm`・階段足裏接地・座位補間・V字ロープ＆コンクリート/逆転シュート解析 **16/16 パス**、7段階遷移＆トリガー排他テストパス、リモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-F3c-2（さくら中央公園 遊具の操作アクション実装：ブランコこぎ・すべり台登り＆滑走・木馬ゆらし）
- **新規ファイル**: `src/player/playgroundPose.ts`、`src/gameplay/parkPlaygroundPlay.ts`
- **変更ファイル**: `src/world/parkPlaygroundBuilder.ts`、`src/player/playerController.ts`、`src/gameplay/index.ts`、`src/camera/thirdPersonCamera.ts`、`src/audio/soundManager.ts`、`src/input/inputManager.ts`、`src/engine/scene.ts`、`src/ui/TouchControls.tsx`、`src/ui/DebugHud.tsx`、`src/App.tsx`、`src/index.css`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`
- **1. 4遊具すべてのプレイ操作＆物理アクション（`src/gameplay/parkPlaygroundPlay.ts` / `src/world/parkPlaygroundBuilder.ts`）**:
  - **バスケットブランコ（`g2_park_swing_nw`）**: `5-F3c-1` エクスポート済み `swingPivot` を非線形単振り子物理（最大振れ角 `±0.86 rad` / 約49°）で直接駆動。左仮想スティック上下（`W`/`S`・`↑`/`↓`）および専用 **「こぐ！」** ボタン（`Space`）で直感的かつ爽快にこげる操作を実現。`swingPivot.matrixWorld` から座面実座標を毎フレーム同期し、降車後も空のブランコが減衰振動（減衰係数 `0.85`）で自然に静止状態（`0`）へ収束。
  - **すべり台2種（`g2_park_castle_nw` お城型複合すべり台 ／ `g2_park_slider_ne` 大型コンクリートすべり台）**: 近接開始から `slide_approach` → `slide_climb`（`RunningUpStairs` クリップの周期 Hips 上昇を安定化＋階段足音連動）→ `slide_prepare`（踊り場移動＆向き合わせ）→ `slide_down`（重力加速＋S字曲面プロファイル滑走＋「かそく！」ブースト）→ `slide_land`（OBB 外側クリアランス接地着地＆自動徒歩復帰）まで一連の体験を実装。大型コンクリートすべり台は実斜路三角形サンプリングで滑走レーン中心を自動追従。途中「おりる」キャンセルにも対応。
  - **スプリング木馬3基（`g2_park_spring_ne`）**: 既存 `buildSpringRidersUnit` の静止頂点・`Y=0` 接地・OBB・AO を 0.0mm 不変のまま、各木馬上部を個別可動グループ `SpringRiderPivot_0..2` へ分離（頭部向き・鞍実高さを自動計測）。一番近い木馬に跨がり、スティック前後左右および **「ゆらす！」** ボタンで乗っている1基のみがばね定数 `k=28` の弾みとわずかなコイル圧縮で前後揺れ＆左右スウェイし、他の2基と基礎プレートは完全静止を維持。降車後は減衰振動で自然に `0` へ収束。
- **2. ゼロアロケーション 2関節解析 IK 姿勢制御＆100%完全復帰（`src/player/playgroundPose.ts` / `src/player/playerController.ts`）**:
  - `AnimationMixer.update()` 直後に 2関節解析 IK を適用（ブランコ＝左右ロープ握り＋前後に連動した脚伸ばし＆上体後傾/前傾、すべり台＝登りHips安定化＆滑走脚伸ばしバランス姿勢、木馬＝跨がり脚＆前ハンドル把持）。
  - 終了時（`exitPlaygroundMode` / `forceExit`）は `playgroundPose.reset()` ＋ `bicyclePose.reset()` ＋ `teleportTo()`（`rotation.order = 'XYZ'`・`scale=(1,1,1)`・`Idle` 遷移・即時 `mixer.update(0)`）により全83ボーン・位置・回転・カメラ・タッチ入力・雨天濡れ表現を誤差 `0.0` で完全復元。
- **3. 厳密な排他制御＆カメラ＆iPadタッチ UI＆手続き型効果音**:
  - **排他制御**: 車両（車・バイク・自転車）乗車中、ベンチ休憩中、逮捕連行シネマティック中、空中ジャンプ中は遊具プロンプトおよび開始を完全遮断。遊具プレイ中に逮捕連行またはタイムアタック再挑戦が発生した場合は即座に `forceExit()` で安全解除。
  - **カメラ（`thirdPersonCamera.ts`）**: `updatePlayground()` を追加し、遊具本体 OBB を遮蔽無視しながら3/4見やすいアングルへ緩やかに整列しつつ、右画面スワイプ／マウスドラッグで常時360度自由に回転可能。
  - **iPad 横画面優先 UI（`TouchControls.tsx` / `App.tsx` / `index.css`）**: 近接時は乗る・街歩きボタンと重ならない段違い配置の遊具ボタンを表示。プレイ中は左スティック＆右視点スワイプを維持しつつ、画面右下を大型の **「こぐ！ / ゆらす！ / かそく！」** ボタン＋ **「おりる」** ボタンへ切替、`pointercancel` / `touchcancel` / 終了時の押下解除を完全保護。
  - **手続き型 Web Audio SFX（`soundManager.ts`）**: `playSwingCreak`（金属きしみ）、`playSwingWhoosh`（風切り）、`playSlideWhoosh`（滑走音）、`playSpringBounce`（コイルばね弾み）を外部ファイル追加なしで実装。
- **性能**: `castShadow` 追加 **0**、追加テクスチャ・VRAM **0 MB**、毎フレームヒープ確保 **0**、スプリング木馬個別ピボット分離による公園内増分 約 `+3〜+5 DC`（既存 OBB・5-G4b AO・芝生除外・雨天表現・自転車・犬/鳥/歩行者・AI交通・警察への影響 0）。
- **検証ランク**: 状態B（Node 22 TS構文・ゼロアロケーション監査・`player.glb` 実骨格復元誤差 `0.0`・ブランコ/すべり台/木馬物理＆排他シミュレーション **37/37 パス**、およびリモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-F3c-1（さくら中央公園 遊具の構造不具合根本修正：生き別れパーツ再統合・階段修正・コライダー＆接地影同期）
- **新規ファイル**: `src/world/parkPlaygroundBuilder.ts`
- **変更ファイル**: `src/world/g2GlbEnhancements.ts`、`src/world/groundDetails.ts`、`src/world/vegetationSystem.ts`、`src/engine/scene.ts`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`
- **1. ランタイム空間領域ベースでの遊具4ユニット＋東屋2基の完全再統合（元 GLB 非破壊）**:
  - `public/assets/props/park_facility_asset.glb`（13ノード・Draco圧縮）に対し、旧ノード名プレフィックス機械分割（`swing_D_` / `slider_2_`）を完全廃止。ロード時に全10遊具メッシュを GLB ワールド cm 空間へベイクし、0.5cm 空間溶接 Union-Find 連結島抽出＋空間領域分類（`classifyPlaygroundPointCm`）＋超大型島三角形フォールバックにより、生き別れだった同一遊具パーツを以下4ユニット＋東屋2基へ完全再統合：
    - **ユニットA `g2_park_swing_nw`（バスケットブランコ一式）**: `(30.5, 0, -108.6)` / `yaw = 0` / `scale = 0.0108`（約 `4.5m × 2.8m`）。青いリング＋吊りロープ（`swing_D_B_0`, `swing_D_metal_0`）と本来の支持Aフレーム脚＆横梁＆基礎（`slider_2_gray_0`, `slider_2_concrete_0` の `X∈[-740,-265], Z∈[-275,100]`）を完全結合。横梁クランプ金具＋可動 `swingPivot` 側シャックル＆吊りハンガーで微細隙間をゼロ化し、4脚接地チェック＆`Y = 0.0` 厳密接地を実施。
    - **ユニットB `g2_park_castle_nw`（お城型複合すべり台一式）**: `(38.0, 0, -108.6)` / `yaw = 0` / `scale = 0.0102`（約 `5.0m × 5.9m`）。黄色すべり台＋3段ステップ＋赤屋根（`swing_D_*`）と本来の支柱＆階段手すり＆併設鉄棒/うんてい（`slider_2_gray_0`, `slider_2_concrete_0` の `X∈[-265,248], Z∈[-725,-70]`）を完全結合。黄色3段ステップ底面（GLB `minY=+3.4cm`）直下の接地台座補完・最上段→踊り場接続板チェック・支柱接地補完を実施。
    - **ユニットC `g2_park_slider_ne`（大型コンクリートすべり台一式）**: `(78.0, 0, -108.65)` / `yaw = -Math.PI/2` / `scale = 0.0100`（約 `4.6m × 7.0m` -> 回転後 `7.0m × 4.6m`）。コンクリート本体・茶デッキ・ジャングルジム・階段 `slider_2_concrete.1_0`（`X∈[248,780], Z∈[-410,420]`）を統合。実測 `minY=+10.1cm`（基準地面 `-3.1cm` 比 約13.2cm浮き）だった階段下にコンクリート基礎台座＋1段目アプローチ踏段を補完し、階段最上段→上部デッキ間の途切れも自動計測して踊り場スラブ接続を実装。
    - **ユニットD `g2_park_spring_ne`（スプリング木馬3基）**: `(70.2, 0, -108.65)` / `yaw = 0` / `scale = 0.0108`（約 `2.7m × 1.5m`）。白木馬3基（`swing_D_white_0`）＋赤青黄パーツ＋コイルスプリング＋基礎（`X∈[-600,-265], Z∈[-565,-295]`）を統合し、各木馬の個別接地チェックとフランジ補完を実施。
    - **孤立不要パーツ除外**: 公園外れへ飛んでいた `Lamp_light_0`（`(290, 347, -512)`）および同位置のランプ支柱・フード（`swing_D_metal_0` / `slider_2__0` の `X∈[248,365], Z∈[-580,-430]`）と孤立微小浮遊破片を完全除外。
    - **あずまや2基 `g2_park_gazebo_sw` / `g2_park_gazebo_se`**: 既存座標 `(33.5, 0, -95.2)` / `(75.0, 0, -95.2)`・`scale = 0.0105` を維持し、`rainShelter.ts` 屋根下判定を100%保護しつつ post-placement `Box3` 検証による `Y = 0.0` 厳密接地を実施。
- **2. 次フェーズ（`PHASE 5-F3c-2`）向けアンカー情報のエクスポート**:
  - `ParkPlaygroundAnchor[]` を `src/world/parkPlaygroundBuilder.ts` および `src/world/g2GlbEnhancements.ts` から型＆関数（`g2Enhancements.getParkPlaygroundAnchors()` / `onParkPlaygroundsReady`）として公開。
  - ブランコは `pivotWorld`・`seatWorld`・`ropeLength`・`swingLocalAxis`・`swingForwardDir` および直接回転駆動可能な **`swingPivot: THREE.Object3D`** を保持。すべり台2基は `stairStartWorld`・`landingWorld`・`slideStartWorld`・`slideEndWorld`、スプリング木馬は3基分の `seatWorld`・`facingDir`・`riderPivot` を保持。
- **3. コライダー（OBB）・5-G4b 接地影（AO）・芝生草除外の完全同期**:
  - 単一配置定数 `PARK_FACILITY_PLACEMENTS` を新設し、OBB コライダー・`groundDetails.ts` の `Phase5G4b_AoRectDecals`（6基へ拡張＋`updateParkFacilityAo` による GLB 実測寸法の動的同期、追加 DC 0）・`vegetationSystem.ts` の回転対応草除外範囲を完全同期。全6施設とも遊歩道・見切り縁石・噴水・樹木・ベンチ・グローブ灯・コイン・犬/ハト/歩行者動線と最低 `1.44m` 以上の非干渉クリアランスを Node 22 数値検査で確認。
- **性能**: 公園遊具＋東屋の合計ドローコール **旧 15 DC → 新 約 25〜27 DC（+10〜+12 DC）**、AO デカール追加 **0 DC**、`castShadow` 追加 **0**、追加テクスチャ/VRAM **0 MB**（既存 GLB マテリアル＋5-G4a/5-G4c 共有 PBR 再利用）、ジオメトリ／マテリアル破棄完全対応。
- **検証ランク**: 状態B（GLBアクセサ境界解析・Node 22 分類ユニットテスト 20/20 パス・公園全施設クリアランス数値検査・TS構文検証・リモート GitHub Actions `tsc`/`vite build`・GitHub Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-F3b（自転車のリアル乗車アクション：車速連動ペダルこぎ・惰性走行・停止時片足つき・ハンドル連動）
- **新規ファイル**: `src/player/bicycleRiderPose.ts`
- **変更ファイル**: `src/vehicle/vehicleConfig.ts`、`src/vehicle/vehicleModel.ts`、`src/vehicle/vehicleController.ts`、`src/vehicle/index.ts`、`src/player/playerController.ts`、`src/camera/thirdPersonCamera.ts`、`src/engine/scene.ts`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`
- **1. 自転車 GLB & `player.glb` 構造事前検査**:
  - `public/assets/vehicles/optimized/retro__bike_opt.glb`（5ノード：`Bicycle_Frame_Body`, `Bicycle_Wheel_Rear`, `Bicycle_Wheel_Front`, `Bicycle_Steer_Assembly`, `Bicycle_Headlight_Glass`）の頂点・連結成分を全数検査：前後輪およびフロントフォーク／ハンドル／カゴは既に独立ノード化済み、一方 `Bicycle_Frame_Body`（3,550頂点）内部には **200個の連結メッシュ島** があり、そのうち **左ペダル本体＋軸（2島/117頂点）**・**右ペダル本体＋軸（2島/117頂点）**・**左右クランクアーム＋チェーンリング＆5本スパイダー＆歯（48島/479頂点）** がフレーム・チェーンと完全に非連結の独立島であることを確認。
  - 実測ローカル座標（正規化後 `bodyGroup` 空間）：ボトムブラケット軸 `(0, 0.254, -0.0785)`、クランク長 `0.137m`、左ペダル初期軸 `(+0.122, 0.364, -0.160)`、右ペダル初期軸 `(-0.122, 0.144, +0.003)`、初期ペダル傾き `+36.5°`（`+0.637 rad` 補正で水平）、サドル天端 `Y=0.953m, Z=-0.245m`、左右ハンドルグリップ `(±0.248, 1.098/1.095, +0.223/+0.220)`。
  - `public/assets/characters/player.glb`（83ジョイント・15クリップ、身長 `1.700m`、`PlayerRoot` 恒等変換）のスケルトンを検査：大腿長 `0.2974m`・下腿長 `0.2994m`（計 `0.5968m`）・足首〜靴底 `0.124m`、上腕長 `0.2014m`・前腕長 `0.2102m`（計 `0.4116m`）、全クリップ（`Idle`/`Walking`/`Driving` 等）が 84 チャネル（`Hips` 平行移動＋全83回転）を持つことを確認。
- **2. 自転車可動部の連動刷新（`src/vehicle/vehicleModel.ts` / `vehicleController.ts`）**:
  - **採用方式（ネイティブ GLB メッシュ島分離）**: プロシージャル代用品を重ねず、ロード時に `Bicycle_Frame_Body` から左右クランクアーム・チェーンリング・左右ペダルを Union-Find で厳密分離し、既存の `RetroBikePalette` 共有マテリアルを再利用（追加テクスチャ 0・追加 VRAM 0MB・`castShadow = false`・二重描画や貫通ゼロ）。
  - `crankPivot` をボトムブラケット `(0, 0.254, -0.0785)` で X 軸回転させ、子ノード `leftPedalPivot` / `rightPedalPivot` へ `pedalLevelOffsetX - crankAngle`（`+0.637 - crankAngle`）の逆回転を適用して全回転角でペダル踏面を地面と水平維持。
  - 既存の前後輪速度連動回転およびヘッドチューブ軸（`forkSteerPivot`）のハンドル／前輪／カゴ一体ステアリングを完全維持。
- **3. ライダー（`player.glb`）のリアルペダリング＆乗車姿勢（`src/player/bicycleRiderPose.ts` / `playerController.ts`）**:
  - `AnimationMixer.update()` 直後に 2関節解析 IK（余弦定理＋無ねじれ基底構築・毎フレームヒープ確保ゼロ）を適用し、`Driving` クリップの指握り込み姿勢を維持したまま全身を精密制御：
    - **着座＆ハンドル連動**: サドル（`Y=0.935, Z=-0.215`）へ自然に着座＋シティサイクル前傾、両腕 2関節 IK でヘッドチューブ回転後の左右ハンドルグリップへ追従（大舵角時は上体ひねり・肩前方送り・視線先読みも滑らか連動）。
    - **アクセル前進ペダリング**: 車速比例ケイデンス（発進時 ~3.8 rad/s〜28km/h 時 ~11.4 rad/s）でクランクを回転させ、左右脚 2関節 IK＋足首角（下死点つま先やや下げ・上死点水平）で左右ペダルへ精密追従（誤差 1〜5mm）、こぎ位相に同期した微細な腰・上体揺れを付加。
    - **惰性走行（フリーホイール）**: アクセルを離すとクランク回転を停止し最寄りの水平ペダル角（`+2.208` / `-0.933 rad`）へ緩やかに静止、上体揺れも沈静化。
    - **停止・極低速時の片足つき**: 速度低下で滑らかに腰をサドル前下方（`Y=0.745, X=+0.055`）へ下ろし車体を左へ約 `6°`（`-0.105 rad`）傾け、左足を `Y_world = 0`（Node 22 検証値 `0.002m`）の地面へ放物線リフト遷移でしっかり接地、右足は右ペダル上へ待機。発進時は滑らかに両足ペダリングへ移行。
    - **後退・切り返し時**: クランク逆回転を完全禁止し、両足交互の地面蹴り後退モーションへ自動切替。
  - **降車時の完全復元**: `exitBikeRide()` / `teleportTo()` / `triggerEmergencyEject()` で `bicyclePose.reset()` により全制御ボーンの rest 位置・回転を復元した上で `root.rotation.order = 'XYZ'` リセット＋`Idle` 遷移＋即時 `mixer.update(0)` を実行（Node 22 検証で全83ジョイント復元誤差 `0.0` を確認）。バイク（Harley）・四輪車・雨天濡れ（`5-F3a`）・自転車無敵/ベル音・カメラ遮蔽回避・逮捕連行等への影響ゼロ。
- **4. カメラ調整（`src/camera/thirdPersonCamera.ts`）**:
  - `updateDriving()` に自転車専用オプション `isBicycle` を追加（距離 `3.35〜5.2m`・注視高 `1.15m`・ピッチ `0.21 rad`）し、ペダリング脚・クランク・停止片足つき・ハンドル操作が三人称視点で明瞭に見えるフレーミングへ最適化（自動車・バイク視点は完全不変）。
- **性能**: ドローコール増減 **自転車1台あたり +3 DC**（世界全体 2台配置＝公園と駅前で約200m離隔のため実描画時通常 +0〜+3 DC）、`castShadow` 追加 **0**、追加テクスチャ/VRAM **0 MB**、コライダー変更 **0**、毎フレーム GC 確保 **0**。
- **検証ランク**: 状態B（Node 22 での全83ジョイント実骨格 IK 数値検証・全360°ペダル追従/停止接地 `Y=0.002m`/降車完全復元誤差 `0`/TS 構文検証、およびリモート GitHub Actions `tsc`/`vite build`・Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-F3a（雨天リアリティ総合強化：多様なNPC雨反応・プレイヤー濡れ表現・リアルな地面の水たまり）
- **新規ファイル**: `src/world/rainShelter.ts`、`src/pedestrians/pedestrianRainGear.ts`、`src/player/playerWetness.ts`、`src/world/rainPuddles.ts`
- **変更ファイル**: `src/world/parkFountain.ts`、`src/pedestrians/pedestrianAgent.ts`、`src/pedestrians/pedestrianManager.ts`、`src/audio/soundManager.ts`、`src/engine/scene.ts`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`
- **1. 歩行者 NPC の多様な雨天反応（個体 ID 固定 3 タイプ混在・当たり判定 0・`castShadow = false`）**:
  - 既存 10 名の歩行者へ個体 ID 固定で 3 タイプを割り当て（新規追加個体も FNV-1a ハッシュで 50% / 23% / 27% 固定）：
    - **① 傘をさす人（5 名 = 50%）**: `ped_loop_cw`（半透明ビニール傘）、`ped_west_ns`（紺）、`ped_north_ew`（黒）、`ped_north_promenade`（ベージュ）、`ped_station_plaza`（深紅）。8 本骨ドーム `LatheGeometry`＋256px 放射状縫い目テクスチャ＋`aRainGearStyle` 属性でビニール半透明と布不透明を 1 DC に統合し、中棒/親骨/J字ハンドル（1 DC）と合わせて **計 2 DC `InstancedMesh`** 化。右腕ボーンの自然な片手保持姿勢＋歩行揺らぎを実装し、傘保持中はスマホ操作を抑制。
    - **② フード付きカッパ／レインコートを着る人（2 名 = 20%）**: `ped_loop_ccw`（レインイエロー）、`ped_south_ew`（防水ネイビー）。Aライン胴体シェル `LatheGeometry`（1 DC）＋頭部ボーン追従の開口フード（1 DC）の **計 2 DC `InstancedMesh`** に加え、袖マテリアルも防水ツヤ質感へ同期。フード展開中は帽子アクセサリを自動退避して貫通を防止。
    - **③ 傘なしで濡れながら歩く人（3 名 = 30%）**: `ped_east_ns`（1.24 倍速）、`ped_south_promenade`（1.28 倍速）、`ped_park_stroll`（1.22 倍速）。急ぎ足＋わずかな前傾姿勢＋右腕で頭をかばう仕草＋髪/服の濡れ暗化＆光沢を適用。
  - 屋根下（`isPositionUnderRoof`）や接触リアクション中、晴・曇・霧への復帰時は雨具 `InstancedMesh` を `visible = false`（0 DC）へ収め、キャッシュ済みの元の色・`roughness`・`envMapIntensity`・帽子表示へ完全復元。
- **2. プレイヤーのリアルな濡れ表現（`src/player/playerWetness.ts`）**:
  - `public/assets/characters/player.glb` の実構造を検査：**4 メッシュ / 4 マテリアル構成**（`Boy01_Body_Geo` [`Boy01_Body_MAT1`: 髪・顔/肌・服・リュック・靴を単一 SkinnedMesh 統合]、`Boy01_Eyes_Geo` [`Boy01_Eyes_MAT2`]、`Boy01_Mouth_Geo` [`Boy01_Mouth_MAT2`]、`Boy01_Brows_Geo` [`Boy01_Brows_MAT2`]、**メガネメッシュ／マテリアルは非搭載**）。
  - 屋外・二輪乗車中の雨天で `playerWetness` が `0 → 1` へ上昇し、晴・曇・霧／屋根下（駅キャノピー・バスシェルター 2 基・ガソリンスタンド屋根・公園東屋 2 基）／四輪車内で滑らかに `1 → 0` へ乾燥。
  - `Boy01_Body_MAT1` へバインドポーズ座標基準の `onBeforeCompile` 部位別濡れシェーダ（追加 0 DC・追加テクスチャ 0）を適用：髪（暗化×0.70・`roughness -> 0.17` 鋭い濡れ艶）、顔/肌（血色維持×0.95・`roughness -> 0.28` 潤い艶）、服/パーカー/ズボン（水分吸収暗化×0.76・`roughness -> 0.42`）、靴（跳ね濡れ×0.74・`roughness -> 0.25`）に加え、`Boy01_Eyes_MAT2` / `Boy01_Brows_MAT2` の濡れ光沢を連動。メガネ非搭載のため、濡れた髪先・肩口から滴る極小水滴パーティクル（28 粒固定プール `THREE.Points`・共有 64px テクスチャ・乾燥時 0 DC / 濡れ時 +1 DC）を併設。乾燥時はキャッシュした元 PBR 質感へ完全復元。
- **3. 地面のリアルな水たまり（`src/world/rainPuddles.ts` / `src/audio/soundManager.ts`）**:
  - **水素材選定**: 既存 GLB（`aqua_park.glb` / `ocean_wave.glb`）は不適合、Poly Haven API は VM 内ネットワーク制限で到達不可を確認。既存 `5-F1` 噴水で実績済みの 512px 完全シームレス手続き型水法線（`createSeamlessWaterNormalTexture`）と 64px 水滴（`createWaterDropletParticleTexture`）を再利用し、512px 4 種有機的シルエットアトラス（多調波極座標＋2D ノイズ・柔らかエッジフェード＆湿り滲み縁）＋GPU 2 層同心雨粒波紋シェーダで実写志向の鏡面反射を実現。
  - **配置（計 36 箇所 / 1 DC `InstancedMesh`）**: 内側コア車道 10・内側歩道脇 6・外周道路 6・駅前ロータリー広場＆車道 5・さくら中央公園遊歩道 4・東側日本商店街 3・西側新都心大通り 2。既存マンホール 30 箇所・噴水・ロータリー島・屋根下との非干渉を Node 22 自動チェックで全件確認済み。`polygonOffset`＋路面/白線間 Y 階層配置で Z ファイティングを防止。
  - **雨連動＆水しぶき＋水音**: 雨開始で中央から有機的に広がり、止むと波紋が静まって鏡面化しつつ縁からゆっくり蒸発（乾燥時 `visible = false` / 0 DC）。足元歩行・ダッシュ・ジャンプ着地および車・バイク・自転車のタイヤ通過時に 160 粒固定バッファ水しぶき（`THREE.Points` 1 DC）と手続き型 Web Audio 水はね音（`playFootPuddleSplash`「ピチャッ」 / `playTirePuddleSplash`「シャーッ」）を連動。
- **性能**: ドローコール増減 **乾燥時 +0 DC / 雨天最大 +7 DC**（傘 2 + カッパ 2 + 水滴 1 + 水たまり 1 + 水しぶき 1）、追加 `castShadow` **0**、追加コライダー **0**、追加 VRAM 概算 **ベース約 2.27 MB / ミップマップ込み約 3.02 MB**（512px 水たまりマスク 1.33MB + 512px 水法線 1.33MB + 256px 傘布 0.33MB + 64px 共有水滴 0.02MB）。
- **検証ランク**: 状態B（Node 22 自動数理・比率・マンホール/噴水/屋根クリアランス検証およびリモート GitHub Actions `tsc`/`vite build`・Pages デプロイ検証対象／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-FIX4b（住宅敷地内の接地・階段すり抜け＆ポール間通行不可の根本修正）
- **コミットID**: `066604d`（`066604d326ac5387c983704f51109664d3514c39`） / **GitHub Actions Run ID**: `46655610966`（`build` = `success`, `deploy` = `success`）
- **変更ファイル**: `src/world/collisionWorld.ts`、`src/world/cityLayout.ts`、`src/world/cityBuilder.ts`、`src/player/playerController.ts`、`src/vehicle/vehicleController.ts`、`src/world/plazaParkStructures.ts`、`src/world/japaneseProps.ts`、`src/world/eastJapanStreet.ts`、`src/world/westNewTown.ts`、`src/world/g2GlbEnhancements.ts`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`
- **1. 住宅・店舗敷地内の埋まり＆外階段すり抜け修正（軽量 OBB 歩行可能サーフェス＆線形スロープ方式）**:
  - `CollisionWorld` に軽量な有向矩形床・線形スロープ管理（`upsertWalkableSurface` / `removeWalkableSurface`、`forVehicle` フィルタ）および `ObbCollider.vehicleOnly`（徒歩・カメラは透過、車両のみ侵入ブロック）を追加。毎フレームのメッシュ `Raycaster` を一切使わず、ロード時実測座標から O(1) 近傍評価で接地高さを算出。
  - 街区配置済み全 6 種（20 棟）の建物 GLB を頂点・三角形レベルで全数監査し、敷地床・芝生・玄関ポーチ・外階段が基準地面より高い **4 GLB（計 12 棟・計 36 サーフェス＝水平床 26＋スロープ/階段 10）** へ実測サーフェスを登録：
    - `tokyo_japanese_house__casa_japonesa_low_poly`（2 棟：`ne_tokyo_house_1`, `se_tokyo_house`）: **計 20 サーフェス**（1 棟あたり水平床 5＋階段/傾斜スロープ 5：`driveway_ramp` 0.126〜0.364m、`front_stairs_x` 0.167〜0.851m、`front_terrace` 0.851m、`porch_stairs_z` 0.851〜1.307m、`front_porch` 1.307m、`garden_lawn` 0.787m、`east_side_step` 0.787〜1.017m、`rear_stairs_west` 0.353〜1.341m、`rear_porch` 1.341m、`rear_stairs_east` 1.341〜0.787m）。併せて玄関ドア `Puerta` 前アルコーブを開放する L 字建物 OBB・前面花壇 `Maceta` OBB・車両専用階段進入ガード（`vehicleOnly: true` 2 箇所/棟）を整備。
    - `buster_brown_shoe_store`（2 棟：`sw_shoe_store`, `ext_sw_shoe_store`）: **計 8 サーフェス**（1 棟あたり水平床 4：駐車場舗装 0.140m/0.020m、正面看板芝生アイランド・東西芝生帯 0.368m/0.185m［駐車場比 +0.228m/+0.165m］）。
    - `japanese_house`（6 棟：`ne_japanese_house_1/2`, `sw/se_japanese_house`, `ext_w/e_north_house`）: **計 6 サーフェス**（1 棟あたり水平床 1：敷地土台スラブ `Object_8` +0.076〜0.078m［0.196m / 0.078m］）。
    - `japanese_restaurant_inakaya`（2 棟：`nw_inakaya_restaurant`, `ext_nw_inakaya`）: **計 2 サーフェス**（1 棟あたり水平床 1：周囲敷地石畳エプロン +0.166m［0.286m / 0.166m］）。
    - （監査確認済み・追加不要：`dae_final_assignment_milestone_house` 4 棟・`psx_japanese_house` 4 棟は建物コア外に高床・外階段なし）。
  - `PlayerController` の下り段差吸着 `STEP_OFFSET` を `0.24m -> 0.36m` へ調整し、45° 級外階段のダッシュ下り（バフ時含む）でも落下遷移のガタつきが出ないよう整合。`VehicleController` の車体/オイル/爆発接地に `{ forVehicle: true }` を適用し、車両が誤って住宅階段・高床ポーチへ吸い付いたりスタックしたりするリスクを防止。
- **2. ポールとポールの間の通行不可修正（個別支柱 OBB 分割＆過大径適正化）**:
  - **駅前ロータリー広場ボラード列（20 本：`src/world/plazaParkStructures.ts`）**: 4 円弧 8 本の横長 OBB 壁（`plaza_bollard_arc_*`、長さ約 8.4m）を廃止し、実寸ベースフランジ径（0.244m）準拠の個別コライダー **20 基（`plaza_bollard_0..19`、`0.26m × 0.26m` / 半径 0.13m）** へ分割（隣接ポール中心間隔 4.195m・有効通過幅 **3.935m**、徒歩直径 0.76m で全 16 隙間を余裕通過）。
  - **店舗 2 本脚ファサード看板（4 基・脚柱計 8 本：`src/world/japaneseProps.ts`）**: 地上空間を丸ごと塞いでいた幅 4.4m の横長壁 OBB 4 基を廃止し、左右脚柱の実位置（`lx = ±2.0m`）に合わせた個別コライダー **8 基（`${id}_leg_l/r`、`0.30m × 0.30m` / 半径 0.15m）** へ分割（有効通過幅 **3.70m**、上部看板下端 Y=2.93m の下を徒歩通過可能）。
  - **過大径の単体支柱 OBB 適正化（計 39 基）**: 東側接続街灯 2 基（`eastJapanStreet.ts`: `0.52m -> 0.28m`）・西側新都心信号/大通り街灯柱 33 基（`westNewTown.ts`: `0.56m -> 0.36m`）・G2 大型ダブル街灯 4 基（`g2GlbEnhancements.ts`: `0.70m -> 0.38m`）を実寸径へ引き締め。
  - 横バーが存在する連続 W 型ガードレール（131 ラン）・さくら中央公園外周柵（8 区間・4 方向 8m 出入口開放）は従来通り通り抜け不可を維持。
- **性能**: ドローコール増減 **0 DC**、`castShadow` 追加 **0**、追加テクスチャ/VRAM **0 MB**、ローカル Node 22 自動数学/衝突検証（全 36 サーフェス・全 16 ボラード隙間・ファサード脚間・車両階段ブロック）全件パス。
- **検証ランク**: 状態B（Node 22 自動衝突/高さテストおよびリモート GitHub Actions `tsc`/`vite build`・Pages デプロイ検証済み／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-FIX4a（夜間ビジュアル不具合［ビル全体黄色発光・四角い星］＆地面のぼやけた緑箇所の根本修正）
- **変更ファイル**: `src/world/sharedPbrTextures.ts`、`src/world/g2GlbEnhancements.ts`、`src/world/eastJapanStreet.ts`、`src/world/cityBuilder.ts`、`src/world/westNewTown.ts`、`src/world/timeOfDay.ts`、`src/world/expandedWorld.ts`、`src/world/vegetationSystem.ts`、`src/engine/scene.ts`、`GEMINI.md`、`docs/PROGRESS.md`、`docs/ASSET_MANIFEST.json`
- **1. 夜間ビル群の外壁全体黄色発光の修正**:
  - **原因**: (a) 遠景スカイライン（`g2GlbEnhancements.ts`）の `facade`/`night`/`empty` マテリアルが `emissiveMap` なしで一様に `SKYLINE_NIGHT_GLOW` 発光していた、(b) 東側日本商店街（`eastJapanStreet.ts`）の `Building_01/04/05/07/12`/`Old_Building` が `mat.emissiveMap = mat.map`（明るい外壁込みBaseColor）を使用していた、(c) 既存市街地（`cityBuilder.ts`）で `WindowFrame_01_tex`/`Ventana` 等の窓枠まで `WINDOW_MATERIAL_PATTERN` に一致していた、(d) 西側新都心（`westNewTown.ts`）の `*1GLOW` 強度（1.38〜1.58）がやや過飽和だった。
  - **修正**: `src/world/sharedPbrTextures.ts` へ 512×512 共有窓専用エミッシブマスク（`buildingWindowEmissiveMap`：外壁完全黒・窓のみ温白/淡黄/淡青白/消灯ランダム＆室内グラデーション）を新設し、遠景スカイラインおよび東側商店街建物へ適用（`empty` は完全無発光化）。`cityBuilder.ts` は窓枠除外パターンを追加してガラスのみ発光、`westNewTown.ts` は `*1GLOW` 夜間強度を 0.96〜1.18 へ適正化。昼間外観・5-G4a PBR質感は完全保護。
- **2. 夜空の四角い星の修正**:
  - **原因**: `src/world/timeOfDay.ts` の `SKY_FRAGMENT_SHADER` 内で `floor(dir.xz / (dir.y + 0.35) * 95.0)` と `step(0.994, n)` による格子セル単位の描画を行っていたため、すべての星が四角いブロックとして描画されていた。
  - **修正**: シェーダ内の四角格子星を削除し、64×64 放射状ソフト円形グラデーション＋中心輝点 `CanvasTexture`（約21KB VRAM）を用いた `THREE.Points`（540星・`PointsMaterial`・`transparent: true`・`depthWrite: false`・`alphaTest: 0.02`・`AdditiveBlending`・`vertexColors: true`）を `skyDome` 配下へ追加。純白・淡青白・微暖色の色温度差とべき乗等級輝度差・地平フェードを実装（昼/曇天/雨/霧は非表示 0 DC・晴天夜間のみ +1 DC）。
- **3. 地面のぼやけた緑色の正体不明箇所の修正**:
  - **原因**: `src/world/expandedWorld.ts` の外周基礎地面 `outskirtsMesh`（360m×360m, Y=-0.018）において、`createOutskirtsGroundTexture()` の低周波 `mossTint = samplePeriodicNoise(u, v, 4, 4, 1327)` が緑味の帯ムラを描画しており、さらに UV 12×12 × `repeat(2,2)` で 1 タイル 15m×15m まで引き伸ばされていたため、市街地外周・公園周辺・幹線道路脇の随所に約 4m 四方のぼやけた緑斑点が広がっていた。
  - **修正**: `createOutskirtsGroundTexture()` から `mossTint` を完全廃止し、周囲のアスファルト・歩道・拡張スカートと自然に馴染むニュートラルな風化コンクリート＋細粒砕石テクスチャ（512px）へ刷新。UV を 20×20 × `repeat(3,3)`（1タイル 6m×6m、解像度密度 2.5倍）へ引き締めてぼやけを根本解消。あわせて `vegetationSystem.ts` の草 GLB マテリアル `alphaTest` を `0.42`・`roughness >= 0.86`・`metalness = 0.0` へ引き締め。
- **性能**: ドローコール増減 **昼・曇天 0 DC / 晴天夜間のみ +1 DC（星空 `Points`）**、`castShadow` 追加 **0**、コライダー変更 **0**、追加 VRAM 正味 **ベース 約 1.02 MB / ミップマップ込み 約 1.35 MB**（共有 512px 窓エミッシブ 1.33MB ＋ 64px 星 0.02MB）。
- **検証ランク**: 状態B（ローカル `tsc`/`vite build` およびリモート GitHub Actions CI ビルド・Pages デプロイ検証済み／状態C・D 画面目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-G4e（日本らしい生活感小物＆商店街提灯の和紙化）
- **新規**: `src/world/livingStreetProps.ts`（512px共有アトラス＋室外機・リサイクルボックス・公園見切り縁石 3 DC 統合）／**変更**: `src/world/eastJapanStreet.ts`（商店街提灯18基の和紙＋上下口金 `LatheGeometry` 化）、`src/engine/scene.ts`（生成・`cityBuilder` 実測フットプリント同期・天候濡れ登録・`dispose` 統合）
- **1. エアコン室外機（28台 / 1 DC `InstancedMesh`）**: 512px共有アトラス（ファン網目グリル・羽根奥行き・ルーバー・銘板・軽度汚れ）＋5-G4c共有金属PBR＋プラロック架台＆ファン枠リング。既存住宅・店舗 GLB 20棟の側面/裏面壁際へ密着配置し、`onAssetPlaced` 実測フットプリントへ自動同期（歩道非干渉・コライダー追加0）
- **2. 自販機横リサイクルボックス（13基 / 1 DC `InstancedMesh`）**: 512px共有アトラス共用＋2穴投入口（青PET/緑あきかん）立体ベゼル＆上部雨除けフード。内側ペア自販機3基＋共有GLB単体自販機10基の真横へ密着配置（自販機購入バフ範囲・歩道動線完全維持・コライダー追加0）
- **3. さくら中央公園 遊歩道の石材見切り縁石（32区間・236ブロック・延べ475m / 1 DC `InstancedMesh`）**: 5-G4a 共有石材 PBR（`curbColorMap`＋`archConcreteNormalMap`＋`groundSurfaceRoughnessMap`、追加VRAM 0MB）を再利用した上部面取り付き低背縁石（底面 Y=0.004 / 天端 Y=0.056 / `polygonOffset -1/-1`）。`WeatherController` 雨天濡れ連動、コライダー追加0
- **4. 東側「日本商店街」和紙提灯（18基＝赤10＋温白8 / 既存 2 DC `InstancedMesh` 維持、増減 0 DC）**: 引き伸ばし球体を廃止し、上下黒口金＋7段蛇腹リブの `LatheGeometry` ＆ 256×256 和紙 `CanvasTexture`（筆文字・竹ひご影・和紙透けムラ・上下黒口金を `map`＋`emissiveMap` 共用）へ刷新。`setNightFactor` 夜間発光＆ハロー完全維持
- **性能**: 合計追加 **+3 DC**、`castShadow` 追加 **0**、コライダー追加 **0**、追加 VRAM 正味 **ベース 1.25 MB / ミップマップ込み約 1.67 MB**（2MB 以内）
- **検証ランク**: 状態B（リモートCIビルド検証対象／状態C・D目視および状態E iPad Air 第5世代実機は未検証）

### 作業ID: 5-G4d（駅前ロータリー＆さくら中央公園 主要構造物6種のリアル化）
- **新規**: `src/world/plazaParkStructures.ts`（共有マテリアル・6ビルダー・手続き型テクスチャ）／**変更**: `src/world/expandedWorld.ts`（旧プロシージャル実装を新ビルダー呼び出しへ置換、夜間連動係数調整）
- **1. 中央駅エントランスキャノピー**: 512px コンコース奥行き＋ガラス反射 `map`、256×128 `roughnessMap`／夜間 `emissiveMap`（室内照明・改札・案内サイン）、石材/アルミへ共有法線・粗さ、庇裏リブ・自動ドア枠/サッシ・柱ベースプレート・512×128 日本語駅名サイン（19→6 DC）
- **2. 時計塔**: `LatheGeometry` 段差石材台座・モールディング柱身・装飾枠、共有石材/金属 PBR、夜間微発光文字盤（emissive 0.04＋夜係数×0.72）（8→4 DC）
- **3. バスシェルター2基**: 512px 時刻表/路線図アトラス、フレーム・屋根トリム、共有金属 PBR、`InstancedMesh`（12→4 DC）
- **4. グローブ灯14基**: `LatheGeometry` 装飾ベース＋傘付きクラシカル灯具、`InstancedMesh`＋既存夜間ハロー維持（2→2 DC）
- **5. 公園外周柵8区間**: 基礎コンクリート帯・支柱キャップ・軽量縦格子・塗装金属 PBR（2→3 DC）
- **6. ボラード20本**: 丸頭 `LatheGeometry`＋256×512 ヘアライン金属＆反射帯、`InstancedMesh`（1→1 DC）
- **性能**: 合計 44→20 DC（−24）、`castShadow` 追加 0、コライダー追加 0（既存 OBB の ID・寸法・座標・動線は不変）、追加 VRAM 正味 約2.8MB（mipmap 込み）
- **検証ランク**: 状態B（GitHub Actions 上で `tsc`＋`vite build` 成功、Run `46253105576`・Pages デプロイ成功）。状態C/D（ゲーム内描画・夜間連動の目視）および状態E（iPad Air 第5世代実機）は未検証
- **コミット**: `fa79ec3`

### 作業ID: 5-G4c（道路インフラ刷新：街灯・信号機・ガードレール・道路標識・店舗看板）
- **実施日**: 2026-11-29
- **コミットID**: `d634cdb`（`d634cdb13bad4a9c0669d441ab7f3c88093f7cce`）
- **GitHub Actions Run ID**: `46250705798`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（共有512px金属/ガードレールPBR生成・全5インフラの実形状化＆`InstancedMesh` バッチ統合・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・昼夜/信号サイクル/衝突挙動の実視覚確認＝状態D・iPad Air 第5世代実機検証＝状態Eは未実施）

#### 実装内容
1. **共通「亜鉛メッキ鋼・塗装金属」512px PBR ＆ W型ガードレール PBR テクスチャセット新設（`src/world/sharedPbrTextures.ts`）**:
   - `galvanizedMetalNormalMap`（512×512 RGBA8 `CanvasTexture`, `+Mip` 約 `1.333 MB`：多結晶亜鉛スパングル粒・圧延縦筋・焼付塗装肌・足元ウェザリング）と `galvanizedMetalRoughnessMap`（512×512 WebGL2 `RG8`, `+Mip` 約 `0.667 MB`：結晶光沢差・塗装ムラ・足元くすみ）を新設し、街灯・信号支柱/灯器・ガードレール支柱・道路標識ポール/アルミ裏面・店舗看板フレームへ横断展開。
   - `guardrailWaveColorMap`（512×128 RGBA8, `+Mip` 約 `0.333 MB`）・`guardrailWaveNormalMap`（512×64 RGBA8, `+Mip` 約 `0.167 MB`）・`guardrailWaveRoughnessMap`（512×64 `RG8`, `+Mip` 約 `0.083 MB`）を新設し、2m継手重ね線・4本ボルト頭・W型谷陰影・下部路面跳ね汚れを全エリアのガードレールで共有。
2. **日本式 W 型波型ガードレール＆丸み袖ビーム化（`src/world/infraGeometry.ts`, `src/world/japaneseProps.ts`, `src/world/westNewTown.ts`, `src/world/eastJapanStreet.ts`）**:
   - 単色直方体ビームを 9 ステーション W 型押出プロファイル（36 Tris）＋ `InstancedBufferAttribute('aBeamLen')` による 2.0m 継手物理タイリング＋開放端の丸み袖ビーム（カーブ連続部は自動除外）＋ドームキャップ＆根元カラー付き亜鉛メッキ鋼管支柱＋円盤型アンバーデリネーターへ刷新。
   - 内側市街地・外周ループ 127 ラン＋西新都心接続 2 ラン（傾斜接地維持）＋東商店街接続 2 ラン＝計 **131 ラン** を各エリア `InstancedMesh` 4 DC 化（**43 DC → 12 DC / -31 DC**）。既存の低め OBB コライダー（高さ 0.82〜0.85m）・車両衝突判定を完全保護。
3. **交差点信号機（4基・12灯器）の高精細化＆バッチ化（`src/traffic/trafficLights.ts`）**:
   - 支柱＋アンカーフランジ＋アーム＋斜材ブレース・制御箱・灯器ボディ・庇へ共有512px金属 PBR を適用し、92 個の個別メッシュを `InstancedMesh` 統合（**92 DC → 19 DC / -73 DC**）。
   - 車両用灯火 12 レンズへ六角格子 **LED ドット網目テクスチャ**（128×128）、歩行者用灯火 16 パネルへ正立角型の **赤（直立・止まれ）／青（歩行・進め）LED 人型ピクトグラム**（各 128×128）を適用し、アーム下部 4 基すべてへ日本式 **「さくら中央交差点 / Sakura Chuo」交差点名プレート**（256×64・取付ブラケット付き）を追加。
   - 信号サイクル（青15s→黄3s→全赤1.5s）・歩行者点滅・AI交通停止・支柱 OBB 4基・夜間ハロー演出は完全不変。
4. **街灯（計38基）の質感刷新＆ 4 DC 一元統合（`src/world/streetLights.ts`, `src/world/westNewTown.ts`, `src/world/eastJapanStreet.ts`）**:
   - 支柱＋八角アンカーフランジ＆4本ボルト＋根巻きカバー＋点検蓋＋テーパーアーム＋ガセットを 1 ジオメトリ結合し、ヒートシンクフィン付き薄型 LED コブラヘッド灯具と下面 **LED スリット配列テクスチャ**（256×64）＋共有512px亜鉛メッキ鋼 PBR を適用。
   - 東西接続アプローチ街灯 4 基（西新都心接続 2 基・東商店街接続 2 基）は狭幅歩道への両腕干渉と単一マテリアル発光問題を避け、既存ダブル街灯 GLB 4 基を温存したまま単腕 34 基と同じ `StreetLightSystem` 統合 `InstancedMesh`（計 **38 基 / 4 DC**）へ統合（**20 DC → 4 DC / -16 DC**、重複 128px 発光テクスチャ 2 枚削減、既存 OBB・`5-G4b` AO 34 基を完全保護）。
5. **道路標識（32基）の実形状シルエット化＆店舗看板（10基）枠 PBR 強化（`src/world/japaneseProps.ts`）**:
   - 道路標識 32 基を実在シルエットへ分離：**「止まれ / STOP」4基＝角丸逆三角形板**、**「速度40 / 60」8基＝円形板**、**「横断歩道」4基＝角丸正方形板**、**「カーブシェブロン」16基＝角丸横長矩形板**。全形状へ裏面アルミ押出板＋補強リブ＋Uボルト支柱クランプ金具＋共有512px金属 PBR を付与し、形状別 `InstancedMesh` 化（**65 DC → 10 DC / -55 DC**、シェブロン夜間反射発光・OBB 32基維持）。
   - 店舗看板 10 基（袖看板 6 基＋ファサード看板 4 基）の支柱・脚・筐体へ根元フランジ・取付ブラケット・雨除け庇リップと共有512px金属 PBR・盤面端ウェザリングを適用し `InstancedMesh` 化（**44 DC → 11 DC / -33 DC**、夜間発光・ハロー・OBB・AO アンカー完全維持）。

#### パフォーマンス・VRAM 集計
- **ドローコール増減（静的道路インフラ合計）**: **264 DC → 56 DC（正味 -208 DC 削減）**
  - ガードレール（131 ラン）: `43 DC → 12 DC`（`-31 DC`）
  - 交差点信号機（4 基・12 灯器）: `92 DC → 19 DC`（`-73 DC`）
  - 街灯（計 38 基統合）: `20 DC → 4 DC`（`-16 DC`）
  - 道路標識（32 基・4 形状）: `65 DC → 10 DC`（`-55 DC`）
  - 店舗看板（10 基）: `44 DC → 11 DC`（`-33 DC`）
- **追加 `castShadow` 数**: **0** / **追加コライダー数**: **0**（既存 OBB 全件維持）
- **追加 VRAM 概算**:
  - 新規生成 10 テクスチャ小計: ベース `2.250 MB` / ミップマップ込み `3.000 MB`
  - 接続街灯統合に伴う重複 128px グローテクスチャ 2 枚削減: ベース `-0.125 MB` / ミップマップ込み `-0.167 MB`
  - **正味追加 VRAM**: ベース **約 2.13 MB** / ミップマップ込み **約 2.83 MB**（3MB 目安以内）

#### 変更ファイル一覧
- `src/world/sharedPbrTextures.ts`（512px 共有亜鉛メッキ鋼/塗装金属 PBR 2種＋512px W型波型ガードレール PBR 3種を追加）
- `src/world/infraGeometry.ts`（新規作成：`mergeSimpleGeometries`・共有金属PBR適用・W型波型押出ビーム＆丸み袖ビーム＆キャップ付支柱＆デリネーター `InstancedMesh` 共通ビルダー）
- `src/traffic/trafficLights.ts`（信号機4基12灯器の共有金属PBR・車両LEDドット網目・歩行者赤/青人型ピクトグラム・「さくら中央交差点」プレート・`InstancedMesh` 19 DC 化）
- `src/world/streetLights.ts`（全38街灯の4 DC `InstancedMesh` 一元統合・共有金属PBR・根元アンカーフランジ＆ボルト・ヒートシンクLED灯具・256×64 LEDスリットテクスチャ）
- `src/world/japaneseProps.ts`（ガードレール127ランW型刷新・道路標識32基の逆三角/円形/角丸矩形シルエット＆裏面アルミUボルト金具＆10 DC 化・店舗看板10基の枠PBR＆庇/フランジ＆11 DC 化）
- `src/world/westNewTown.ts`（西接続アプローチガードレール2ランのW型 `InstancedMesh` 4 DC 化・西接続街灯2基の描画を `StreetLightSystem` へ統合しつつ既存OBB保護）
- `src/world/eastJapanStreet.ts`（東接続アプローチガードレール2ランのW型 `InstancedMesh` 4 DC 化・東接続街灯2基の描画を `StreetLightSystem` へ統合しつつ既存OBB保護）
- `src/engine/scene.ts`（`sharedPbr` 初期化を信号機・街灯生成前へ移動し、`TrafficLightController`・`StreetLightSystem`・`buildJapaneseStreetProps` へ供給）
- `GEMINI.md`（セクション 4 へ PHASE 5-G4c 道路インフラ PBR ＆ シルエット最適化基準を追記）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.19.0`, `taskId: 5-G4c`, `roadInfra5G4c` サマリ追記）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-G4b（ベイク接地影［AOデカール］＆路面・歩道ディテール［L字側溝・マンホール・点字ブロック］）
- **実施日**: 2026-11-29
- **コミットID**: `ea43510`（`ea43510d43646a76a2297e040dcfe31038e67d0a`）
- **GitHub Actions Run ID**: `46248529773`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（手続き型テクスチャ生成・`InstancedMesh` 5バッチ実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・カメラ移動/昼夜/天候切替時の実視覚確認＝状態D・iPad Air 第5世代実機検証＝状態Eは未実施）

#### 実装内容
1. **ベイク接地影（AOデカール）の `InstancedMesh` 一括配置（2 DC / 計 162 基 / `castShadow = false` / コライダー 0）**:
   - 128px ソフト角丸矩形透過テクスチャ（`aoRectInst`: **54 基**）＋ 128px ソフト放射透過テクスチャ（`aoRadialInst`: **108 基**）を `MeshBasicMaterial`（`depthWrite: false`, `transparent: true`, `fog: true`, `polygonOffsetFactor: -1`, `polygonOffsetUnits: -1`）で描画し、雨天・夕方反射による白浮きを構造的に防止。
   - **角丸矩形 AO（54 基）**: 既存市街地＋外周建物 GLB 20棟（`cityBuilder.ts` の `onAssetPlaced` コールバックでロード完了後に実測コアフットプリントへ自動精密同期）・自販機 13基（内側ペア3基＋共有GLB 10基）・公園/駅前ベンチ 14脚（中央広場 Y=0.023 / 芝生 Y=0.013 / 駅前広場 Y=0.008）・公園遊具/東屋 4基・中央駅エントランスコンコース＆東側バスシェルター 2基。
   - **放射 AO（108 基）**: 街灯 34基・中央交差点信号支柱 4基・道路標識 32基（主要標識 16基＋シェブロン 16基）・店舗看板ポール 14本・公園/駅前グローブ灯 14基・G2大型ダブル街灯 4基・中央駅キャノピー支柱 5本・公園噴水ベース 1基。
   - `setLightingState(nightFactor, rainAmount)` により昼・夕・夜および雨天に合わせて透過度を滑らかに減衰し、黒潰れ・白浮きを防止。
2. **車道⇔歩道境界の「L字側溝＋グレーチング帯」（1 DC / 340 基 / `castShadow = false` / コライダー 0）**:
   - 512×128 共有コンクリート L 字側溝（1m プレキャスト目地・定期金属グレーチング・縁石際の薄暗がり帯・車道端タール馴染み）＋ 256×64 RG8 粗さマップ＋ `5-G4a` 共有512px法線マップ（追加 VRAM 0）を 6m モジュールで `InstancedMesh` バッチ配置。
   - 内側 4 街区（`±11.2..±79.8m`, `Y=0.005`・白線 `0.012` の下）・拡張幹線 N/W/E アーム（`±80.2..±120.8m`, `Y=0.011`・白線 `0.018` の下）・外周直線区間（`±92m` 範囲, `Y=0.011`）へ配置し、横断歩道・交差点隅切り・東西接続道路・公園入口・ガソリンスタンド出入口を厳密除外。`WeatherController` 雨天濡れ連動。
3. **路面の日本式鋳鉄マンホール（1 DC / 30 箇所 / `castShadow = false` / コライダー 0）**:
   - 256×256 共有鋳鉄アルベド＋ 256×256 法線マップ＋ 128×128 RG8 粗さマップ（外枠リング・蓋溝・鍵穴・同心リブ・日本式幾何学滑り止め模様）を `CircleGeometry(0.40, 20)` の不透明 `InstancedMesh` で配置（内側車道 12箇所 `Y=0.007`・拡張幹線 6箇所 `Y=0.013`・外周道路 8箇所 `Y=0.013`・駅前ロータリー 4箇所 `Y=0.016`）。`WeatherController` 雨天濡れ連動。
4. **横断歩道前・駅前広場の黄色点字ブロック（1 DC / 282 基＝JIS 30cm ブロック 564 枚相当 / `castShadow = false` / コライダー 0）**:
   - 256×256 JIS T 9251 アトラス（左半分＝点状警告ブロック 5×5 ドーム / 右半分＝線状誘導ブロック 4本平行バー）＋ 256×256 法線マップ＋ 128×128 RG8 粗さマップを `InstancedBufferAttribute('aTactileHalf')` で 1 DC 切替描画（`polygonOffsetFactor: -2`, `polygonOffsetUnits: -2`）。
   - 中央交差点 4横断歩道＋4隅誘導リードイン（`Y=0.126`）・外周 T 字路 4箇所＋ロータリー北入口＋東西接続横断歩道（`Y=0.010`）・中央駅コンコース開口〜西プロムナード〜北広場プロムナード〜東側バスシェルター2基乗降口導線（`Y=0.010`、支柱・ベンチ・自転車・広場灯・ボラードと完全非干渉）へ配置（点状 110 基＋線状 172 基）。`WeatherController` 雨天濡れ連動。

#### パフォーマンス・VRAM 集計
- **合計追加ドローコール**: **5 DC**（上限 6 以下：AO角丸 1 + AO放射 1 + L字側溝 1 + マンホール 1 + 点字ブロック 1）
- **合計インスタンス数**: **814 基**（AO 162 + 側溝 340 + マンホール 30 + 点字ブロック 282）
- **追加 `castShadow` 数**: **0** / **追加コライダー数**: **0**
- **追加 VRAM 概算**: ベース **約 1.47 MB** / ミップマップ込み **約 1.96 MB**（上限 2.0 MB 以下）

#### 変更ファイル一覧
- `src/world/groundDetails.ts`（新規作成：AOデカール 2DC・L字側溝＋グレーチング 1DC・日本式マンホール 1DC・JIS黄色点字ブロック 1DC の手続き型テクスチャ＆`InstancedMesh` 統合システム）
- `src/world/cityBuilder.ts`（`PlacedAssetFootprint` 型と `onAssetPlaced` コールバック追加により GLB 建物・自販機のロード完了後実測フットプリントへ AO デカールを自動同期）
- `src/world/streetLights.ts`（`StreetLightPlacement` / `STREET_LIGHT_PLACEMENTS` をエクスポートし単一ソース共有）
- `src/world/expandedWorld.ts`（`ExpandedLampPlacement` / `EXPANDED_LAMP_PLACEMENTS` をエクスポートし単一ソース共有）
- `src/world/japaneseProps.ts`（`PropAoAnchorSpecs` / `getPropAoAnchors()` を追加し自販機10基・標識32基・看板ポール14本の座標を単一ソース共有）
- `src/engine/scene.ts`（`buildGroundDetails` の生成・`cityBuilder` フットプリント同期・`WeatherController` 濡れ登録・昼夜/雨天 `setLightingState` 連動・`dispose()` 統合）
- `GEMINI.md`（セクション 4 へ PHASE 5-G4b 接地影＆路面/歩道ディテール基準を追記）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.18.0`, `taskId: 5-G4b`, `groundDetails5G4b` サマリ追記）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-G4a（3エリア横断 PBR質感・反射・色調統一：道路標示・縁石・地面PBR含む）
- **実施日**: 2026-11-29
- **コミットID**: `efe3019`（`efe3019930b498b9dc64773805bd35a0319dbb18`）
- **GitHub Actions Run ID**: `46246515014`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（共有手続き型PBRテクスチャ生成・3エリアマテリアル正規化コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・天候/昼夜切替時の実視覚確認＝状態D・iPad Air 第5世代実機検証＝状態Eは未実施）

#### 実装内容
1. **3エリア共有軽量 PBR テクスチャパック新設（`src/world/sharedPbrTextures.ts`, `src/world/vegetationSystem.ts`, `src/engine/scene.ts`）**:
   - `vegetationSystem.ts` の `createNormalTextureFromHeight` をエクスポート再利用し、起動時に1回のみ生成して全エリアで共有・`scene.ts` `dispose()` で一括破棄する `SharedPbrTexturePack` を構築（各モジュールの `dispose()` では `isSharedPbrTexture` で二重破棄を防止）。
   - 生成テクスチャ内訳（すべて 256px〜512px、追加ドローコール **0**、追加 `castShadow` **0**）：
     - `archConcreteNormalMap`（512×512 RGBA8, `+Mip` 約 `1.333 MB`）
     - `groundSurfaceRoughnessMap`（512×512 WebGL2 `RG8`, `+Mip` 約 `0.667 MB`）
     - `curbColorMap`（512×128 RGBA8, `+Mip` 約 `0.333 MB`）
     - `roadMarkingMap`（256×256 RGBA8, `+Mip` 約 `0.333 MB`）
     - `roadMarkingRoughnessMap`（256×256 WebGL2 `RG8`, `+Mip` 約 `0.167 MB`）
   - **追加 VRAM 合計**: ミップマップ込み **約 2.83 MB**（ベース約 `2.125 MB`、3MB 目安以内）。
2. **東側「日本商店街」（`src/world/eastJapanStreet.ts` / `japan_street_opt.glb`）の金属度100%バグ修正**:
   - ロード時トラバースで `metallicRoughnessTexture`（`metalnessMap` / `roughnessMap`）を持たない非金属マテリアルに対し、`Street`（`metalness = 0.04, roughness = 0.82`）・`Leaves`（`metalness = 0.02, roughness = 0.78`）・`Building_01/05/07`（`metalness = 0.04, roughness = 0.84`）・`Old_Building`（`metalness = 0.03, roughness = 0.88`）・`wall_03/06/1/14`（`metalness = 0.03, roughness = 0.88`）および `envMapIntensity = 0.80〜0.86` へ正規化。
   - 正規化を `options.onRoadMaterialReady` / `options.onVegetationMaterialReady`（`WeatherController` 登録）より必ず前に実行し、雨天濡れ〜晴天復帰の基準値と夜間店舗発光・提灯・11街灯演出を完全維持。
3. **西側「新都心」（`src/world/westNewTown.ts` / `ccity_building_set_1_opt.glb`）のプラスチック光沢適正化**:
   - `*GLOW` 発光系・駐車車両 `elise` を除外した建物マテリアル（`Paramount`, `Clinic`, `Laundrymat`, `FillerBuildings1`, `Pawnshop`, `LMProjects`, `FishFactory`）を `roughness = 0.76〜0.86`, `metalness = 0.03〜0.06`, `envMapIntensity = 0.82` へ補正し、共有512px微細建築コンクリート/漆喰ノーマルマップを `normalScale = 0.28〜0.35` で適用。
   - `RoadsGround` を `roughness = 0.84, metalness = 0.04, normalScale = 0.26` へ正規化（`WeatherController` 登録前に完了）、`CityProps` を `roughness = 0.58, metalness = 0.26`、`Basketball` を `roughness = 0.80, metalness = 0.05` へ補正。
4. **既存市街地建物GLB群（`src/world/cityBuilder.ts`）の壁面ディテール＆3エリア色調統一**:
   - `category === 'buildings'` の GLB のうち、`normalMap` / `roughnessMap` を持たない非ガラス・非金属・非自発光壁面へ共有512px微細バンプ（`normalScale = 0.28`）を適用し、`roughness` 下限を `0.74`（植生系 `0.84`、仕様下限 `0.72` 以上）・`metalness <= 0.06`・`envMapIntensity = 0.78〜0.82`（既存マップ持ちも `0.75〜0.90` へ整調）に統一。
5. **道路標示の擦れペイント質感化 ＆ 縁石・公園遊歩道・駅前広場タイル・外周地面のPBR強化（`src/world/environment.ts`, `src/world/expandedWorld.ts`）**:
   - 全エリアの `whiteMat` / `yellowMat`（内側市街地・外周ループ・幹線延長・ロータリー・東西接続道路）へ共有256px熱溶着ペイント擦れテクスチャ＆粗さマップを適用（内側車線・外周ループのUVも幅方向 `U∈[0,1]`・長さ方向 2.2m 周期へ整え、引き伸ばし・貼付板感を解消）。
   - 内側4街区の `curbMaterial` に共有512px縁石コンクリートPBR（1m目地・下部雨垂れ汚れ・法線・粗さ）を適用（`sidewalkHeight = 0.12`・歩道上面UVは完全不変）。
   - `outskirtsMat`・`parkPathMat`・`plazaTileMat` の既存512pxアルベドへシームレス低周波ムラ＆鉱物ディテールを合成（VRAM増分0）し、共有512px法線/粗さマップと二重周波数UVで平坦さとタイリング感を軽減。

#### 変更ファイル一覧
- `src/world/sharedPbrTextures.ts`（新規作成：3エリア横断共有 PBR テクスチャパック・シームレス周期ノイズ・WebGL2 RG8 省VRAM粗さマップ）
- `src/world/vegetationSystem.ts`（`createNormalTextureFromHeight` / `createRoughnessTextureFromField` をエクスポート）
- `src/world/eastJapanStreet.ts`（`japan_street_opt.glb` 非金属マテリアルの金属度100%バグ修正・天候登録前正規化・接続道路標示の共有テクスチャ化・共有テクスチャ破棄ガード）
- `src/world/westNewTown.ts`（`ccity_building_set_1_opt.glb` 建物/路面/プロップのプラスチック光沢適正化・共有512px建築法線適用・天候登録前正規化・接続道路標示の共有テクスチャ化・共有テクスチャ破棄ガード）
- `src/world/cityBuilder.ts`（既存市街地建物GLBの非ガラス/非金属壁面へ共有512px法線適用・`roughness` 下限＆`envMapIntensity` 3エリア統一・共有テクスチャ破棄ガード）
- `src/world/environment.ts`（内側4街区 `curbMaterial` の512px縁石PBR化＆側面UV設定、`whiteMat`/`yellowMat` の共有256px擦れペイント化＆帯UV適正化）
- `src/world/expandedWorld.ts`（`whiteMat`/`yellowMat` の共有256px擦れペイント化＆外周ループ線UV適正化、`outskirtsMat`/`parkPathMat`/`plazaTileMat` の低周波ムラ合成＋共有512px法線/粗さ＆二重周波数UV）
- `src/engine/scene.ts`（`SharedPbrTexturePack` の一元生成・5ビルダーへの供給・`dispose()` 統合）
- `GEMINI.md`（セクション4へ PHASE 5-G4a 3エリア横断PBR＆共有テクスチャ基準を追記）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.17.0`, `taskId: 5-G4a`, `pbrUnification5G4a` サマリ追記）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-F2（動く犬・自然な歩行者・空の鳥＆夕方のカラス鳴き声・街歩き寄り道要素）
- **実施日**: 2026-11-28
- **コミットID**: `e2e196f`（`e2e196f57c4d761caddddb930283e59116efc506`）
- **GitHub Actions Run ID**: `46235518998`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（`dog.glb` 構造監査・標準PBR最適化 `dog_opt.glb` 生成・全機能コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・犬/鳥/歩行者/寄り道/夕方カラス音の実動作確認＝状態D・iPad Air 第5世代実機検証＝状態Eは未実施）

#### 実装内容
1. **動く犬（`dog_opt.glb`）＆「🐾 なでる」ふれあい機能（`public/assets/props/optimized/dog_opt.glb`, `src/world/dogSystem.ts`, `src/world/cityLayout.ts`）**:
   - **GLB構造監査＆標準PBR化**: 原本 `public/assets/props/dog.glb` は `0` ボーン・`0` アニメーションの単一メッシュ（29,624 Verts / 52,847 Tris）かつ Three.js `0.170.0` で非対応の `KHR_materials_pbrSpecularGlossiness` を `extensionsRequired` に含んでいたため、原本を無改変保持したまま標準 glTF 2.0 `pbrMetallicRoughness` へ変換・不要UV除去・`UINT16` 化・`Y = 0` 厳密接地・`+Z` 正面正規化した **`public/assets/props/optimized/dog_opt.glb`**（`3.22MB → 1.64MB` / `-49.0%`、`extensionsRequired: None`）を生成。
   - **GPU 頂点シェーダ骨格リグ＆自律AI**: `onBeforeCompile` による共有シェーダで 4 脚対角トロット歩幅＋膝曲げ＋足先リフト・尻尾のしなり振り・首/頭の左右/上下/首傾げ・お座り時の後躯沈み込み＆後脚畳み・呼吸モーション・喜び揺れ＆ホップを付与。静的置物 `prop_dog_ne` を廃止し、ジオメトリ＆テクスチャ共有の 3 匹（**ハチ**: 北東歩道、**モモ**: さくら中央公園、**コロ**: 駅前広場西プロムナード、`castShadow = false`、距離カリング `95m/140m`）を配置。散歩・立ち止まり匂い嗅ぎ・お座り休憩・車や急接近プレイヤー回避のステートマシンで自律行動。
   - **「🐾 なでる」インタラクション**: 徒歩で犬に近づくと「🐾 なでる」ボタンが出現。タップ（または `E`/`F`）で尻尾フリフリ＆ホップリアクション、Web Audio 合成の鳴き声（`playDogBark`）、1 ドローコール共有プール（28粒）の 3D ハートエフェクト、お礼ボーナス **`+¥100`**（個体ごと 25 秒クールダウン）が発生。ミニマップにもアンバー点表示。
2. **自然な街の歩行者NPC強化（`src/pedestrians/pedestrianRoutes.ts`, `src/pedestrians/pedestrianAgent.ts`, `src/pedestrians/pedestrianManager.ts`）**:
   - 既存 8 種の CC0 モデルキャッシュをそのまま再利用して公園散歩ルート（`ped_park_stroll`）＆駅前広場ルート（`ped_station_plaza`）を追加し、計 **10 人** へ拡充（追加 VRAM ゼロ、`castShadow = false`、距離カリング `105m/145m`）。
   - 横断歩道・赤信号待ちでの左右確認モーション、店舗前・公園ベンチ・自販機付近での立ち止まり（軽量共有スマホプロップを見ながらのスマホ閲覧／周囲眺め）、個体ごとの速度・歩幅ゆらぎ＆雨天時の小走り傾向、プレイヤー急接近・車/バイクのクラクション（`H`/タッチ📣）・自転車ベル・近接衝突/爆発時の驚き回避リアクションを実装。
3. **空を舞う鳥・公園/駅前ハト ＆ 時間帯連動の環境音（`src/world/wildlifeSystem.ts`, `src/audio/soundManager.ts`）**:
   - **空の鳥（16羽 / 1 InstancedMesh / 1 DC / `castShadow = false`）**: 市街地・さくら中央公園・駅前広場の上空 `20〜44m` を羽ばたき＋滑空リズム＋旋回バンクでゆったり周回（昼は明色、夕方は夕焼けに映えるカラス調シルエット、夜は高高度で4羽のみ静かに旋回）。
   - **公園＆駅前広場のハト（12羽 / 1 InstancedMesh / 1 DC / `castShadow = false`）**: さくら中央公園6羽＋駅前広場6羽が地面をついばみ・首振り歩行し、プレイヤーや車両の接近・クラクション・自転車ベル・衝突に反応して連鎖的に「バサバサッ」と上空へ飛び立ち（`playPigeonFlush`）、しばらく旋回してから戻ってくる演出を実装。
   - **時間帯連動 Web Audio 環境音（`updateAmbientWildlife`）**: 昼（DAY）は爽やかな小鳥のさえずり（公園付近で賑やか）、**夕方（SUNSET）は FM 変調＋2 フォルマント合成による「カー、カー」という夕暮れのカラスの鳴き声**（夕方切替直後約 1.6 秒で自然に鳴き出し以降ランダム間隔で再生）、夜（NIGHT）は静かな街の風音＋心地よい虫の声（スズムシ／コオロギ系トレモロ）を再生。iPad WebKit アンロック＆ミュートボタンと完全連動。
4. **街歩きの寄り道要素3点（`src/gameplay/streetLife.ts`, `src/gameplay/wallet.ts`, `src/player/playerController.ts`, `src/camera/thirdPersonCamera.ts`, `src/ui/*`）**:
   - **自販機ドリンク購入**: 街中の全 **13 基** のリアル GLB 自販機へ近づくと「🥤 買う（¥120）」ボタンが出現。購入音（硬貨→「ガコンッ！ゴロッ」→チャイム）とともに **30 秒間「徒歩・ダッシュ速度 1.28 倍（DASH UP）」** のバフと上部 HUD 残時間バーが付与される。
   - **ベンチ休憩＆街眺めモード**: 公園・駅前広場の全 **14 基** のリアル GLB ベンチへ近づくと「🪑 座る」ボタンが出現。着座モーションとともに環境ビデオ風のゆったりパンカメラ（`±38°` 緩やか周回・建物遮蔽対応）へ移行し、再タップ・`E`/`F`・ジャンプ・移動スティック／`WASD` 入力で即座に立ち上がり解除。
   - **フォトジェニックな景観スポット発見**: さくら中央公園の噴水・中央駅前ロータリー＆時計塔・赤いガソリンスタンド・居酒屋「田舎屋」横丁・BUSTER BROWN 店舗前・公園遊具＆あずまや・西側新都心ビジネス大通り・東側日本商店街の **8 スポット** を徒歩で訪れると「📍 発見！（+¥300）」の祝福チャイム＆通知＆所持金加算が発生（`localStorage` 永続化・ミニマップにピンク/エメラルドのひし形ピン表示）。

#### 変更ファイル一覧
- `public/assets/props/optimized/dog_opt.glb`（新規作成：標準PBR最適化犬GLB・1.64MB・`-49.0%`・`Y=0` 接地）
- `src/world/dogSystem.ts`（新規作成：犬3匹のGPU骨格シェーダ・自律AI・ハートパーティクルプール・なでる報酬＆ミニマップ連携）
- `src/world/wildlifeSystem.ts`（新規作成：空の鳥16羽 1DC・公園/駅前ハト12羽 1DC・飛び立ち演出・距離カリング）
- `src/gameplay/streetLife.ts`（新規作成：自販機13基ドリンクバフ・ベンチ14基着座管理・景観スポット8箇所発見永続化・統合プロンプト＆トースト管理）
- `src/world/cityLayout.ts`（静的置物 `prop_dog_ne` を撤去し `DogSystem` へ昇格）
- `src/pedestrians/pedestrianRoutes.ts` / `src/pedestrians/pedestrianAgent.ts` / `src/pedestrians/pedestrianManager.ts`（歩行者10人化・横断歩道左右確認・店舗/ベンチ/自販機立ち止まり＆スマホプロップ・個体差＆雨天速度・クラクション/急接近/事故驚き回避）
- `src/audio/soundManager.ts`（犬の鳴き声・ハト羽ばたき・自販機購入音・景観スポット発見音・車/バイククラクション・昼の小鳥/夕方のカラス/夜の虫の声スケジューラ追加）
- `src/gameplay/wallet.ts` / `src/gameplay/index.ts`（`addBonus` / `spend` 追加・`streetLife` エクスポート）
- `src/player/playerController.ts` / `src/camera/thirdPersonCamera.ts` / `src/input/inputManager.ts`（ドリンク速度倍率・ベンチ着座＆見回し・環境ビデオ風街眺めパンカメラ・街歩き＆クラクション入力追加）
- `src/engine/scene.ts`（犬・鳥/ハト・歩行者高度化・自販機/ベンチ/景観スポット・クラクション/ベル/衝突連動・時間帯環境音・ミニマップ連携を統合）
- `src/App.tsx` / `src/ui/TouchControls.tsx` / `src/ui/Minimap.tsx` / `src/ui/DebugHud.tsx` / `src/index.css`（街歩きコンテキストボタン・車/バイククラクションボタン・景観スポット＆ドリンクバフHUD・トースト＆ベンチ休憩バナー・ミニマップ犬＆スポットピン・Phase 5-F2 表記）
- `README.md`（`dog_opt.glb` の CC-BY-4.0 クレジット追記）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.16.0`, `taskId: 5-F2`, `livingCity5F2` サマリ追記）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-F1（自転車の運転可能化＋公園の噴水＆水面のリアル化）
- **実施日**: 2026-11-28
- **コミットID**: `27afde0`（`27afde0e75ec6ed4d467a628d58cb123d82f25b4`）
- **GitHub Actions Run ID**: `46220923674`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（自転車GLB前処理軽量化・4方向オフスクリーン視覚確認・既存水GLB構造監査・コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・自転車操作/ベル/噴水アニメーション＆水音確認＝状態D・iPad Air 第5世代実機検証＝状態Eは未実施）

#### 実装内容
1. **自転車GLBの事前最適化＆運転可能化・ダメージなし無敵仕様（`public/assets/vehicles/optimized/retro__bike_opt.glb`, `src/vehicle/*`, `src/player/playerController.ts`, `src/input/inputManager.ts`, `src/audio/soundManager.ts`, `src/engine/scene.ts`, `src/ui/*`）**:
   - **GLB前処理軽量化（原本 `public/assets/vehicles/retro__bike.glb` は無改変保持）**:
     - 原本に含まれていた 87m 級の草原ジオラマ丘・約100輪の野花・展開キックスタンド（約21.8万 Tris）を除去し、`EXT_mesh_gpu_instancing`（前カゴの編み板8本）を実ジオメトリへ展開、`meshoptimizer` で高品質 Decimate を実施。
     - **370,527 Tris / 361,525 Verts / 1,194,432 bytes（1.14 MB）→ 24,333 Tris（-93.4%）/ 14,832 Verts / 626,300 bytes（611.6 KB / -47.6%）**、Draco・GPU Instancing 拡張ともに完全除去、元パレットPNG 2枚（`128×4`, `< 0.01 MB` VRAM）を保持。
     - キックスタンド傾斜（`-4.0°`）および切れていた前輪角度（`-16.2°`）をヘッドチューブ軸基準で真っ直ぐ補正し、`+Z` 前方・実寸 **`0.561m(幅) × 1.138m(高) × 1.760m(長)`**・**`Y = 0.000m`** 厳密接地へ正規化。パーツを5ノード（`Bicycle_Frame_Body`, `Bicycle_Wheel_Rear`, `Bicycle_Wheel_Front`, `Bicycle_Steer_Assembly`, `Bicycle_Headlight_Glass`）へ分離。
   - **2箇所への配置＆既存「乗る」ボタンによる乗降・運転（全運転可能車両 4台 → 6台）**:
     - `veh_retro_bicycle_park`（さくら中央公園・噴水広場西側 `(46.8, -100.3)`, `rotationY = 1.382`）
     - `veh_retro_bicycle_station`（中央駅南口ロータリー広場西側 `(-25.8, 100.6)`, `rotationY = 0.377`）
     - すべて `castShadow = false`、ミニマップにミントグリーン（`#2dd4bf`）小型アイコンを表示。
   - **自転車専用の軽快挙動・無敵仕様・音響・UI**:
     - **ダメージ完全除外（`damageImmune: true`）**: 衝突HP減少・凹み変形・擦り傷生成・火花/白煙/黒煙/オイル漏れ・発火カウントダウン・爆発・リスポーン・警察の車両衝突手配および UI の車両耐久ゲージをすべて除外。障害物接触時は軽微なバンプ音＆安全スライドのみ。
     - **走行物理＆ビジュアル**: 最高速 **約 28.1 km/h**（`7.8 m/s`、足蹴りバック `5.8 km/h`）、小回り（最大舵角 `0.62 rad`・最小回転半径約 `1.5m`）、軽やかな車体バンク（最大 `0.24 rad` ≒ `13.7°`）、ヘッドチューブ軸（`(0, 0.77, 0.39)`）を起点としたフロントフォーク・ハンドル・前カゴ・ライト・前輪の一体ステア＋前後ホイールハブ回転、Mixamo 両脚ボーンによる加減速連動ペダリングアニメーション（ゼロアロケーション）、夜間ダイナモヘッドライト＆後部リフレクター。
     - **専用 Web Audio ＆ ベル UI**: 軽いタイヤ走行音＋ペダル加速時のチェーン回転音＋惰性走行時のフリーホイール「チキチキ」音＋リムブレーキ擦れ音に加え、真鍮ベル「チリンチリン♪」2打倍音合成（`playBicycleBell`）を実装。自転車乗車時は右下UIの走行モードボタンがワンタップ「ベル（BELL / H）」ボタンへ切り替わり、PC でも `H` / `B` キーで鳴らせる。
2. **既存水GLB監査 ＆ さくら中央公園の噴水・水面リアル化（`src/world/parkFountain.ts`, `src/world/expandedWorld.ts`, `src/audio/soundManager.ts`, `src/engine/scene.ts`）**:
   - **既存GLB構造監査**: `aqua_park.glb`（3.56MB / 72,983 Tris / `EXT_mesh_gpu_instancing`、64〜128px単色水色テクスチャ・法線マップ無し・円形噴水パーツ無し）および `ocean_wave.glb`（19.75MB / 77,803 Tris / 204m×204m暗色嵐海・容量過大）のいずれも噴水用途に不適合と判定し無理な流用を回避。
   - **多段石造噴水本体＆512px石質PBR**: 従来の低ポリ円柱噴水を廃止し、`LatheGeometry` による段差台座・縁モールディング付き大水盤・中空水槽・外周装飾ピラスター8基（`InstancedMesh`）・下段/上段スキャロップ石造ボウル・青銅風トップフィニアル＆外周ノズル8基へ刷新（全メッシュ `castShadow = false`、コライダー `5.6 × 5.6 × 2.85m`）。512px 乾石/濡れ石 PBR テクスチャ（color/normal/roughness 共有）と放射状水底モザイク石床を生成。
   - **リアルな水面・流水・水しぶき・夜間水中ライトアップ・距離減衰水音**:
     - 水面は `MeshPhysicalMaterial`（`ior: 1.333`, `clearcoat: 1.0`, `opacity: 0.72`, `envMapIntensity: 1.85`）に 2層反対方向 UV スクロールする 512px シームレス動的法線マップ（`normalMap` + `clearcoatNormalMap`）を適用し、空・環境マップの鏡面反射、水底モザイクの透け感、水底コースティクス揺らぎ、着水波紋リングを表現（雨天時は波紋速度・法線強度が連動増加）。
     - 中央水柱（脈動付き 1 DC）＋上段/中段越流＆外周アーチ計 **28本の放物線水流結合メッシュ（1 DC）** に白泡水流テクスチャを下向き UV スクロール。
     - **固定長 160 粒再利用プール**（`THREE.Points` / 64px 動的 `CanvasTexture` / 1 DC / ゼロアロケーション）による水しぶき・ミストパーティクル。
     - **昼夜切替連動の夜間水中ライトアップ**: 水中埋め込み LED 6基＋加算グロースプライト6基＋軽量 `PointLight` 1基（`0x3ad8ff`, `castShadow = false`）が夕方〜夜にかけて点灯し、水面と水柱を幻想的に照らす。
     - **噴水の水音（Web Audio 距離減衰）**: `SoundManager` に常設噴水環境音バス（LFO 変調ピンクノイズ流水＋高域ホワイトノイズしぶき）を追加し、噴水中心 `(55, -102)` からの距離（`34m → 3.2m`）に応じて滑らかに音量変化。

#### 変更ファイル一覧
- `public/assets/vehicles/optimized/retro__bike_opt.glb`（新規作成：自転車最適化GLB・24,333 Tris・611.6KB・`Y=0` 接地・5ノード分離）
- `src/world/parkFountain.ts`（新規作成：多段石造噴水・512px石質PBR・2層動的法線マップ水面・28本放物線流水・160粒水しぶきプール・夜間水中ライトアップ）
- `src/world/expandedWorld.ts`（さくら中央公園噴水を `buildParkFountain` へ差し替え、`update(dt, rainAmount)`・`setNightFactor`・`getFountainCenter`・`dispose` 連動）
- `src/vehicle/vehicleConfig.ts`（`'bicycle'` 種別・音響プロファイル・`isTwoWheeledVehicle`・`damageImmune`・`bicycleForkSteer`・公園＆駅前自転車2台設定追加）
- `src/vehicle/vehicleModel.ts`（ヘッドチューブ軸 `forkSteerPivot` によるフォーク/ハンドル/カゴ/前輪一体ステア＆前後ホイール回転・`damageImmune` 伝搬）
- `src/vehicle/vehicleLights.ts`（自転車用ダイナモヘッドライト＆後部リフレクター対応）
- `src/vehicle/vehicleDamageVisuals.ts`（`damageImmune` 車両の変形用バッファ複製・擦り傷パッチ生成スキップ）
- `src/vehicle/vehicleController.ts`（`isDamageImmune()` / `isBicycle()` 追加、無敵車両のHP減少・凹み・煙/発火/爆発・リスポーン完全除外、速度リミッター適用除外）
- `src/vehicle/index.ts`（自転車関連シンボルエクスポート）
- `src/player/playerController.ts`（Mixamo 両脚ボーンによるゼロアロケーション自転車ペダリングアニメーション `updateBicyclePedaling` 追加）
- `src/input/inputManager.ts`（`bellPressed`・`KeyH`/`KeyB`・`triggerBicycleBell()` 追加）
- `src/audio/soundManager.ts`（自転車タイヤ/チェーン/フリーホイール/リムブレーキ走行音・真鍮ベル2打音 `playBicycleBell`・距離減衰噴水環境音 `updateFountainAudio` 追加）
- `src/engine/scene.ts`（自転車乗降/ペダリング/ベル/無敵ステータス/夜間ダイナモ照射/警察クラッシュ除外・噴水アニメーション＆距離減衰水音フレーム更新）
- `src/App.tsx` / `src/ui/TouchControls.tsx` / `src/index.css` / `src/ui/Minimap.tsx` / `src/ui/DebugHud.tsx`（自転車乗車時ワンタップベルボタン・耐久ゲージ完全除外・ミニマップ6台＆自転車ミントマーカー対応・Phase 5-F1 表記）
- `README.md`（`retro__bike_opt.glb` の CC-BY-4.0 クレジット追記）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.15.0`, `taskId: 5-F1`, `retro__bike_opt` 追加・既存水GLB監査記録・`bicycleAndFountain5F1` サマリ追記）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-QA（全エリア総合チェック＆衝突・接地修正＋iPad無音バグ根本修正＋バイク操作性・放置パトカー・公園遊具サイズ修正）
- **実施日**: 2026-11-28
- **コミットID**: `fe6cea4`（`fe6cea49c03474e03145c6369de990aaa2483d3c`）
- **GitHub Actions Run ID**: `46217453083`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・GLBバイナリ構造/幾何座標の網羅監査・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・音声アンロック/バイク操舵/公園遊具/全エリア通行の実プレイ確認＝状態D・iPad Air 第5世代実機検証＝状態Eは未実施）

#### 実装内容
1. **全マップエリア（既存市街地・外周ループ・公園・駅前ロータリー・西側新都心・東側日本商店街）の総合監査＆修正**:
   - **既存市街地 (`src/world/cityLayout.ts`)**:
     - 内側歩道（`Y = 0.12m`）上に配置されていた自販機3基（`prop_vending_nw/se/sw`）・犬（`prop_dog_ne`）・居酒屋（`nw_inakaya_restaurant`）へ `groundSurfaceY: 0.12` を設定し、12cmの歩道埋まりを解消。
     - `japanese_restaurant_inakaya.glb` の地下はみ出しノード（`Inakaya_Alphas_D_0`）による浮きに対し、`nw_inakaya_restaurant` / `ext_nw_inakaya` へ `rawGroundY: -0.24` を設定して基礎を路面に厳密接地。
   - **駅前ロータリー＆看板・標識 (`src/world/japaneseProps.ts`, `src/world/expandedWorld.ts`)**:
     - ロータリー車道内（中心から `r = 18.37m`、道路幅 `r ∈ [10.5, 20.5]`）に突き出ていた一時停止標識 `rs_stop_s` を `(6.45, 121.2)` → `(6.45, 124.2)` へ移動し、車道上の障害物を除去。
     - ポール袖看板（`style: 'pylon'`）6基の OBB コライダーが看板中心 `(s.x, s.z)` へ登録され実際のポール位置（ローカル `z = -0.58`）から 0.58m ズレていた不具合を修正（ポール実体ワールド座標へ一致させ、看板前の見えない壁とポールすり抜けを同時解消）。`sign_konbini_plaza` を `(34.5, 85.0)` へ離隔。
     - 中央駅エントランスキャノピー（`buildStationEntrancePavilion`）の鋼管支柱5本へ OBB コライダー（`station_pavilion_col_0..4`）を追加し、柱間の通行性を維持しつつ柱本体のすり抜けを解消。
   - **さくら中央公園の遊歩道樹木干渉解消 (`src/world/japaneseProps.ts`)**:
     - 北・南の外周遊歩道（`Z = -114.5 / -89.5`, 幅 `2.8m`）へめり込んでいた樹木4本を含む南北縁12本を芝生外縁（`Z = -117.6 / -86.4`）へ移動し、内部4象限の樹木8本も実寸大遊具の外側へ再配置。
   - **西側新都心 (`src/world/westNewTown.ts`, `src/player/playerController.ts`)**:
     - 接続アプローチ歩道スロープ（`X = -146..-166.2`, `Y = 0.003..0.200`）上で水平固定だったガードレール（`wnt_conn_guardrail_n/s`）の支柱6本×2を実測スロープ高さへ個別接地し、2段ビームへ傾斜角 `rotation.z` を適用。
     - 接続案内街灯2基（`wnt_conn_lamp_n/s`）のポール底面をスロープ高さへ接地し、宙に浮いていた灯具ヘッドとポール先端を結ぶ水平アーム（`castShadow = false`）を追加。
     - 新都心東境界 `X = -166.0`（`|Z| > 11.2`）の 0.20m 急段差へ `X ∈ [-166.0, -164.5]` の 1.5m スロープ補間を追加し、`PlayerController` の `STEP_OFFSET` を `0.20 → 0.24m` へ拡大して 20cm 歩道縁石の引っ掛かりを防止。
     - `decomposeGridIntoMaximalRects` の矩形上限を `92 → 180`（建物）・`24 → 40`（屋外フェンス）へ引き上げ、全 190 棟規模の新都心で建物コライダーが打ち切られるリスクを解消。
   - **東側日本商店街 (`src/world/eastJapanStreet.ts`)**:
     - `EastJapanStreetGroundSkirt` の幅を `180m → 188m`（`X ∈ [176, 364]`）へ広げ、`outskirtsMesh`（`X ∈ [-180, 180]`）と 4m 重ねて `X = +180` 境界の極細隙間を防止。
2. **iPad（Safari / Chrome WebKit）開始時無音バグの根本修正（`src/audio/soundManager.ts`, `src/App.tsx`）**:
   - `SoundManager` 自身が `window` へ `pointerdown` / `touchend` / `touchstart` / `keydown` の capture フェーズ・passive グローバルリスナーを常設（`dispose()` で解除）。`TouchControls` の `pointerdown` での `preventDefault()` に依存せず、`touchend` を含むあらゆるユーザー操作のたびに `AudioContext.state !== 'running'`（`'suspended'` および Apple WebKit 固有の `'interrupted'`）を検知して同期的に `ctx.resume()` ＋ 1サンプル極小無音 `AudioBuffer` 再生を実行し確実にアンロック・復帰させる（ミュートON時は `masterGain` を即座に `0.0` 維持）。
   - `visibilitychange` 発火時（バックグラウンド移行およびタブ復帰時）に再アンロック待機状態（`unlocked = false`）へ戻し、次のタップで確実に音が戻る構造へ改修。`App.tsx` の重複していた不完全リスナーを削除。
3. **バイクの左右ステアリング操作性の改善（`src/vehicle/vehicleConfig.ts`, `src/vehicle/vehicleController.ts`）**:
   - `VehicleHandlingSpec` へバイク向けオプショナル項目（`steerRampUpRate`, `steerReturnRate`, `steerInputCurveExp`, `speedSteerHalfMs`）を追加（乗用車・スポーツカー・スーパーカーの挙動は不変）。
   - `Harley Custom Bike` に滑らかなステアリング入力ランプアップ（`2.8/s`）・素早いセンタリング＆切り返し復帰（`5.4/s`）・非線形入力カーブ（指数 `1.45`）と、双曲線型の速度感応最大舵角カーブ（`speedSteerHalfMs = 6.2 m/s`, `maxSteerAngle = 0.46 rad → minHighSpeedSteer = 0.052 rad`）を導入。低速では小回りを保ちつつ、中〜高速での過剰な急旋回を抑制。車体バンク角 `leanRoll`（`maxRollRad = 0.42`, `responseRate = 5.6`）も実舵角比に連動して滑らかに傾くようチューニング。
4. **道路上に放置されていた動かないパトカーの撤去（`src/world/cityLayout.ts`, `src/police/policeCruiser.ts`）**:
   - 幹線道路上に静的配置されていた動かないパトカー2台（`veh_thunderbolt_west` at `(-20, -4.35)`, `veh_thunderbolt_south` at `(-4.35, 18)`）を撤去し、パトカーは手配発生時のみ `PoliceSystem` から動的に出動し手配解除後に完全撤収する設計へ統一（既存 `getSharedTemplate` のオンデマンドロードは維持）。
   - `PoliceCruiser.deactivate()` の早期リターンを撤去し、非表示化・速度リセット・コライダー解除が常に確実に実行されるよう堅牢化。
5. **さくら中央公園の遊具（`park_facility_asset.glb`）のミニチュアサイズ修正（`src/world/g2GlbEnhancements.ts`, `src/world/expandedWorld.ts`, `src/world/vegetationSystem.ts`）**:
   - `park_facility_asset.glb`（cm 単位、1 unit = 0.01 m）に対し、従来の `maxFootprint` クランプにより実寸の 61〜73% へ縮小されていた計算を廃止し、身長 1.7m プレイヤー基準の実寸大スケールへ修正：
     - ブランコ（`g2_park_swing_nw`）: `scale = 0.0112`（`10.35m × 4.22m × 7.34m`, フレーム高 `~2.44m`）at `(34.5, -108.9)`
     - 大型滑り台＋一体型公園灯（`g2_park_slider_ne`）: `slider_2_` と本来ポール先端の電球パーツである `Lamp_light_0` を同一グループへ再統合、`scale = 0.0100`（`14.00m × 3.73m × 8.73m`, デッキ高 `~1.83m`）at `(77.0, -108.7)`（北ゲートに単独拡大配置されていた電球のみの `g2_park_gate_lamp_w/e` は撤去）
     - 東屋2棟（`g2_park_gazebo_sw/se`）: `scale = 0.0105`（`6.54m × 4.86m × 5.73m`, 軒下クリアランス `~2.93m`）at `(33.5, -95.2)` / `(75.0, -95.2)`
   - 全4基をスケール後の実測 `Box3` で `Y = 0` 厳密接地＆OBBコリジョン再計算（全メッシュ `castShadow = false`）し、公園ベンチ4脚（`bench_park_w1/w2/e1/e2`）および芝生草むら除外領域（`isClearParkGrassSpot`）も実寸大フットプリントに合わせて更新。

#### 変更ファイル一覧
- `src/audio/soundManager.ts`（`window` 常設ジェスチャーリスナー、`suspended`/`interrupted` 同期 `resume()` ＋極小無音 `AudioBuffer` 再生、`visibilitychange` 再アンロック待機復帰、即時ミュート制御）
- `src/App.tsx`（`SoundManager` へ統一した重複アンロックリスナーを削除）
- `src/vehicle/vehicleConfig.ts`（バイク用ステアリングランプアップ／速度感応舵角／バンク追従パラメータ追加・調整）
- `src/vehicle/vehicleController.ts`（バイク向け入力ランプアップ＆非線形カーブ＆双曲線型速度感応ステアリング実装、各リセット箇所で `smoothedSteerInput` 初期化）
- `src/world/cityLayout.ts`（道路放置パトカー2台撤去、内側歩道プロップ・居酒屋の `groundSurfaceY: 0.12` および `rawGroundY: -0.24` 接地修正）
- `src/police/policeCruiser.ts`（`deactivate()` の無条件非表示＆コライダー削除化）
- `src/world/g2GlbEnhancements.ts`（公園遊具4基の cm→m 実寸大化、`Lamp_light_0` の滑り台ポール再統合、スケール後 `Box3` での `Y = 0` 厳密接地＆OBB再計算）
- `src/world/expandedWorld.ts`（実寸大遊具に合わせた公園ベンチ4脚の再配置、中央駅キャノピー支柱5本の OBB コライダー追加）
- `src/world/japaneseProps.ts`（ロータリー内 `rs_stop_s` の車道外移設、ポール袖看板6基のコライダー位置ズレ修正、`sign_konbini_plaza` 離隔、公園遊歩道干渉樹木4本を含む20本の再配置）
- `src/world/vegetationSystem.ts`（実寸大遊具フットプリントに合わせた草むら除外領域更新）
- `src/world/westNewTown.ts`（接続歩道スロープ上のガードレール・案内街灯の傾斜接地＆灯具アーム追加、東境界 `X = -166` の 1.5m 地面高さスロープ補間、建物コライダー極大矩形上限拡大 `92/24 → 180/40`）
- `src/world/eastJapanStreet.ts`（`EastJapanStreetGroundSkirt` を `188m` 幅へ拡大し `X = +180` 境界の 4m オーバーラップ確保）
- `src/player/playerController.ts`（`STEP_OFFSET` を `0.20 → 0.24m` へ拡大し新都心 20cm 歩道縁石の引っ掛かり解消）
- `src/ui/DebugHud.tsx`（Phase 5-QA 表記更新）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-Fix3（エリア境界での誤ダメージ無効化＆クリーピング・低速衝突時のダメージ判定緩和）
- **実施日**: 2026-11-28
- **コミットID**: `33d06ea`（`33d06ea976ee6f3424fc45684f6c67798310b412`）
- **GitHub Actions Run ID**: `46213617921`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・境界スライド＆低速無傷＆速度二乗ダメージ曲線の実プレイ確認＝状態D・iPad Air 第5世代実機検証＝状態Eは未実施）

#### 実装内容
1. **エリア境界（ワールド端の見えない壁）での衝突ダメージ・演出の完全無効化（`src/world/collisionWorld.ts`, `src/vehicle/vehicleController.ts`, `src/engine/scene.ts`）**:
   - `CollisionWorld.resolveVehicleCollision` の戻り値 `VehicleCollisionResult` で、実在する OBB 障害物衝突（`hitObstacle` / `obstacleNormalX,Z` / `obstacleContactX,Z` / `obstacleColliderId`）とワールド外周境界クランプ（`hitWorldBoundary` / `boundaryNormalX,Z`）を厳密に分離集計（既存フィールドは後方互換を維持）。
   - `VehicleController.update` でワールド境界のみへの接触（`col.hitWorldBoundary && !col.hitObstacle`）では `handleCollisionImpact` を一切呼ばず、HP減少・車体凹み変形・火花パーティクル・金属衝突音・カメラシェイク・警察手配が一切発生しないよう修正。速度は境界接線方向へ滑らかに減速スライド（正面進入時は静かに停止）する安全な挙動へ変更。
   - `handleCollisionImpact` および `scene.ts` の衝撃ハンドラにも `hitColliderId === 'world_boundary'` の二重防御ガードを追加。
2. **クリーピング〜極低速の無傷デッドゾーン＆速度二乗ダメージ曲線＆連続ヒット防止（`src/vehicle/vehicleController.ts`, `src/audio/soundManager.ts`, `src/engine/scene.ts`）**:
   - **法線方向（めり込み方向）速度成分のみを評価**: 実在障害物との衝突法線速度 `normalSpeed` のみを基準に判定。壁沿いに浅い角度で擦った場合は法線速度が小さくなるため無傷またはごく軽微な処理に留まる。
   - **無傷デッドゾーン（`<= 5.0 m/s` = `18.0 km/h` 以下）**: クリーピング・徐行での接触では **HPダメージ 0・凹みなし・火花なし・カメラシェイクなし・激しい金属音なし** とし、`6.5〜18 km/h` の接触時は `SoundManager.playVehicleImpact` で短く控えめな「コツン」音（155→64Hz triangle）のみを鳴らす。
   - **速度の二乗（運動エネルギー）寄りのダメージ曲線**: `u = max(0, normalSpeedKmh - 18) / 100` に対し `baseDamage = 1.8 + 14.0 * u + 24.0 * u^2`（車種係数：通常車 `0.95`・スポーツ/スーパーカー `1.00`・バイク `1.08`、単発上限 `55%`）。
     - 低速（`20〜45 km/h`）: 約 `2〜7.5%`（HP 4% 未満のかすり傷では凹みなし、壁をこすった程度ですぐ白煙が出ない）
     - 中速（`45〜90 km/h`）: 約 `7.5〜25%`
     - 高速正面衝突（`90〜160+ km/h`）: 約 `25〜55%`（高速事故 2〜3 回で黒煙→炎上・爆発）
   - **連続ヒット（擦り続け）防止**: ダメージクールダウンを `0.26秒 → 0.72秒` へ延長し、無傷コツン音用にも独立した `0.45秒` クールダウンを導入。

#### 変更ファイル一覧
- `src/world/collisionWorld.ts`（`VehicleCollisionResult` 拡張・OBB 障害物とワールド境界クランプの押し出し／法線／接触点／ID の完全分離）
- `src/vehicle/vehicleController.ts`（ワールド境界無傷スライド停止・`18 km/h` 無傷デッドゾーン・速度二乗ダメージ曲線・`0.72s` ダメージクールダウン・`4%` 凹み下限・火花放出条件厳格化）
- `src/audio/soundManager.ts`（`playVehicleImpact` へオプショナル `damage` 引数追加、無傷接触時の軽いコツン音専用分岐）
- `src/engine/scene.ts`（`world_boundary` 二重防御ガード・`playVehicleImpact` への `damage` 受け渡し・無傷接触時のカメラシェイク抑止）
- `src/ui/DebugHud.tsx`（Phase 5-Fix3 表記更新）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-C2（確保時のリアルな逮捕・パトカー連行シネマティック演出＆罰金・街復帰）
- **実施日**: 2026-11-28
- **コミットID**: `5c01427`（`5c0142711fded7118a9c98ab5f3ecef86ec36d81`）
- **GitHub Actions Run ID**: `46212333758`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・キャッシュ済み `suit_male.glb` / `player.glb` ボーン構造実測検証・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでのシネマティック描画確認＝状態C・連行モーション/ドア閉鎖音/復帰動作の実確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **逮捕〜連行シネマティックシーケンス（約6.65秒＋罰金リザルト画面、`src/police/arrestCinematic.ts`, `src/police/policeCruiser.ts`, `src/police/policeSystem.ts`, `src/player/playerController.ts`）**:
   - PHASE 5-C1 の `setArrestSequenceHandler(...)` 接続口へ `ArrestCinematicController` を統合し、確保成立と同時にプレイヤー入力ロック・通常 HUD 非表示・上下の映画風レターボックス黒帯（`clamp(36px, 9.2vh, 72px)`）のスライドインを発動。
   - **① 確保・強制降車（0.0〜1.5秒 / `pullover`）**: 確保パトカーがプレイヤー脇へ滑らかに減速停車し、シーン常設の軽量 `PointLight` 1灯（`castShadow = false`）による赤青回転灯が路面を照らしながら低めの現場サイレンが鳴り響く。車・バイク乗車中だった場合は自動で車外へ降りてパトカー脇へ立つ（バイクは `exitBikeRide` でシーンルートへ復帰）。
   - **② 警官による連行〜乗車（1.5〜4.5秒 / `escort`）**: 既存 `PedestrianManager` がキャッシュ済みの CC0 スーツ男性モデル（`suit_male.glb`）を `SkeletonUtils.clone` で再利用（追加 GLB ロードなし・VRAM 増分ほぼ 0MB・全メッシュ `castShadow = false`）し、濃紺制服・淡青シャツ・黒革帯革マテリアルおよび警察制帽・胸バッジ・肩無線機を装着した警官 NPC がパトカー前部ドア脇から歩み寄って誘導。プレイヤーは既存の `Walking` アニメーション（スロー再生）＋ `mixamorig:Spine2/Neck/Head` うつむき＆ `Left/RightArm・ForeArm` 後ろ手ボーンブレンドによる連行姿勢でパトカー後部ドア脇へ歩き、頭をかがめて後部座席へ収容される。カメラは斜め前〜横〜斜め後ろへ回り込むローアングルオービット（建物遮蔽レイキャスト付き）。
   - **③ ドア閉鎖・連行発進（4.5〜6.65秒 / `departure`）**: Web Audio 手続き型合成の重いドア閉鎖効果音（`playCarDoorClose`: ラッチ噛み込み＋148→44Hz パネル衝撃＋車室密閉ダンプ）のあと、警官も車内へ収容され、`playPoliceDeparture` 発進加速音とともに赤青回転灯を激しく点滅させサイレンを高鳴らせながら（ドップラー減衰付き）パトカーが安全方向へ加速してカメラの前を走り去る。6.0〜6.65秒にかけて画面がスムーズに暗転。
   - **④ 暗転・罰金リザルト＆安全歩道復帰（6.65秒〜 / `result` → `recovering`）**: 暗転画面上に「🚔 確保・連行されました」「手配レベル：★○」「罰金：-¥○○○」「残り所持金」を表示し、タップ／クリック／Space・Enter でスキップ続行可能（未操作時は約 4.2 秒で自動復帰）。暗転裏で初期スポーン付近の安全な歩道（8候補を `collisionWorld.isPointClear` で検証）へ徒歩状態で配置し、`completeArrestResolution()` による手配解除・パトカー撤収・カメラ背後スナップ（`tpsCamera.snapToTarget`）を完了したうえで 0.45 秒フェードインして操作再開。
2. **エッジケース安全対策と通常状態の確実な復元（`src/engine/scene.ts`, `src/input/inputManager.ts`, `src/vehicle/vehicleController.ts`, `src/camera/thirdPersonCamera.ts`, `src/App.tsx`, `src/index.css`）**:
   - シネマティック開始時に `inputManager.clearAllInputs()` で押下中キー・タッチ入力を全消去し、`timeAttackSystem.abort()` / `dismissResult()` でタイムアタックを安全中断、全運転可能車両へ `extinguishForCinematic()` を適用して発火カウントダウン中の誤爆を防止。
   - 演出中は AI 交通車両・歩行者ヒット判定・車両ダメージライフサイクル・コイン収集・タイムアタック更新を安全停止しつつ、昼夜（`TimeOfDayController`）・天候＆雨粒＆雨音（`WeatherController`）・ミュート設定（`SoundManager`）は維持継続。復帰時に通常 HUD・タッチUI・カメラ・入力・昼夜＆天候・ミュート状態が完全に通常状態へ戻る構造を確立。

#### 変更ファイル一覧
- `src/police/arrestCinematic.ts`（新規作成：制服警官 NPC・4段階連行タイムライン・遮蔽回避シネマティックカメラ・安全歩道復帰探索）
- `src/police/policeTypes.ts`（`ArrestCinematicStage` / `ArrestCinematicStatusSnapshot` 型追加）
- `src/police/policeCruiser.ts`（`setCinematicPose`・激しい点滅ブースト・`setCinematicVisible` 追加）
- `src/police/policeSystem.ts`（`getCruiserById` / `getAllCruisers` / `updateSharedSirenLightForCinematic` 追加）
- `src/police/index.ts`（`ArrestCinematicController` および関連型エクスポート）
- `src/player/playerController.ts`（Mixamo 頭下げ＆後ろ手ボーンブレンド対応 `setCinematicEscortPose` 追加）
- `src/pedestrians/pedestrianManager.ts`（キャッシュ済み `suit_male` テンプレート共有 `getOfficerTemplate` 追加）
- `src/audio/soundManager.ts`（手続き型ドア閉鎖音 `playCarDoorClose`・連行発進音 `playPoliceDeparture` 追加）
- `src/input/inputManager.ts`（残留入力全消去 `clearAllInputs` 追加）
- `src/camera/thirdPersonCamera.ts`（復帰時即座スナップ `snapToTarget` 追加）
- `src/vehicle/vehicleController.ts`（演出中発火鎮火保護 `extinguishForCinematic` 追加）
- `src/engine/scene.ts`（PHASE 5-C1 フックへの `ArrestCinematicController` 接続・エッジケース安全保護・シネマティックループ分岐・`continueArrestResult`・破棄連動）
- `src/App.tsx` / `src/index.css` / `src/ui/DebugHud.tsx`（シネマティック中 HUD 非表示・上下映画風レターボックス・暗転幕・罰金リザルト画面＆タップ/キー続行・Phase 5-C2 表記更新）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.14.0`, `taskId: 5-C2`, `arrestCinematic5C2` 記録）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-C1（既存GLBパトカーを活用した警察手配・追跡AI・逃走＆確保判定の基盤）
- **実施日**: 2026-11-28
- **コミットID**: `345c1b7`（`345c1b718251f396bcd8cf6cabdba4afe1329943`）
- **GitHub Actions Run ID**: `46167640497`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（既存パトカーGLBバイナリ実測検査・コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・追跡/逃走/確保/罰金精算動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **所持金システム＆手配レベル HUD（`src/gameplay/wallet.ts`, `src/App.tsx`, `src/index.css`, `src/ui/DebugHud.tsx`）**:
   - コイン収集（1枚＝`+¥100`）および逮捕罰金精算と連動し、`localStorage`（`my3dgame.wallet.balance`）へ自動永続化する `WalletSystem` を新設（初回起動時は `max(¥1,000, 既存累計コイン × ¥100)` でシード）。
   - 画面右上のミニマップ直下（`pointer-events: none` で iPad 横画面の右側カメラ回転スワイプおよび右下操作 UI を一切阻害しない配置）に、所持金ピル（増減デルタ表示付き）と手配レベルパネル（`★0 通常` / `★1 警戒` / `★2 追跡` / `★3 厳重追跡`、`🚨 追跡中` / `🔍 捜索中：残り○秒` / `⚠️ 確保進行中` プログレスバー）を追加。
2. **違反・事故による手配発生＆クールダウン制御（`src/pedestrians/pedestrianAgent.ts`, `src/pedestrians/pedestrianManager.ts`, `src/vehicle/vehicleController.ts`, `src/engine/scene.ts`）**:
   - **歩行者接触・衝突**: 運転中車両（約6km/h以上）または徒歩全力ダッシュ体当たりによる接触をゼロアロケーション検出し、非グロテスクな転倒／回避リアクション（ノックバック＋転倒＆自力起立／飛び退きホップ、個体別2.6秒再ヒット免疫）と警告SE（`playPedestrianAlert`）を発火して手配上昇。
   - **一般車両への激しい衝突／パトカーへの衝突**: `VehicleImpactEvent.hitColliderId` を追加し、AI交通車両・街中駐車車両・他運転可能車両への激しい衝突（法線衝突速度 `>= 6.4 m/s` またはダメージ `>= 8`）および駐車／追跡パトカーへの衝突で手配レベル上昇。
   - **クールダウン制御**: 短時間の連続ヒットで一瞬に `★3` にならないよう、`★0→★1` 後に 4.5秒、`★1→★2→★3` 間に 5.5秒のエスカレーションクールダウンを設定。
3. **既存GLBパトカー共有の追跡AI・回転灯＆警光灯・手続き型サイレン音・ミニマップ（`src/police/*`, `src/audio/soundManager.ts`, `src/ui/Minimap.tsx`）**:
   - **既存パトカー GLB のジオメトリ＆マテリアル完全共有**: 既に街区へ配置・キャッシュ済みの **`public/assets/vehicles/thunderbolt_96_interceptor_-_low_poly_model.glb`** を `cityBuilder.getSharedTemplate(...)` 経由で `clone(true)` し、最大2台プール（`★1〜2` で1台、`★3` で2台）・`castShadow = false`・GLB 追加 VRAM **0 MB** で生成。
   - **実測フィット回転灯・前面警光灯・夜間ライト・4輪連動**: GLB 内の `Thunderbolt96_Lightbar`（`Y ∈ [1.409, 1.621], Z ∈ [-0.616, -0.142]`）と `Thunderbolt96_Bullbar`（`Z ≈ +2.27`）の実測座標へ赤青ダブル点滅発光ポッド＋回転リフレクター＋加算グロー Sprite＋前面交互警光灯＋夜間ヘッドライト/テールランプを精密配置し、4輪（`Thunderbolt96_WheelStock_FL/FR/RL/RR`）回転＆前輪キャリパー連動ステアを実装。路面照り返しはシーン常設の軽量 `PointLight` 1灯のみを最寄りパトカーへ再利用（`castShadow = false`）。
   - **全エリア対応道路グラフ追跡＋5方向ウィスカー障害物回避AI**: 内側市街地・外周ループ・駅前ロータリー・西側新都心・東側日本商店街を繋ぐ軽量道路グラフ（Dijkstra ゼロアロケーション最短経路）＋5方向レイキャスト回避＋スタック時自動バック切り返し＋★3挟み込みオフセット＋ミニマップ赤青点滅マーカー（レーダー外端クランプビーコン・外周赤青点滅リング）を実装。
   - **手続き型 Web Audio サイレン＆警察 SE**: `SoundManager` に常設ホーンフィルタ付きサイレンバス（距離減衰・ドップラー効果・★3の2台コーラス・ミュート/iPadアンロック連動）および `playPedestrianAlert` / `playWantedUp` / `playEscapeSuccess` / `playArrested` を追加。
4. **逃げ切り（手配解除）と確保判定・PHASE 5-C2 シネマティック接続フック（`src/police/policeSystem.ts`, `src/police/policeTypes.ts`, `src/engine/scene.ts`）**:
   - **逃げ切り**: 全パトカーから視線が切れ一定距離以上離れると `🔍 捜索中`（**18秒**カウントダウン、最終目撃地点周囲を巡回）へ移行し、見つからず逃げ切ると `逃走成功！手配解除（罰金なし）` 通知とともに全パトカー撤収。
   - **確保判定＆罰金精算**: パトカーが徒歩（`<= 6.2m`, `<= 2.4 m/s`）または乗車中（`<= 8.4m`, `<= 3.6 m/s`）のプレイヤーへ十分接近し低速/停車状態が **3.0秒** 続くと `ARRESTED` へ遷移。手配レベルに応じた罰金（`★1 = ¥500`, `★2 = ¥1,500`, `★3 = ¥3,000`、残高不足時は `¥0` まで減額）を精算し、逮捕通知を表示して手配解除＆パトカー撤収（3.2秒の再手配猶予付き）。
   - **PHASE 5-C2 接続口**: `PoliceArrestContext`・`PoliceArrestSequenceHandler`・`setPoliceArrestSequenceHandler(...)`・`completePoliceArrestResolution()`・`onLifecycleEvent(...)` を用意し、次回フェーズの「パトカー連行シネマティック演出」を無改造で差し込める構造を整備。

#### 変更ファイル一覧
- `src/gameplay/wallet.ts`（新規作成：コイン＆罰金連動の `localStorage` 永続化所持金システム）
- `src/police/policeTypes.ts`（新規作成：手配レベル・追跡ステート・罰金テーブル・PHASE 5-C2 接続口型定義）
- `src/police/policeRoadGraph.ts`（新規作成：全マップ道路グラフ最短経路＆安全道路スポーン位置探索）
- `src/police/policeCruiser.ts`（新規作成：共有 `thunderbolt_96_interceptor` GLB 追跡パトカー・回転灯/警光灯/夜間ライト/4輪ステア・障害物回避追跡AI）
- `src/police/policeSystem.ts`（新規作成：手配クールダウン・視線＆18秒捜索・3秒確保＆罰金精算・共有サイレンライト1灯・PHASE 5-C2フック）
- `src/police/index.ts`（新規作成：バレルエクスポート）
- `src/gameplay/index.ts`（`WalletSystem` / `formatYen` 等をエクスポート）
- `src/traffic/trafficVehicle.ts`（`TrafficObstacle.kind` へ `'police'` 追加）
- `src/vehicle/vehicleController.ts`（`VehicleImpactEvent.hitColliderId` 追加、`stopImmediately()` 追加）
- `src/pedestrians/pedestrianAgent.ts` / `src/pedestrians/pedestrianManager.ts` / `src/pedestrians/index.ts`（非グロテスク転倒＆回避リアクション、車両/ダッシュ接触判定追加）
- `src/audio/soundManager.ts`（常設手続き型パトカーサイレンバス＆警察関連 SE 追加）
- `src/ui/Minimap.tsx`（追跡パトカーの赤青点滅マーカー・レーダー外クランプ表示・手配中外周点滅リング追加）
- `src/engine/scene.ts`（`WalletSystem` / `PoliceSystem` 統合、違反検出・コイン/サイレン/照明/ミニマップ/破棄連動、PHASE 5-C2 ハンドル公開）
- `src/App.tsx` / `src/index.css` / `src/ui/DebugHud.tsx`（右上所持金＆手配レベル HUD、警察イベント通知バナー、Phase 5-C1 デバッグ表示追加）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.13.0`, `policePursuit5C1` 記録）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-G3b（東側「日本商店街エリア」の等身大拡張：`japan_street.glb`）
- **実施日**: 2026-11-28
- **コミットID**: `8ab2fc6`（`8ab2fc6e1a0f0a5b1d86e5bf322fcbfda13e1c28`）
- **GitHub Actions Run ID**: `46164863115`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（GLBバイナリ構造検査＆最適化GLB生成検証・コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画＆接続道路確認＝状態C・建物衝突/カメラ遮蔽/昼夜点灯/ミニマップ動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **`japan_street.glb` の前処理・軽量化（原本保管 → `public/assets/buildings/optimized/japan_street_opt.glb`）**:
   - 原本 `public/assets/buildings/japan_street.glb`（6,691,700 bytes / 6.38 MB / 71,916 Tris / 34メッシュ・107ノード / 17×最大1024pxテクスチャ / VRAM約87.98MB）を一切上書きせず、`public/assets/buildings/optimized/japan_street_opt.glb` へ最適化版を生成。
   - **全17枚テクスチャ最大512px化＆VRAM約80%削減**: BaseColor 12枚を `512×512` 高品質JPEG（quality=86, subsampling=0）、`Leaves` RGBAをアルファブリード処理＋`256×512` PNG＋`alphaMode: "MASK"`（`alphaCutoff: 0.38`）へ高速化、MetallicRoughness 3枚と `port` Specular 1枚を `256×256` PNG化し、ファイルサイズを **6.38 MB → 4.67 MB（4,900,820 bytes / -26.8%）**、テクスチャVRAM目安を **約87.98 MB → 約18.00 MB（-79.5%、目安25MB以内）** へ圧縮。
   - **等身大スケール（1.65倍）＆ `Y = 0` 厳密接地・宙浮き修正**: シーンルート `JapanStreetRootNormalized` に `scale = [1.65, 1.65, 1.65]`, `translation = [0, +0.03667, 0]` を適用し、商店街メイン道路幅 **約5.97m**（電柱間有効幅 **約4.87m** で徒歩・全4台運転車両が余裕を持って通行可能）・中央西口通り幅 **約8.35m**・南北横通り幅 **約8.30〜9.17m**・建物高 **3.78〜15.80m**（全体 `64.87m × 16.13m × 140.10m`）の完全等身大へ正規化。原本で地上 `+0.51` 宙浮きしていた `Building_07` の高さオフセットも補正し、路面 `Street` を `Y = +0.004m` へ厳密接地。
2. **外周東T字交差点からのシームレス接続・境界拡張・遠景退避（`src/world/eastJapanStreet.ts`, `src/world/collisionWorld.ts`, `src/world/japaneseProps.ts`, `src/world/g2GlbEnhancements.ts`, `src/gameplay/vehicleRecovery.ts`）**:
   - **等身大配置とシームレス直進接続**: `origin = (+192.0, 0, -4.31), rotationY = 0` で配置（エリア全域 `X ∈ [+165, +231], Z ∈ [-91, +50]`）。これにより商店街の中央西口通り（幅約8.35m, `Z ∈ [-4.18, +4.17]`）が既存東西幹線（`Z = 0`）と一直線に一致。
   - 既存外周東T字交差点 `(+134, 0)` の東縁 `X = +142.0` から商店街西口 `X = +171.6` へ、共有 `asphaltMaterial` / `pavementMaterial` による幅 `12m → 8.4m` テーパー接続道路・両側歩道・横断歩道・白破線中央線・外側線・アプローチガードレール2本・街灯2基を敷設。さらに西側連絡通り（`X ≈ +161.5, Z ∈ [-80.6, +31.9]`）で北横通り・中央接続道路・南横通りを一体化し、車でも徒歩でも循環可能に整備。東側基礎地面スカート（`X ∈ [+180, +360], Y = -0.024`）で虚空・Zファイティングを防止。
   - `japaneseProps.ts` の東外周外側ガードレール `gr_ring_out_e` を `z = -16..+16` で開口分割（`gr_ring_out_e1` / `gr_ring_out_e2`）。
   - `CITY_METRICS.worldBounds` を `maxX: 174 → 242` へ拡張（`minX: -718, minZ: -174, maxZ: 174` は完全維持）し、`vehicleRecovery.ts` へ接続道路・西側連絡通り・商店街メイン通り・南北横通りを追加。
   - `g2GlbEnhancements.ts` の東側遠景ビル群を `(218, 0)` から新エリアのさらに東側外周 **`(304, -18)`** へ退避・再配置。
3. **プレイ可能化（建物/塀/電柱専用衝突・カメラ遮蔽・昼夜点灯＆天候・ミニマップ）（`src/world/eastJapanStreet.ts`, `src/ui/Minimap.tsx`, `src/engine/scene.ts`, `src/ui/DebugHud.tsx`）**:
   - **ノード厳密判別と計89個の軽量コライダー＆カメラ遮蔽**: 34メッシュから路面 `Street` と植生 `Leaves` を衝突対象外とし、密閉建物6種（`Building_01/04/05/07/12`, `Old_Building`）は `0.5m` 3水平断面スライス＋外部BFSフラッドフィル＋道路クリアランス保証＋屋根高膨張＋極大矩形分解により **建物AABB 40個** を生成。塀4種（`wall_03/06/1/14`）は中庭を塞がない壁面限定分解で **塀AABB 38個**、電柱 `port` は地上1.6m以下の柱根元のみ抽出した **電柱OBB 7個**（上空電線には衝突なし）＋接続設備 **4個** の計 **89個**（すべてカメラ遮蔽レイキャスト対応・`castShadow = false`）を登録。
   - **昼夜切替＆天候連動**: 建物6種へ既存 BaseColor テクスチャ共有の `emissiveMap`（VRAM増分ゼロ）による温色ファサード・窓点灯、高所の電柱街灯アーム **11基** への自動ハロー＆1DC `InstancedMesh` 路面ライトプール、軒下提灯18灯＆和風袖看板6基（`InstancedMesh`）＋商店街中央代表暖色光源1基（`castShadow = false`）を `setNightFactor` へ連動。さらに `Street` を雨天濡れ路面へ、`Leaves` を雨天植生湿りへ、全マテリアルを霧 (`fog = true`) へ連動。
   - **2D Canvas ミニマップ拡張（`src/ui/Minimap.tsx`）**: 既存マップ東側へ日本商店街エリアベース・接続道路・西側連絡通り・商店街メイン通り・南北横通り・東西中央破線延伸・実測建物＆塀輪郭（61矩形）を追加描画。

#### 変更ファイル一覧
- `public/assets/buildings/optimized/japan_street_opt.glb`（新規作成：4.67MB / 71,916 Tris / 34メッシュ・108ノード / 17×最大512px / VRAM ~18.0MB / 1.65倍等身大・Y=0厳密接地・`Building_07`接地補正・`Leaves` MASK化）
- `src/world/eastJapanStreet.ts`（新規作成：東側日本商店街接続道路・西側連絡通り・基礎地面・最適化GLB読込・0.5m 3断面建物/塀AABB＆電柱OBB＆カメラ遮蔽・昼夜店舗点灯＆提灯袖看板＆11街灯＆天候連動・ミニマップ輪郭提供）
- `src/world/collisionWorld.ts`（`CITY_METRICS.eastJapanStreet` 追加、`worldBounds.maxX` `174 → 242` 拡張）
- `src/world/japaneseProps.ts`（東外周外側ガードレール `gr_ring_out_e` を `z = -16..+16` で開口分割）
- `src/world/g2GlbEnhancements.ts`（東側遠景ビル群を `(218, 0)` → `(304, -18)` へ退避・再配置）
- `src/gameplay/vehicleRecovery.ts`（東側接続道路・西側連絡通り・商店街メイン通り・南北横通りを車体復帰候補へ追加）
- `src/ui/Minimap.tsx`（東側日本商店街エリア・接続道路・商店街通り・実測建物輪郭描画を追加）
- `src/engine/scene.ts`（`buildEastJapanStreet` 統合・昼夜/天候/ミニマップ/`dispose` 連動）
- `src/ui/DebugHud.tsx`（Phase 5-G3b 表記更新）
- `README.md`（最適化GLB派生版 `japan_street_opt.glb` の CC-BY-4.0 クレジット追記）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.12.0`, `g3bEastJapanStreet` および `japan_street_opt` 登録）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-G3a（西側「新都心・商業エリア」の等身大拡張：`ccity_building_set_1.glb`）
- **実施日**: 2026-11-28
- **コミットID**: `37c8bf7`（`37c8bf7b92d33cdeb4a9efa3ec2c0768047f4efa`）
- **GitHub Actions Run ID**: `46156402274`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（GLBバイナリ構造検査＆最適化GLB生成検証・コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画＆接続道路確認＝状態C・建物衝突/カメラ遮蔽/昼夜発光/ミニマップ動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **`ccity_building_set_1.glb` の前処理・軽量化（原本保管 → `public/assets/buildings/optimized/ccity_building_set_1_opt.glb`）**:
   - 原本 `public/assets/buildings/ccity_building_set_1.glb`（11,461,320 bytes / 11.46 MB / 12×最大1024px PNG / VRAM約40.99MB / `EXT_mesh_gpu_instancing` 使用）を一切上書きせず、`public/assets/buildings/optimized/ccity_building_set_1_opt.glb` へ最適化版を生成。
   - **テクスチャ最大512px化＆最適化**: 全12枚（すべて不透明RGB）を最大辺512px以下（`512x512`×9, `512x256`×2, `256x256`×1）へLanczosリサイズ＋高品質JPEG圧縮（quality=86, subsampling=0）し、ファイルサイズを **11.46 MB → 1.05 MB（1,050,564 bytes / -90.8%）**、テクスチャVRAM目安を **約40.99 MB → 約13.00 MB（-68.3%）** へ圧縮。
   - **`EXT_mesh_gpu_instancing` の完全事前展開＆ランタイム `THREE.InstancedMesh` 自動統合**: 原本の55インスタンシングノード（計775インスタンス）を標準glTF 2.0の個別ノード群（`INSTGROUP_*` 配下、Draco圧縮ジオメトリ共有のまま）へ事前展開し、`extensionsUsed` から `EXT_mesh_gpu_instancing` を完全除去（`KHR_draco_mesh_compression` のみ）。さらにゲーム内ロード時に `convertInstGroupsToInstancedMeshes` で自動的に55個の `THREE.InstancedMesh` へ再バッチ統合し、794インスタンス（合計 **29,222 Tris**、ユニーク **19,500 Tris**）を **約74ドローコール・`castShadow = false`** で超軽量描画。
   - **等身大（cm→m）＆ `Y = 0` 厳密正規化**: シーンルート `CCityRootNormalized` に `scale = [0.01, 0.01, 0.01]` を適用し、無理な縮小を一切行わずに道路面 `Y = 0.000m`・歩道面 `Y = 0.200m`・道路幅 `15.0m`・ビル高 `9.3〜31.9m` の完全等身大スケールへ正規化。原本で `emissiveFactor` 欠落していた `FillerBuildings1GLOW` を補完し、駐車車両 `elise` の不自然な自発光も除去。
2. **外周西T字交差点からのシームレス接続・境界拡張・遠景退避（`src/world/westNewTown.ts`, `src/world/collisionWorld.ts`, `src/player/playerController.ts`, `src/world/japaneseProps.ts`, `src/world/g2GlbEnhancements.ts`, `src/gameplay/vehicleRecovery.ts`, `src/world/timeOfDay.ts`, `src/engine/scene.ts`）**:
   - **等身大配置とシームレス直進接続**: 元の西端正面信号ゲート側を東向きにする **`rotationY = Math.PI`, `origin = (-552.0, 0, -71.5)`** で配置（新都心全域 `X ∈ [-724, -166], Z ∈ [-81, +153]`）。これにより新都心メイン大通り（幅15m、`Z ∈ [-7.5, +7.5]`）が既存東西幹線（`Z = 0`）と一直線に一致。
   - 既存外周西T字交差点 `(-134, 0)` の西縁 `X = -142.0` から新都心ゲート `X = -166.5` へ、共有 `asphaltMaterial` / `pavementMaterial` による幅 `12m → 15m` テーパー接続道路・緩斜歩道スロープ（`Y = 0.003 → 0.200m`）・ダブルイエロー中央線・白外側線・横断歩道・アプローチガードレール2本・街灯2基および外周基礎地面スカート（`Y = -0.026`）を敷設。
   - `japaneseProps.ts` の西外周外側ガードレール `gr_ring_out_w` を `z = -16..+16` で開口分割（`gr_ring_out_w1` / `gr_ring_out_w2`）して進入障害物を解消。
   - `CollisionWorld` および `PlayerController` へ非対称ワールド境界 `WorldBounds`（`minX: -718, maxX: 174, minZ: -174, maxZ: 174`）を導入し、徒歩・全4台運転車両・降車判定・カメラ遮蔽境界すべてを西側新エリア全域へ拡張（既存東・北・南境界 `±174` は完全維持）。併せて `vehicleRecovery.ts` へ接続道路・メイン大通り・南北6交差路を追加し、新都心内での車体復帰・爆発リスポーンにも対応。
   - `g2GlbEnhancements.ts` の西側遠景ビル群（`super_low-poly_background_buildings`）を `x = -218` から新都心のさらに西側外周 **`(-782, 36)`** へ退避・再配置し、カメラ `far` を `560m → 760m`、スカイドーム半径を `420m → 640m` へ拡張。
3. **プレイ可能化（ノード分離・建物専用AABB衝突＆カメラ遮蔽・地面高さマップ・昼夜発光＆天候・ミニマップ）（`src/world/westNewTown.ts`, `src/world/weather.ts`, `src/ui/Minimap.tsx`, `src/engine/scene.ts`, `src/ui/DebugHud.tsx`）**:
   - **道路と建物の厳密分離**: `RoadsGround` からは衝突を作らず `2.0m` 解像度バイリニア地面高さマップ（車道 `Y = 0.00m` / 歩道 `Y = 0.20m`）を自動生成して `CollisionWorld.addGroundHeightProvider` へ接続（徒歩・車両とも歩道への足沈みゼロ）。
   - **建物専用 3平面水平断面スライス AABB 自動生成**: 結合メッシュを含む全建物本体ノード（`Paramount`, `FillerBuildings1`, `Clinic`, `LMProjects`, `Laundrymat`, `FishFactory`, `Pawnshop`, `Basketball`）の三角形を `Y = 0.8m / 1.6m / 2.8m` の3水平断面で厳密スライス→ `1.0m` グリッドラスタライズ→ 外部BFSフラッドフィル（屋根あり密閉ビル内部のみ充填・道路/歩道/中庭/屋外コートは開放）→ 東西大通りクリアランス保証→ 貪欲極大矩形分解により、建物本体のみへ軽量な AABB コライダー（`maxY` は実測ビル高、最大92建物＋24フェンス枠）とカメラ遮蔽レイキャストを自動生成。加えて信号/街灯柱33基の細い支柱 OBB・駐車車両 `elise` 1台・接続アプローチ設備4個の計38個のプロップ OBB を登録。
   - **昼夜切替＆天候連動**: 全10種の `*GLOW` マテリアル（`Paramount1GLOW`, `FillerBuildings1GLOW`, `Pawnshop1GLOW`, `FishFactory1GLOW`, `LMProjects1GLOW`, `CityProps1GLOW`, `WhiteGlow`, `WhiteGlow1`, `RedGLOW`, `GreenGlow`）を `setNightFactor` へ自然連動（昼は窓・ネオン・街灯完全消灯、夕方〜夜に点灯、赤/青信号灯は昼も控えめ視認可能）し、大通り街灯33基へ 1 DC `InstancedMesh` 夜間路面ライトプールを追加。さらに `WeatherController.registerExtraRoadMaterial` で `RoadsGround` を雨天濡れ路面へ、`elise` を雨濡れ車体へ、全マテリアルを霧 (`fog = true`) へ連動。
   - **2D Canvas ミニマップ拡張（`src/ui/Minimap.tsx`）**: 既存360mマップの西側へ新都心エリア土地ベース・接続道路・東西メイン大通り・南北6交差ストリート・中央破線およびロード完了時に自動反映される実測主要建物輪郭（高さ別トーン分け）を描画。

#### 変更ファイル一覧
- `public/assets/buildings/optimized/ccity_building_set_1_opt.glb`（新規作成：1.05MB / 19,500ユニークTris・29,222展開Tris / 12×最大512px JPEG / VRAM ~13.0MB / `EXT_mesh_gpu_instancing`事前展開 / cm→m Y=0正規化）
- `src/world/westNewTown.ts`（新規作成：西側新都心エリア接続道路・基礎地面・最適化GLB読込・`InstancedMesh`自動統合・`RoadsGround`高さマップ・建物専用3断面スライスAABB＆カメラ遮蔽・`*GLOW`昼夜＆天候連動・ミニマップ建物輪郭提供）
- `src/world/collisionWorld.ts`（`CITY_METRICS.westNewTown` / `WorldBounds` 非対称境界拡張・`addGroundHeightProvider` 追加）
- `src/player/playerController.ts`（`GroundCollisionProvider.worldBounds` 非対称境界クランプ対応）
- `src/world/weather.ts`（`registerExtraRoadMaterial` 追加）
- `src/world/japaneseProps.ts`（西外周外側ガードレール `gr_ring_out_w` を `z = -16..+16` で開口分割）
- `src/world/g2GlbEnhancements.ts`（西側遠景ビル群を `(-218, 0)` → `(-782, 36)` へ退避・再配置）
- `src/gameplay/vehicleRecovery.ts`（西側接続道路・新都心メイン大通り・南北6交差ストリートを車体復帰候補へ追加）
- `src/world/timeOfDay.ts`（スカイドーム半径 `420m → 640m` 拡張）
- `src/ui/Minimap.tsx`（西側新都心エリア・接続道路・南北交差路・実測主要建物輪郭描画を追加）
- `src/engine/scene.ts`（`buildWestNewTown` 統合・カメラ `far` 760m化・`worldBounds` 連携・昼夜/天候/ミニマップ/`dispose` 連動）
- `src/ui/DebugHud.tsx`（Phase 5-G3a 表記更新）
- `README.md`（最適化GLB派生版 `ccity_building_set_1_opt.glb` の CC-BY-4.0 クレジット追記）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.11.0`, `g3aWestNewTown` および `ccity_building_set_1_opt` 登録）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-Fix2（街区配置済みスポーツカー `2008__mazda_furai.glb` の4台目プレイヤー運転可能スーパーカー化）
- **実施日**: 2026-11-28
- **コミットID**: `ab7fa49`（`ab7fa49ffee3dad4d0f9a7e0d21d5df3299787e6`）
- **GitHub Actions Run ID**: `46152972354`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（GLBバイナリ全ノード・全マテリアル精密検査・コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画＆昼夜ライト確認＝状態C・4輪回転/ステア/178km/h走行/ダメージ爆発リスポーン動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 対象車両の特定とモデル精密検査結果
1. **対象車両の特定**:
   - `src/world/cityLayout.ts` 上に未操作の静的配置スポーツカーとして置かれていた **`public/assets/vehicles/2008__mazda_furai.glb`**（東側車道路肩 `veh_mazda_furai_east`: `x: 18.0, z: 4.35, rotationY: -Math.PI / 2`）を4台目のプレイヤー運転可能車両（`SUPERCAR_VEHICLE_CONFIG` / 表示名 `Mazda Furai`）として昇格。
   - 重複配置されていた西側路肩の同型静的駐車枠（`veh_mazda_furai_west`: `x: -20, z: -4.35`）は、未操作の同型車クローンによる誤認と `2008__mazda_furai.glb`（144,143 Tris / 11テクスチャ・約22MB VRAM）のGPU二重確保を防ぐため、既に `cityBuilder` でキャッシュ済みの `thunderbolt_96_interceptor_-_low_poly_model.glb`（`veh_thunderbolt_west`, `castShadow: false`）へ置換。これにより `castShadow` は増加ゼロどころか2台分の高ポリ影投影を削減。
2. **GLB バイナリ精密検査（全57ノード・全54マテリアル）**:
   - ポルシェ911で問題となったような**不要な地面ベイク影プレーンは存在しない**ことを確認（全体 BBox `min = [-0.9736, -0.0023, -2.2600]`, `max = [+0.9736, +1.0668, +2.3332]`、実寸 `1.947m × 1.069m × 4.593m`、`+Z` 正面、`Object_52` タイヤ底面で `Y = 0` 厳密接地、正規化後 `1.950m × 1.071m × 4.600m`）。
   - GLB 内部は Sketchfab コンバータによりマテリアル単位で4輪メッシュが結合されていた（タイヤ `Object_52`・インナー/アウターリム `Object_41/43`・左右スポーク `Object_50/51`・ホイール黒縁 `Object_54`・ローター `Object_55`・ローターハット `Object_37`・ブレーキキャリパー `Object_31`・キャリパーロゴ `Object_28`）が、各4輪は前軸 `z = +1.348m`・後軸 `z = -1.427m`（実測ホイールベース `2.775m`）・タイヤ径 前 `0.646m` / 後 `0.684m` で完全対称かつ初期ステア角 `0°` であることを確認。
   - GLB 内蔵ライトマテリアル（`head_light`・`tail_light_lod0`・`reflector`）に `emissiveStrength: 10.0` が焼き込まれていることを特定。

#### 実装内容
1. **結合4輪メッシュのロード時自動象限コンパクト分割（`src/vehicle/vehicleConfig.ts`, `src/vehicle/vehicleModel.ts`）**:
   - `HeroVehicleConfig` に `splitMergedWheelMeshes` を追加し、`vehicleModel.ts` に頂点コンパクト分割（`splitMergedWheelMeshesIntoSlots` / `buildCompactedSubGeometry`）を実装。
   - 回転車輪8メッシュ（`Object_52/41/43/50/51/54/55/37`）を FL/FR/RL/RR の独立 `spinPivot` へ、ブレーキキャリパー2メッシュ（`Object_31/28`）を `steerPivot`（前輪ステア追従・非回転）へ自動組み替えし、全4輪の同心回転・前輪ステアリング連動・既存共有マテリアル再利用（VRAM増分ほぼゼロ）を実現。
2. **スーパーカー走行性能・専用3ローター系高回転エンジン音（`src/vehicle/vehicleConfig.ts`, `src/vehicle/vehicleController.ts`, `src/vehicle/index.ts`）**:
   - 既存ポルシェ（約160km/h / 加速度20.0）を上回る **`maxForwardSpeed: 49.5 m/s`（約178km/h）**・加速度 `24.5 m/s²`・ブレーキ `37.0 m/s²`・ハンドブレーキ `50.0 m/s²`・高速ステア安定性 `minHighSpeedSteer: 0.105 rad`・鋭いステア応答 `12.5 rad/s`・実測ホイールベース `2.77m` を設定。既存の3段階速度リミッター（`CITY 45 / CRUISE 85 / SPORT MAX 178`）および可変アクセルに完全連動。
   - `VehicleAudioProfile` へ `'supercar'` を追加（既存 Web Audio エンジンバス再利用・新規ノードゼロ）。20B 3ローター・レーシングカーを意識した完全5度＆3倍音構成（`idleFreq: 102Hz → maxFreq: 388Hz`・`filterMax: 3350Hz`・鋭い吹け上がり応答 `freqTau: 0.032s`）を実装。
3. **車体形状フィット精密ライト＆GLB内蔵LED同期・5段階ダメージ/爆発/リスポーン/ミニマップ完全統合（`src/vehicle/vehicleLights.ts`, `src/vehicle/vehicleDamageVisuals.ts`, `src/ui/Minimap.tsx`, `src/ui/DebugHud.tsx`）**:
   - `VehicleLightLayout` へ `frontYaw`・`nativeFrontMaterialNames`・`nativeRearMaterialNames` を追加。昼間は `hideMeshWhenOff: true` と内蔵 `head_light` / `tail_light_lod0` / `reflector` の消灯制御により余計な箱浮きや昼間白飛びを防止し、夕方・夜に実測レンズ位置（前 `Object_34` レンズポッド・後 `Object_53` ルーバー帯）の発光＋ハロー＋内蔵LEDブレードが一体点灯。
   - `VehicleDamageVisualController` に `isNativeLight` 判定を追加し、5段階ダメージ（軽傷白煙・中傷黒煙＆オイル漏れ＆火花・片側ヘッドライト破損点滅・発火カウントダウン・大爆発＆車体跳ね上がり・鎮火フェードアウト・近接道路自動リスポーン・ワンタップ車体復帰）と競合なく完全連動。
   - `Minimap.tsx` の運転可能車両バッファを6台枠へ拡張し、Mazda Furai 専用のビビッドバイオレット（`#c084fc`）マーカー表示を追加。

#### 変更ファイル一覧
- `src/vehicle/vehicleConfig.ts`（`'supercar'` エンジン音プロファイル、`MergedWheelSplitConfig`、`SUPERCAR_VEHICLE_CONFIG` 追加、`DRIVABLE_VEHICLES` 4台化）
- `src/vehicle/vehicleModel.ts`（結合4輪メッシュの象限頂点コンパクト分割 `splitMergedWheelMeshesIntoSlots`、`createVehicleLightRig` への `model` 連携）
- `src/vehicle/vehicleLights.ts`（`frontYaw` および GLB 内蔵自発光ライトマテリアル昼夜・破損同期 `managedNativeMaterials` 対応）
- `src/vehicle/vehicleDamageVisuals.ts`（`isNativeLight` による内蔵ライトの残骸フェード両立・発光競合回避）
- `src/vehicle/vehicleController.ts`（`'supercar'` ダメージ係数対応）
- `src/vehicle/index.ts`（`SUPERCAR_VEHICLE_CONFIG`, `MergedWheelSplitConfig` エクスポート）
- `src/world/cityLayout.ts`（`veh_mazda_furai_east` 静的配置除外、`veh_mazda_furai_west` → `veh_thunderbolt_west` (`castShadow: false`) 置換）
- `src/ui/Minimap.tsx`（運転可能車両プール6枠化・Mazda Furai 専用スーパーカーマーカー色追加）
- `src/ui/DebugHud.tsx`（Phase 5-Fix2 表記更新）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.10.0`, `2008__mazda_furai` 4台目運転可能車両化・`veh_thunderbolt_west` 記録）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-Fix1（実機確認不具合修正4点：破損ガードレール・BUSTER BROWN宙浮き・住宅白色板＆敷地内歩行・バイクVツイン音響リアル化）
- **実施日**: 2026-11-28
- **コミットID**: `2c961e1`（`2c961e19527bfb01dac47f50e54941e5ed5eb39e`）／本体 `3bce729`（`3bce7296e3ff3cf792baeab6e2d5f2fa07ac4cbf`）
- **GitHub Actions Run ID**: `46150705708`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（バイナリ実測検査・コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画＆接地・白色板除去確認＝状態C・敷地内歩行＆バイクVツイン変速走行音動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 原因特定と修正内容
1. **壊れたガードレール風の構造物の撤去＆正規ガードレール整備（`src/world/g2GlbEnhancements.ts`, `src/world/japaneseProps.ts`, `src/world/expandedWorld.ts`）**:
   - **原因**: G2で `road_pack_not_including_the_road.glb` から配置していた `RailingDouble_Railing_0`（6箇所）は、単一の直線ガードレールではなく、地下へ `-0.542m` 突き出す斜傾・折損パーツや奥行 `2.620m` に広がる複数パーツが1メッシュに結合されたショーケース用モデルだった。これを `minY = -0.542` 基準で持ち上げて正規化した結果、水平レール本体が地面から約 `40cm` 浮き上がり、斜めパーツと重なって「壊れて傾き途切れたガードレール」に見えており、かつ既存の外周内側連続ガードレールの内側3〜5mに重複配置されていた。
   - **修正**: `g2GlbEnhancements.ts` から `RailingDouble_Railing_0` の6箇所配置および6個のOBBコライダーを完全撤去（正常かつ `minY = 0` 接地の `StreetLampDouble_Lamp_0` 4基は維持）。併せて `japaneseProps.ts` の西外周内側ガードレール `gr_ring_in_w1` をガソリンスタンド正面出入口（`z = -87..-65`）で `gr_ring_in_w1a` / `gr_ring_in_w1b`（`Y = 0` 接地・反射板付き）へ2分割してドライブイン進入性を確保し、ガードレールおよび公園外周柵の `InstancedMesh` へ `frustumCulled = false` を明示設定して視界角による途中消失を防止。
2. **『BUSTER BROWN』店舗（`buster_brown_shoe_store.glb`）の宙浮き修正（`src/world/cityLayout.ts`, `src/world/cityBuilder.ts`）**:
   - **原因**: `buster_brown_shoe_store.glb` の全8メッシュを頂点単位で解析した結果、実際の駐車場・前面舗装上面は `Y = +0.059`、メインレンガ壁（`Object_9`）下端は `Y = +0.055` である一方、`Object_7` の地下基礎底面（`Y = -0.798`）・外周縁石スカート底面（`Y = -0.533`）・看板レンガ台座底面（`Object_5`, `Y = -0.386`）が地下へ深く突き出していた。従来の `cityBuilder.ts` が全体 `Box3.min.y`（`-0.798`）基準で持ち上げていたため、店舗壁・駐車場が約 `0.53〜0.74m` も宙に浮き、周囲スカート下端まで地面から `11〜16.5cm` 隙間が空いていた。
   - **修正**: `CityAssetPlacement` へ `rawGroundY` / `groundSurfaceY` を導入し、`sw_shoe_store`（内側街区歩道 `0.12m` → `groundSurfaceY: 0.14`）および `ext_sw_shoe_store`（外周地面 `0.0m` → `groundSurfaceY: 0.02`）の2インスタンスすべてで `rawGroundY: 0.059` を基準に厳密接地。地下基礎・縁石スカート・看板台座脚が地面下へ自然に収まり、店舗基礎と壁下端が隙間なく密着する構造へ修正（さらに駐車場・芝生から店舗建物＋看板台座のみへ OBB を分離）。
3. **住宅の下の「真っ白な板」除去＆敷地内の通行可能化（`src/world/cityLayout.ts`, `src/world/cityBuilder.ts`）**:
   - **原因**: 全住宅GLB（`tokyo_japanese_house__casa_japonesa_low_poly.glb`, `japanese_house.glb`, `psx_japanese_house.glb`, `dae_final_assignment_milestone_house.glb`）を全ノード・全マテリアル検査した結果、`tokyo_japanese_house__casa_japonesa_low_poly.glb`（`ne_tokyo_house_1`, `se_tokyo_house`）に含まれる無テクスチャ白色ノード **`Carretera_Material_0`**（`baseColorFactor = [0.8, 0.8, 0.8, 1.0]`, サイズ `4504.5 × 2266.7`、スケール後 **約40m × 20m** の巨大白色平面板）が住宅の下に敷かれていた。さらにこの巨大な板ごと単一外接ボックスで OBB コリジョンが作られていたため住宅周囲十数mが通行不能になっており、`dae_final_assignment_milestone_house.glb` や `japanese_house.glb` でも屋根軒先・土台外縁を含む巨大 OBB が玄関前アプローチを塞いでいた。
   - **修正**: `CityAssetPlacement` へ `excludeNodeNames` および構造物分割 OBB（`localColliders`）を追加。`tokyo_japanese_house` から `Carretera_Material_0` を BBox 計測・描画前に完全除外し、実地面基準（`rawGroundY: -100.0`, `groundSurfaceY: 0.12`）へ厳密接地した上で、OBB を「住宅本体（`Casa_1`）＋4面の外周塀（`Muro_1/2/3/atr`）」の5分割構造物のみへ絞り、幅約3.1mの車庫入口・駐車スペース・玄関前・庭を通行可能化。併せて `dae_final_assignment_milestone_house.glb`（4棟）・`japanese_house.glb`（6棟）・`psx_japanese_house.glb`（4棟）も歩道/地面高さへ接地統一し、壁面コアのみの OBB へ改善（`castShadow` 増加ゼロ）。
4. **バイクのエンジン音・走行音のリアル化（`src/audio/soundManager.ts`）**:
   - **原因**: 従来はバイク（`profile === 'bike'`）も四輪車と同一の3オシレーター連続音＋単調LFOを共用していたため、カスタムバイクらしい鼓動感やギア変速感、オープンエアの風切り音が不足していた。
   - **修正**: `SoundManager` に四輪車バスから独立した常設の**カスタムバイク専用 45° Vツイン Web Audio バス**（毎フレームアロケーションゼロ）を新設。
     - **アイドリング時のVツイン鼓動感**: 720°サイクル内の `0°`（前気筒）と `315°`（後気筒＝0.4375周期、次爆発まで405°）の不等間隔燃焼パルス＋8サイクル有機タイミング揺らぎ＆ローピングを焼き込んだ循環 `AudioBuffer`（`createVTwinExhaustPulseBuffer`）を RPM 連動 `playbackRate` で再生し、ハーレー特有の低い「ドコッ・ドコッ…」脈動を iPad 内蔵スピーカーでも明瞭に再現。
     - **吹け上がり＆5速ギア変速感**: 実速度＆スロットル開度連動の5速シーケンシャルギア（シフトアップ時の約95ms点火カットディップ・回転ドロップ、アクセルオフ/シフトダウン時の排気アフターバーブル）と、非対称ソフトサチュレーター（`WaveShaperNode`）・動的マフラーレゾナンスフィルター・完全5度デチューンのカム/吸気うなりオシレーターを組み合わせ、荒々しく伸びのある加速音を構築。
     - **高速走行時の風切り音＆ロードノイズ**: 14km/h超から立ち上がり 80〜135km/h で帯域が `360Hz → 1480Hz` へ広がるバイク専用オープンエア風切り音バスと二輪ロードノイズを統合。既存の iPad WebKit 同期アンロック・ミュートボタン・バックグラウンド遷移・`dispose()` と完全連動。

#### 変更ファイル一覧
- `src/world/g2GlbEnhancements.ts`（破損 `RailingDouble_Railing_0` 6箇所およびコライダー撤去）
- `src/world/japaneseProps.ts`（西外周内側ガードレールのガソリンスタンド前開口分割、`InstancedMesh` `frustumCulled = false`）
- `src/world/expandedWorld.ts`（公園外周柵 `InstancedMesh` `frustumCulled = false`）
- `src/world/cityLayout.ts`（`excludeNodeNames` / `rawGroundY` / `groundSurfaceY` / `localColliders` 追加、BUSTER BROWN 2店舗および全住宅16棟の接地＆構造物OBB最適化）
- `src/world/cityBuilder.ts`（不要ノード除外・実地面基準接地・分割構造物OBB登録＆`dispose()`一括解放対応）
- `src/audio/soundManager.ts`（カスタムバイク専用45° Vツイン排気パルス＋5速ギア変速＋非対称サチュレーション＋高速風切り音バス新設）
- `src/ui/DebugHud.tsx`（Phase 5-Fix1 表記更新）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-G2c（街中のプロシージャル自販機を既存GLB自販機へ全面統一）
- **実施日**: 2026-11-28
- **コミットID**: `7ca0eb4`（`7ca0eb48856bbb9abee112fb68420743230911e3`）
- **GitHub Actions Run ID**: `46147091783`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（既存自販機GLBの構造・負荷検証・コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画＆夜間発光確認＝状態C・OBB衝突＆昼夜遷移動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **既存自販機 GLB（`public/assets/props/japanese_inspired_vending_machines.glb`）の負荷検査**:
   - ファイルサイズ `1,485.3 KB`、6×1024px JPEG テクスチャ、4マテリアル・4プリミティブ・合計 **14,006 Tris**（2台セット構成：`Vending_machine_1` = **6,992 Tris**（本体6,990＋ガラス2）、`Vending_machine_2` = **7,014 Tris**（本体7,012＋ガラス2））。
   - 本体マテリアル（`vending_machine` / `vending_machine.001`）がネイティブ `emissiveTexture` を備え、前面ガラス（`glass` / `glass.001`）が `+X` 側に配置されていることを確認。
   - 単体2種を `InstancedMesh` 4ドローコールで10基配置しても合計 **70,030 Tris**・`castShadow = false`・**VRAM増分 0 MB**（既存ロード済みジオメトリ＆マテリアルを直接共有）であり、M1 iPad Air（8GB）60FPS に十分軽量であることを確認。
2. **プロシージャル自販機10基の全面削除と既存 GLB 自販機への差し替え（`src/world/cityBuilder.ts`, `src/world/japaneseProps.ts`, `src/world/cityLayout.ts`, `src/engine/scene.ts`）**:
   - `CityBuilderHandle.getSharedTemplate(url, category)` を追加し、`cityBuilder` が既に読み込む `japanese_inspired_vending_machines.glb` のテンプレート Promise・ジオメトリ・マテリアルを `japaneseProps` 側と完全共有（重複ダウンロード・テクスチャ二重確保ゼロ）。
   - `japaneseProps.ts` の簡易箱型自販機10基（`BoxGeometry` 本体/天板/ゴミ箱＋`PlaneGeometry` ディスプレイ＋`createVendingDisplayMaterial` CanvasTexture 6枚）を完全削除し、同10箇所（市街地歩道6基 `baseY=0.12`・さくら中央公園2基 `baseY=0`・駅前広場2基 `baseY=0`）へ GLB 内2種（`Vending_machine_1` ×5基・`Vending_machine_2` ×5基）を交互配置。
   - GLB 内の前面（`+X` ガラス側）を `-90°` Y回転で `+Z` 前面へ正規化し、底面接地（`min.y = 0`）・実寸高さ `1.85m`（幅約`0.98m`×奥行約`0.77m`）へ統一。各配置箇所の向き（道路／歩道／広場側）と OBB コリジョンを実測寸法で厳密同期。
   - M1 iPad Air 最適化のため、差し替え10基および既存 `cityLayout.ts` の3ペア（`prop_vending_nw/se/sw`）すべてで `castShadow = false` を徹底し、ドローコールを従来の 40〜50 DC から **4 DC（昼）／5 DC（夜）** へ大幅削減。
3. **昼夜切替との自然な連動**:
   - `cityBuilder.ts` の共有マテリアル夜間制御（`vending_machine` / `vending_machine.001` の `nativeEmissive` 強度 `0.40 → 1.45` および `glass` / `glass.001` の暖色発光）が10基すべてへ自動連動。
   - 前面足元の軽量加算グローデカールも10基を 1 DC `InstancedMesh`（昼間非表示・夕方/夜に穏やかに点灯）へ統合し、自然な夜間演出を維持。

#### 変更ファイル一覧
- `src/world/cityBuilder.ts`（`getSharedTemplate` 追加）
- `src/world/japaneseProps.ts`（プロシージャル自販機10基・`createVendingDisplayMaterial` 完全削除、共有 GLB 2種 `InstancedMesh` 4DC 配置＋夜間足元グロー1DC化＋実測 OBB 同期）
- `src/world/cityLayout.ts`（既存 GLB 自販機3ペアの `castShadow = false` 徹底）
- `src/engine/scene.ts`（`cityBuilder.getSharedTemplate` を `buildJapaneseStreetProps` へ連携）
- `src/ui/DebugHud.tsx`（Phase 5-G2c 表示更新）
- `docs/ASSET_MANIFEST.json`（`schemaVersion: 1.9.0`, `g2cVendingUnification` 記録）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-G2b（街路樹・公園の草・芝生のリアル化：アップロード済み草GLB救済＋高精細プロシージャルPBR刷新）
- **実施日**: 2026-11-28
- **コミットID**: `d6c12a0`（`d6c12a05c0f3f6d08118a4df04fcec8ef298be39`）
- **GitHub Actions Run ID**: `46144472925`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **採用ルート**: **オフラインフォールバック（多層アルファ葉カード＋リアル樹皮・芝生PBR刷新 ＋ 既存草GLB救済）**
  - VM環境から `api.polyhaven.com` への外部DNS解決不可のため即座にフォールバックへ切替。
  - `public/assets/buildings/gardening._park._landscape.13.glb` の3D頂点分布を検査した結果、幅17.8mの傾斜生垣フォトグラメトリ単一スラブ（5分割マージ済み・単体樹木ノード不在）と判明したため街路樹抽出を見送り、高精細多層アルファ葉カード＋リアル樹皮・芝生PBRルートを採用。
- **検証ランク**: **状態B**（草GLB救済＆PBR最適化・コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・幹衝突/昼夜/天候動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **既存アップロード済み草GLBの救済・最適化（`public/assets/props/optimized/simple_grass_chunks_opt.glb`）**:
   - 原本 `public/assets/props/simple_grass_chunks.glb`（13.74MB / 76,607 Tris / 11×1024px VRAM約59MB）を上書きせず保管し、不要な巨大地面メッシュ3種（51,979 / 18,478 / 1,531 Tris）を除去して草塊3ノード（`grass_tuft_tall` 37 Tris・`grass_tuft_herb` 31 Tris・`grass_clump_patch` 4,551 Tris、計 **4,619 Tris / -94.0%**）のみを抽出。
   - Three.js r170 非互換の `KHR_materials_pbrSpecularGlossiness` を完全除去し、標準 `pbrMetallicRoughness`＋`alphaMode: "MASK"`（`alphaCutoff: 0.36`, `doubleSided: true`）へ変換。RGBA拡散テクスチャ2枚へアルファブリード色拡張を施した上で全5枚を512px/256px化し、ファイルサイズ **513KB（-96.3%）**・VRAM目安 **約5.93MB（-90.0%）** へ圧縮。
   - さくら中央公園の芝生縁・中央噴水外周・遊歩道沿い・公園四隅ヒーロー草塊（12箇所）・全79本の街路樹＆公園樹木足元（植樹桝内含む）・駅前ロータリー中央芝生アイランド縁へ **3ドローコール `THREE.InstancedMesh`**（`castShadow = false`・衝突判定なし・草丈0.18〜0.42mで視界非遮蔽・ランダム回転＆スケール＆色味差）として配置。
2. **2種の多層アルファ葉カード分岐樹木＆リアル樹皮・芝生PBR刷新（`src/world/vegetationSystem.ts`, `src/world/japaneseProps.ts`, `src/world/expandedWorld.ts`）**:
   - 旧来の直線シリンダー＋凸凹正二十面体3球の樹木を全面廃止し、根張り・有機湾曲幹・主枝5〜6本・亜枝10〜12本と、わずかに湾曲させた3枚交差の多層アルファ葉枝カード（樹冠外向き球面法線72%ブレンド＋内部セルフシャドウAO頂点カラー＋アルファブリード512px PBR）による **2樹種** へ刷新：
     - **ケヤキ風街路樹（`zelkova` / 740 Tris × 52本）**：市街地歩道・駅前広場・外周道路直線へ配置。樹冠下端を `y >= 2.65m`・水平半径 `<= 2.25m` へ抑え車道・歩行者への干渉を完全回避。
     - **公園広葉大樹（`broadleaf` / 856 Tris × 27本）**：さくら中央公園および外周コーナーへ配置。
     - 全79本＋植樹桝（縁石＋培養土）を計 **6ドローコール `InstancedMesh`（合計 61,592 Tris、`castShadow = false`）** で描画し、既存の幹 OBB コライダー（車両・徒歩衝突）を完全維持。
   - 公園芝生および駅前ロータリー中央芝生を **1024px BaseColor＋512px Sobel法線マップ＋512px ラフネスマップ** の高精細シームレス芝生PBRへ刷新（ロータリー低木リングも法線・粗さマップを共有して立体感向上）。
3. **昼夜・天候との自然な調和（`src/world/weather.ts`, `src/engine/scene.ts`）**:
   - 樹木・芝生・最適化草GLBはいずれも自発光ゼロ（`emissiveIntensity = 0`）で昼・夕方・夜・曇り・雨・霧のライティングに自然応答（夜間に不自然に光らない）。
   - `WeatherController.registerVegetationMaterial` を追加し、雨天時は植生が路面ほど鏡面化せず「わずかに暗くしっとり湿る」自然な質感変化と晴天復帰時の原状復元を実装。

#### 変更ファイル一覧
- `public/assets/props/optimized/simple_grass_chunks_opt.glb`（新規作成：513KB / 4,619 Tris / r170標準PBR / 512px）
- `src/world/vegetationSystem.ts`（新規作成：1024px芝生PBR・512px樹皮＆葉枝カードPBR・2種多層アルファ葉カード樹木・最適化草GLB 3DC `InstancedMesh` 配置）
- `src/world/japaneseProps.ts`（旧球体樹木を廃止し2種リアル樹木へ差し替え・樹木座標＆植生マテリアル公開・既存幹OBB維持）
- `src/world/expandedWorld.ts`（公園＆ロータリー芝生を高精細PBR化・低木リング質感向上・`grassMaterial` 公開）
- `src/world/weather.ts`（植生向け自然な雨天湿り表現 `registerVegetationMaterial` 追加）
- `src/engine/scene.ts`（`buildG2bOptimizedGlbGrass` 統合・芝生/樹木/草GLBの天候連動・`dispose` 解放）
- `src/ui/DebugHud.tsx`（Phase 5-G2b 表示更新）
- `README.md`（最適化草GLB派生版のCC-BY-4.0クレジット追記）
- `docs/ASSET_MANIFEST.json`（`simple_grass_chunks_opt` 登録・`gardening` 検査結果更新・`schemaVersion: 1.8.0`）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-G1 / 5-G2（新規GLB全件棚卸し ＋ 既存エリア5素材の軽量化前処理＆GLB差し替え・景観リアル化）
- **実施日**: 2026-11-27
- **コミットID**: `bf8a7c8`（`bf8a7c808425ab71c37ef3591fa51fcc166a8a99`）
- **GitHub Actions Run ID**: `46032215028`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（GLBバイナリ構造検査・5素材テクスチャ512px化＆不要ノード/Instancing除去・コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・ドライブイン走行/衝突/夜間発光動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **PHASE 5-G1（未導入・新規GLB全31件のバイナリ検査・A/B/C仕分け）**:
   - リポジトリ内全62件のGLBおよびGoogle Driveを確認し、新規追加20件＋既存`approved`未導入11件の計31件をポリゴン数・テクスチャ解像度・VRAM目安・実寸・ノード構造・拡張機能（`EXT_mesh_gpu_instancing` / `KHR_materials_pbrSpecularGlossiness` / `KHR_materials_unlit`）で全件解析し、`docs/ASSET_MANIFEST.json`（`schemaVersion: 1.7.0`）へ反映。
2. **PHASE 5-G2 前処理（M1 iPad Air 8GB 最適化：5素材合計 63.16MB → 5.21MB / -91.8%、VRAM目安 約495MB → 62.6MB / -87.4%）**:
   - `public/assets/props/park_bench.glb`: `4.58MB → 0.47MB`（-89.6%）、2,896 Tris、全6枚512px化（VRAM ~8.0MB）。
   - `public/assets/props/park_facility_asset.glb`: `9.35MB → 1.08MB`（-88.4%）、巨大草地面 `Plane_grass_0` を除去し56,616 Tris、全12枚512px化（VRAM ~15.0MB）。
   - `public/assets/buildings/small_red_gas_station.glb`: `8.66MB → 1.06MB`（-87.8%）、進入不可の店内高ポリ棚3ノード（139,814 Tris＋3×1024px）および `EXT_mesh_gpu_instancing` 缶ノード（6体）を除去し `372,476 → 231,918 Tris`（-37.7%）、全15枚512px/256px化（VRAM ~10.3MB）。※VM内にDracoデコーダ／Blender非搭載のためメッシュ単体のさらなるDecimate（4万Tris化）は今後の任意最適化項目として記録。
   - `public/assets/buildings/super_low-poly_background_buildings.glb`: `17.82MB → 1.68MB`（-90.6%）、4,781 Tris、遠景用にBaseColor 512px・Normal/MR 256px化（VRAM ~20.0MB）。
   - `public/assets/props/road_pack_not_including_the_road.glb`: `22.75MB → 0.92MB`（-96.0%）、`StreetLampDouble_Lamp_0` と `RailingDouble_Railing_0` の2ノード（16,088 Tris）のみ抽出し `EXT_mesh_gpu_instancing`・24不要ノード・32不要テクスチャを完全除去、全7枚512px化（VRAM ~9.3MB）。
3. **既存エリアへのGLB差し替え＆景観リアル化（`src/world/g2GlbEnhancements.ts`, `src/world/expandedWorld.ts`, `src/engine/scene.ts`, `src/ui/DebugHud.tsx`）**:
   - **公園＆駅前広場ベンチ全14脚のGLB差し替え**: `expandedWorld.ts` の簡易木製ベンチ14脚（既存OBBコライダー維持）を `park_bench.glb` ベースの `InstancedMesh`（2ドローコール、`frustumCulled = false`、`castShadow = false`）へシームレス差し替え。
   - **さくら中央公園の遊具・東屋・ゲート灯配置**: `park_facility_asset.glb` からブランコ・滑り台・東屋×2・公園ゲート灯×2を分離正規化し、樹木・遊歩道・噴水・コインと非干渉な芝生4象限（`(32,-108.8)`, `(78,-108.8)`, `(32,-95.2)`, `(78,-95.2)`）および北ゲート両脇へOBBコライダー付きで配置。
   - **ドライブイン可能なガソリンスタンド新設**: `small_red_gas_station.glb` を外周西ストレート沿いの空き区画 `(-101, -76)` へ道路向き配置（`Plane_asphalt_0` 基準の厳密接地＋`polygonOffset`）。店舗棟と給油機アイランドに分割したOBBコライダーによりキャノピー下を車両・徒歩で通行可能とし、キャノピー照明・給油機ディスプレイ・1基の軽量 `PointLight`（`castShadow = false`）を昼夜切替へ完全連動。
   - **4方向遠景ビル群スカイライン**: `super_low-poly_background_buildings.glb` をマップ外周 `±218m` の4方向へ配置（衝突なし・影オフ・夜間窓発光連動）し、カメラ `far` を `480m → 560m` へ拡張。
   - **高精細道路小物抜粋配置**: `road_pack_not_including_the_road.glb` よりダブル街灯4基（夜間発光連動）＋反射板付きスチールガードレール6箇所を駅前広場ゲート・ガソリンスタンド前・外周東アプローチへOBBコライダー付きで配置。

#### 変更ファイル一覧
- `public/assets/props/park_bench.glb`（512px最適化：4.58MB → 0.47MB）
- `public/assets/props/park_facility_asset.glb`（不要地面除去＆512px最適化：9.35MB → 1.08MB）
- `public/assets/buildings/small_red_gas_station.glb`（内装高ポリ棚＆Instancing除去＋512px最適化：8.66MB → 1.06MB）
- `public/assets/buildings/super_low-poly_background_buildings.glb`（512px/256px最適化：17.82MB → 1.68MB）
- `public/assets/props/road_pack_not_including_the_road.glb`（2ノード抜粋＆Instancing除去＋512px最適化：22.75MB → 0.92MB）
- `src/world/g2GlbEnhancements.ts`（新規作成：5素材の非同期ロード・Instancedベンチ差し替え・遊具/ガソリンスタンド/遠景/道路小物配置・昼夜発光＆OBBコリジョン統合）
- `src/world/expandedWorld.ts`（`EXPANDED_BENCH_PLACEMENTS` エクスポート・`setProceduralBenchesVisible` 追加）
- `src/engine/scene.ts`（`buildG2GlbEnhancements` 統合・カメラ `far` 560m化・昼夜 `setNightFactor` 同期・`dispose` 解放）
- `src/ui/DebugHud.tsx`（Phase 5-G2 表示更新）
- `docs/ASSET_MANIFEST.json`（G1全20新規素材登録＋G2最適化5素材の実測値反映、`schemaVersion: 1.7.0`）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-B2（車両の爆発炎上演出のリアル化＆スポーツカー前後の表示崩れ修正）
- **実施日**: 2026-11-27
- **コミットID**: `983879c`（`983879cbc514f9baa6d37ee66f6d155385939a4a`）
- **GitHub Actions Run ID**: `46011105634`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでのスポーツカー前後表示＆5段階炎上爆発の描画確認＝状態C・車体跳ね上がり/破片バウンド/鎮火リスポーン動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **乗れるスポーツカー（1975 Porsche 911 930 Turbo）前後の表示異常の原因特定と修正（`src/vehicle/vehicleConfig.ts`, `src/vehicle/vehicleModel.ts`, `src/vehicle/vehicleLights.ts`, `src/vehicle/vehicleDamageVisuals.ts`）**:
   - **原因1（GLB内蔵ベイク影プレーンによるBBox膨張＆前後飛び出し）**: `free_1975_porsche_911_930_turbo.glb` 内部に 4 頂点の平面ベイク影メッシュ（`Plane.015_62` / `Object_140`、`material_0`、`Y = 0.016`、`Z: -2.15..+2.15`）が含まれており、車体実寸が約 22% 縮小された上に前後へ暗い半透明シートが突き出し、さらに正規化寸法（`L=4.30m, W=2.15m`）が実ボディ（`L=3.37m, W=1.49m`）より大きく膨張していた。
   - **原因2（汎用角型ライトボックスの宙浮き飛び出し＆アンテナによる高さ膨張）**: `createVehicleLightRig` が膨張後 BBox の両端（`z = ±length * 0.482`）に角型 `BoxGeometry` を配置していたため、車体前後から約 38〜40cm 離れた空中に灰・赤の箱が浮く状態になっていた。またフェンダーアンテナ（`Object_49` / `Object_76`）により垂直 BBox が `1.648m`（ルーフ実高 `1.264m`）へ膨らみ、さらにクリアコート層（`coat`）がガラス扱い（`0.35x` 変形）となって衝突変形時に塗装と乖離する問題もあった。
   - **修正内容**:
     - `HeroVehicleConfig` に `excludeNodeNames`・`bodyHeightOverrideMeters`・`lightLayout` を追加し、`loadHeroVehicle` で BBox 計測前に `Plane.015_62` / `Object_140` を完全除去＆破棄（車体が本来の `4.30m × 1.91m`・タイヤ径 `0.63m` で正確接地）。
     - `bodyHeightOverrideMeters: 1.27` によりエンジン煙・炎上・擦り傷パッチ・前方 `SpotLight` の高さをポルシェの低い車体形状へ一致。
     - `VehicleLightRig` へ丸型フロントレンズ（チルト `-0.32 rad`）・曲面追従リアテール・`hideMeshWhenOff: true` を実装し、ポルシェ実測レンズ座標（フロント `x=±0.639, y=0.633, z=1.855` / リア `x=±0.49, y=0.530, z=-1.964`）へ精密埋め込み（昼消灯時は GLB 本来のレンズを表示、夕方・夜に自然な発光＆破損点滅）。
     - `VehicleDamageVisualController` でクリアコート（`coat`）をガラス除外対象から外してボディ塗装と 1:1 同時変形させ、擦り傷パッチのクランプ範囲も曲面フェンダーに合わせて適正化。
2. **リアルな 5 段階ダメージ進行〜爆発炎上・飛散破片・車体跳ね上がり・鎮火フェードアウト＆自動リスポーン（`src/vehicle/vehicleDamageEffects.ts`, `src/vehicle/vehicleController.ts`, `src/vehicle/vehicleDamageVisuals.ts`, `src/audio/soundManager.ts`, `src/engine/scene.ts`, `src/ui/DebugHud.tsx`）**:
   - **高品質プロシージャル `CanvasTexture`（箱・球パーティクル廃止）**: 起動時にオフスクリーン Canvas で「柔らかい炎用（中心白→黄→オレンジ→赤橙→透明、多層ローブ）」「濃い煙用（20パフのノイズ雲状、エッジ完全透明マスク）」「火花用（細長い発光ストリーク）」を生成。炎・火花は `AdditiveBlending`（`depthWrite: false`・速度方向配向＆寿命色遷移）、煙は `NormalBlending`（回転ビルボード＋風ドリフト）で各 1 ドローコール描画。
   - **5段階ダメージ進行**:
     1. **軽傷（HP 70%以下）**: ボンネット／エンジン部から細い白煙が街の風に流されながら上昇。
     2. **中傷（HP 45%以下）**: 濃いグレー〜黒煙へ変化し増量、走行中の路面に光沢のある黒いオイル漏れ痕が点々と残り、時折エンジン付近からパチパチ火花が散る。
     3. **炎上直前（HP 15%以下〜0%）**: ボンネットから赤い火柱と黒煙が吹き出し、約 2.5 秒間の緊急警告音とともに火勢・照り返しが急拡大（脱出猶予）。
     4. **大爆発の瞬間**: 0.25 秒で鋭く減衰する強いオレンジ閃光 `PointLight`（常設・影オフ）＋地面付近へ広がる半透明衝撃波リング＋強化カメラシェイク＋サブベース追加の重低音爆発音（Web Audio）。さらに爆発衝撃で**車体自体が宙へ跳ね上がって傾き、ドスンと地面へ落下バウンドする物理リアクション＆着地音（`playBlastThud`）**、およびタイヤ・ボンネット片・バンパー片・大小金属破片（計 16〜22 個、一部煙の尾付き）が放射状に吹き飛び地面で 1〜2 回バウンド＆転がる演出を `InstancedMesh` 4 ドローコール・プール再利用・`castShadow = false` で実装。
     5. **炎上継続〜鎮火＆自動リスポーン**: 爆発後も黒焦げ残骸が約 7.6 秒間激しく燃え続け（多層の炎＋高く立ち昇る黒煙＋火の粉＋常設 1 基の揺らぐ赤オレンジ `PointLight` による路面照り返し）、7.6〜9.5 秒で鎮火、9.5〜10.5 秒でスムーズにフェードアウトしたのち、近くの安全な道路上へ新品車両が自動リスポーン。

#### 変更ファイル一覧
- `src/vehicle/vehicleLights.ts`（`VehicleLightLayout`・丸型前照灯/チルト・曲面テール・`hideMeshWhenOff` 追加）
- `src/vehicle/vehicleConfig.ts`（`excludeNodeNames` / `bodyHeightOverrideMeters` / `lightLayout` 追加、Porsche 911 Turbo 修正設定）
- `src/vehicle/vehicleModel.ts`（不要 GLB ノード事前除去＆破棄、実効車体高反映、カスタムライトレイアウト連携）
- `src/vehicle/vehicleDamageVisuals.ts`（クリアコート 1:1 変形修正、擦り傷クランプ適正化、炎上赤熱グロー＆鎮火フェードアウト対応）
- `src/vehicle/vehicleDamageEffects.ts`（炎・ノイズ煙・速度配向火花 CanvasTexture、回転ビルボード、4種 InstancedMesh バウンド飛散破片＋煙の尾、0.25秒閃光＆揺らぎ炎上 PointLight プール）
- `src/vehicle/vehicleController.ts`（HP 70%/45%/15% の5段階進行、爆発時車体跳ね上がり＆傾き落下バウンド物理、10.5秒炎上継続〜鎮火〜フェードアウト〜自動リスポーン制御）
- `src/vehicle/index.ts`（`VehicleLightLayout` 型エクスポート追加）
- `src/audio/soundManager.ts`（重低音サブベース追加の爆発音強化、跳ね上がり落下着地音 `playBlastThud` 追加）
- `src/engine/scene.ts`（常設炎上揺らぎ PointLight 集約制御、着地音＆二次シェイク連動、自動復帰メッセージ更新）
- `src/ui/DebugHud.tsx`（Phase 5-B2 表示更新）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-B（リアル車両ダメージ・オイル漏れ・爆発炎上＆自動リスポーン）
- **実施日**: 2026-11-26
- **コミットID**: `338ddef`（`338ddefc7178c06731a441e4984df6d4e39dc1a2`）／ `3d5d3df`（`3d5d3df45ea17bb84320eca34ae0145b6f222a56`）
- **GitHub Actions Run ID**: `45809235343`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの3車種凹み/傷/煙/オイル漏れ/爆発描画確認＝状態C・衝突ダメージ/緊急脱出/自動リスポーン動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **スピード＆入射角連動の衝突判定と耐久度（HP 100%〜0%）・状態インジケーター（`src/world/collisionWorld.ts`, `src/vehicle/vehicleController.ts`, `src/ui/TouchControls.tsx`, `src/camera/thirdPersonCamera.ts`, `src/audio/soundManager.ts`）**:
   - `CollisionWorld.resolveVehicleCollision` を拡張し、建物・ガードレール・街灯・AI交通車両・駐車車両・外周壁との衝突ワールド座標 `(contactX, contactZ)` と衝突対象IDを返すよう改良。
   - 乗用車（Innova）・スポーツカー（Porsche 911 Turbo）・バイク（Harley Custom Bike）の3車種すべてに耐久度（`100%〜0%`）を実装し、衝突速度と入射角から衝撃エネルギーを算出（軽い接触＝小ダメージ、高速正面衝突＝大ダメージ、連続多段ヒット防止クールダウン付き）。
   - 衝突瞬間に金属火花パーティクル・Web Audio 手続き型の金属衝突音（低中音インパクト＋金属リンギング倍音＋バンドパスクラッシュノイズ）・カメラ衝撃シェイク（`ThirdPersonCamera.addShake`）を発生。
   - スピードメーター内下部へ車/バイク別のコンパクトな車両状態アイコン・状態ラベル（`良好`/`損傷`/`重破`/`エンジン不調`/`発火危険!`）・HP％・カラー耐久度ゲージを配置。
2. **リアルな段階的損傷ビジュアルとオイル漏れ（`src/vehicle/vehicleDamageVisuals.ts`, `src/vehicle/vehicleDamageEffects.ts`, `src/vehicle/vehicleLights.ts`, `src/vehicle/vehicleModel.ts`）**:
   - **車体メッシュの局所変形（凹み）**: 初期化時に回転車輪を除く全ボディメッシュの初期頂点配列・初期法線配列および `bodyGroup` ローカル座標キャッシュを保持。衝突時に衝撃点周辺の頂点をコサイン減衰＋微細しわで衝撃方向へ実際に凹ませ、リスポーン時は初期頂点配列から新品ボディへ完全復元する仕組みを実装。
   - **傷・汚れ・煤（すす）・ライト破損**: 損傷度に応じてボディマテリアルの `roughness` 増加・煤暗化を天候の雨濡れ質感（5-A `rainAmount`）と競合なく合成適用し、衝突面付近へ共有プロシージャル256pxテクスチャの擦り傷/煤パッチを配置。`VehicleLightRig` の左右ヘッドライトを独立制御化し、中破（HP 62%以下）で片側ヘッドライトがチカチカ点滅、重破（HP 35%以下）で片側完全消灯＋もう片側不安定点滅（前方 `SpotLight` にも連動）、発火/全損で全灯消灯となるよう実装。
   - **煙・火花・路面オイル漏れ・エンジン不調**:
     - 耐久70%以下：エンジン付近から薄い白煙パーティクル（1ドローコール固定プール `THREE.Points`）が上昇。
     - 耐久40%以下：濃い黒煙＋時折散る小さな火花（1ドローコール固定バッファ `THREE.LineSegments`）に加え、走行中の路面上に黒いオイル漏れ痕（固定容量96枚のリングバッファ `THREE.InstancedMesh`・1ドローコール・`polygonOffset` 付き）を点々と残す設計とした。
     - 耐久30%以下：エンジン不調による最高速のわずかな低下（最大18%減）・加速息継ぎ・速度連動のわずかなステアリングブレを追加。
3. **爆発炎上・緊急脱出・約9秒後の近接道路自動リスポーン（`src/vehicle/vehicleController.ts`, `src/player/playerController.ts`, `src/engine/scene.ts`, `src/ui/Minimap.tsx`, `src/App.tsx`, `src/index.css`）**:
   - HP 0% 到達で車体が激しく発火し、約 **2.5秒間** の緊急警告音（ピピピピ…、爆発直前へ向けテンポアップ）と画面警告バナーを表示（発火中は速度制限なしで「脱出！」ボタンから即飛び降り可能）。
   - カウントダウン終了で大爆発（64粒火球・46粒爆発黒煙・72本火花・衝撃波リング・常設影オフ `PointLight` フラッシュ・路面焦げ跡・多層 Web Audio 爆発音・大カメラシェイク）を起こし、黒焦げ残骸（運転不可）へ移行。
   - 爆発時にまだ乗車中だった場合は自動で車外へ緊急脱出（`PlayerController.triggerEmergencyEject` による吹き飛びホップ＆着地モーション＋非グロテスクなオレンジ琥珀ビネットフラッシュ）。
   - 全損から **約9秒後**（8〜10秒）にプレイヤー近くの安全な道路上（`findNearestSafeRoadPose`、プレイヤー直上回避保護付き）へピカピカの同型車両（HP100%・凹み/傷/ライト完全復元）を自動スポーンし、通知トーストとミニマップ通常アイコン復帰を自動連動。

#### 変更ファイル一覧
- `src/vehicle/vehicleDamageVisuals.ts`（新規作成：車体頂点局所デフォーム＆復元・傷/煤/黒焦げ＆雨濡れ合成・擦り傷デカールパッチ・破損ヘッドライト点滅制御）
- `src/vehicle/vehicleDamageEffects.ts`（新規作成：共有固定バッファ火花 `LineSegments`・煙/炎カスタムシェーダ `Points`・96枚リングバッファ路面オイル漏れ/焦げ跡 `InstancedMesh`・衝撃波リング＆常設爆発フラッシュ）
- `src/world/collisionWorld.ts`（`VehicleCollisionResult` へ衝突ワールド座標 `contactX`/`contactZ` および `hitColliderId` 追加）
- `src/vehicle/vehicleLights.ts`（左右ヘッドライト独立マテリアル化・破損点滅/消灯用 `setDamageMultipliers` 追加）
- `src/vehicle/vehicleModel.ts`・`src/vehicle/index.ts`（`VehicleDamageVisualController` 統合・新規型/クラスエクスポート）
- `src/vehicle/vehicleController.ts`（3車種耐久度・速度＆入射角連動衝撃計算・局所凹み連携・HP30%以下エンジン不調＆ステアブレ・白煙/黒煙/火花/オイル漏れ/発火2.5秒/大爆発/9秒後完全修復リスポーン管理）
- `src/camera/thirdPersonCamera.ts`（衝突＆爆発カメラシェイク `addShake` 追加）
- `src/player/playerController.ts`（爆発時自動緊急脱出ホップ＆着地演出 `triggerEmergencyEject` 追加）
- `src/audio/soundManager.ts`（金属衝突音強化・発火緊急警告音 `playFireWarningBeep`・多層爆発衝撃音 `playExplosion` 追加）
- `src/engine/scene.ts`（`VehicleDamageEffects` 統合・全車両ダメージライフサイクル＆緊急脱出＆近接安全道路自動リスポーン・破損ヘッドライト `SpotLight` 連動・ミニマップ残骸/発火同期）
- `src/ui/TouchControls.tsx`・`src/ui/Minimap.tsx`・`src/ui/DebugHud.tsx`・`src/App.tsx`・`src/index.css`（スピードメーター内コンパクト耐久度ゲージ＆車/バイクアイコン・発火警告バナー・緊急脱出ビネットフラッシュ・自動復帰トースト・ミニマップ残骸/発火/復帰表示・Phase 5-B HUD更新）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 5-A（天候切替システム：晴れ・曇り・雨・霧 ＋ 濡れた路面・車体 ＋ 手続き型雨音）
- **実施日**: 2026-11-26
- **コミットID**: `9445f31`（`9445f3146a80837bffb86711da6c7d3cdb048b55`）
- **GitHub Actions Run ID**: `45791555151`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・リモートCIでの `tsc` 型チェック＆`vite build`・GitHub Pagesデプロイ成功／実ブラウザでの4天候×昼夕夜描画確認＝状態C・天候遷移/雨粒/濡れ路面/雨音再生＆停止の動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **ワンタップ天候切替 UI（`src/App.tsx`, `src/index.css`, `src/ui/DebugHud.tsx`）**:
   - 画面上部・時間帯切替＆音声ミュートボタン直下（ミニマップ左隣の空き領域、`top: 64px`, `right: 164px`, `height: 44px`）に、タップごとに **`晴れ（SUNNY）` → `曇り（CLOUDY）` → `雨（RAIN）` → `霧（FOG）`** を循環切替できるピル型ボタン（`.weather-btn`）を追加。
   - 中央HUDやカメラ操作領域を圧迫せず、既存ボタンとの間隔を確保して iPad 横画面タッチ時の誤タップを防止。開閉式デバッグHUDへ現在天候表示と `Phase 5-A` 表記を追加。
2. **4種類の天候ビジュアルと昼・夕方・夜の掛け合わせ（`src/world/weather.ts`, `src/world/timeOfDay.ts`, `src/world/environment.ts`）**:
   - `WeatherController`（`src/world/weather.ts`）を新規作成し、ゼロアロケーション指数補間の `WeatherLightingModifier` を `TimeOfDayController` へ渡すことで、**晴れ・曇り・雨・霧 × 昼・夕方・夜（全12通り）**を既存の街灯・信号・建物窓・車体ライト点灯ロジックと破綻なく連動させた。
   - 初期状態から一貫して `THREE.FogExp2` を使用し（天候切替時の WebGL2 シェーダ再コンパイルを回避）、スカイドームシェーダへ `#include <tonemapping_fragment>` / `#include <colorspace_fragment>` を追加して霧色と空の地平線が継ぎ目なく溶け合う設計とした。
   - **晴れ（SUNNY）**: 従来のクリアな空・日差し・昼間 HDRI 背景・軽量フォグを維持（他天候から戻った際に HDRI 背景も自動で復帰）。
   - **曇り（CLOUDY）**: 空・背景を曇天トーンへシフトし、太陽光（`DirectionalLight`）を `0.42` 倍へ弱めつつ環境光（`HemisphereLight`）を `1.22` 倍へ引き上げ。
   - **雨（RAIN）**:
     - やや暗い曇天ベースライティング＋日中雨天時の車両ヘッドライト補助点灯（`headlightFloor: 0.65`）で濡れた路面への映えを強化。
     - カメラ前方寄り周辺に追従する **850粒・1ドローコールの軽量雨粒 `THREE.LineSegments`**（固定 `Float32Array` バッファ再利用、`castShadow = false`、雨天以外では完全非表示＆更新スキップ）を実装。
     - **濡れた路面・車体表現**: 雨天時のみ共有 `asphaltMaterial`（`roughness: 0.92 → 0.24`, `metalness: 0.04 → 0.16`, `envMapIntensity: 1.0 → 1.50`）・`pavementMaterial`（`roughness: 0.86 → 0.34`）および全車両（運転可能3台・AI交通4台・駐車車両4台）のボディマテリアル（`roughness` 下限 `0.22`、タイヤ `0.35`）を滑らかに濡れ質感へ変化させ、他天候へ戻すと元の値へ完全復元（SSR・Reflector・影追加は一切不使用）。
   - **霧（FOG）**: `FogExp2` 密度を `0.0185` まで引き上げ、時間帯別の霧色（昼の乳白霧・夕方の暖色霧・夜の青灰霧）へ空と背景をなじませて視界が霧に包まれる表現を実現（日中霧時はヘッドライト補助点灯 `0.55`）。
3. **Web Audio 手続き型「雨音」連動（`src/audio/soundManager.ts`）**:
   - 既存の iPad WebKit 同期アンロック済み `AudioContext`・`masterGain`（ミュート・コンプレッサー・バックグラウンド復帰）および共有ノイズバッファ（`pinkNoiseBuffer` / `whiteNoiseBuffer`）を再利用。
   - ピンクノイズの穏やかな雨ベース（`420Hz〜2900Hz`＋低速 LFO 揺らぎ）＋ホワイトノイズの高域雨粒感（`2400Hz` バンドパス）で構成した軽量フィルターバスを構築し、`setRainActive(true)` でフェードイン再生、他天候へ切り替わると滑らかにフェードアウトしたのちソースを完全停止（非雨天時はオーディオ CPU 負荷ゼロ）。

#### 変更ファイル一覧
- `src/world/weather.ts`（新規作成：4天候プリセット補間・850粒固定配列雨粒 `LineSegments`・濡れた路面＆車体マテリアル可逆調整）
- `src/world/timeOfDay.ts`（`WeatherLightingModifier` 統合・`THREE.FogExp2` 統一・トーンマップ一致スカイドーム・昼晴天 HDRI 背景の確実な復帰）
- `src/world/environment.ts`（初期フォグを `THREE.FogExp2` 化・`setDayHdriBackgroundVisible` の実表示成否返却）
- `src/world/cityBuilder.ts`・`src/traffic/trafficManager.ts`（駐車車両および AI 交通車両ロード完了時の濡れマテリアル登録フック追加）
- `src/audio/soundManager.ts`（雨天時限定ループ再生・フェードイン/フェードアウト＆完全停止の手続き型雨音 `setRainActive` 追加）
- `src/engine/scene.ts`（`WeatherController` 統合・道路＆全車両登録・`cycleWeather` 公開・雨音連動・リソース解放）
- `src/App.tsx`・`src/index.css`・`src/ui/DebugHud.tsx`（ワンタップ天候切替ボタン・4天候アイコン＆テーマ・デバッグHUD天候表示追加）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 4-B（コイン収集・チェックポイントタイムアタック・専用効果音・車体復帰ボタン・ミニマップ連動・記録自動保存のまとめ実装）
- **実施日**: 2026-11-26
- **コミットID**: `083df60`（`083df60f27afad163596fcf97cdbb00fa916ff61`）
- **GitHub Actions Run ID**: `45777859931`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザでの3Dコイン＆発光ゲート描画確認＝状態C・コイン獲得/タイムアタック計測/効果音再生/車体復帰/localStorage保存の動作確認＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **街中＆公園のゴールドコイン収集システム（`src/gameplay/collectibles.ts`）**:
   - 市街地（10枚）・都市公園「さくら中央公園」（8枚）・駅前ロータリー広場（6枚）・外周道路ループ（14枚）の計 **38枚** を建物・駐車車両・街路樹・ベンチ・噴水と干渉しない位置へバランスよく配置。
   - M1 iPad Air 60FPS 維持のため全38枚を `THREE.InstancedMesh` 2ドローコール（本体円盤＋立体リム）のみで描画し、毎フレームの回転・上下浮遊・取得ポップ演出の行列更新を `Float32Array` 直接書き込みのゼロアロケーションで実装（夜間時間帯は `setNightFactor` で輝きを自動強化）。
   - 徒歩・乗用車・スポーツカー・バイクのいずれでも獲得可能とし、160km/h 走行時でも取りこぼさない前フレーム〜現在位置の2D線分距離判定を採用。取得済みコインは **60秒後の自動再出現** および画面上部HUDの **`再配置` ボタン** で即座に再配置可能とし、累計獲得枚数は `localStorage`（`my3dgame.coins.totalCollected`）へ自動保存。
2. **チェックポイント・タイムアタック（`src/gameplay/timeAttack.ts`）**:
   - 駅前広場入口（`(0, 80)`、南向き）に半透明の発光リング＋左右の光柱＋遠距離ビーコン柱＋路面ガイドリング＋浮遊ラベルスプライトで構成された **START ゲート** を設置（常時1基のゲートグループを再利用しドローコールを最小化）。
   - START ゲート通過で自動開始し、外周道路ループ〜市街地を巡る全 **8箇所**（外周南東・東2箇所・さくら中央公園前・外周北西・外周西・市街地西幹線・市街地南幹線 GOAL）の次ゲートが順番に出現。
   - プレイ中は画面上部に経過タイム（`MM:SS.cc`）・残りゲート数・`再挑戦`（スタート直前 `(0, 66)` へ安全リスポーン）・`中断` ボタンを表示。ゴール時はクリアタイムとお祝いカードを表示し、自己ベスト更新時は `localStorage`（`my3dgame.timeAttack.bestTimeMs`）へ自動保存してゴールド発光のお祝い演出を表示。
3. **ミニマップ連動＆ワンタップ「車体復帰（スタック脱出）」ボタン（`src/ui/Minimap.tsx`, `src/gameplay/vehicleRecovery.ts`, `src/vehicle/vehicleController.ts`）**:
   - `MinimapSnapshot` をゼロアロケーションで拡張し、通常時は近くの未取得コインをゴールドの小さな点＋STARTゲートを緑マーカーで表示、タイムアタック中は「次の目標ゲート」を脈動リング（レーダー外は外周方向矢印マーカー）で強調表示。
   - 車両・バイク運転中のみ画面上部へ小型の **`復帰`** ボタンを表示し、タップすると中央幹線・外周道路ループ（直線＋R42コーナー）・駅前ロータリーの中から現在位置に最も近い車道上の安全な空き位置・正しい進行方向（日本の左側通行基準）へ瞬時にリスポーンし、カメラも背面へ即座に整列。
4. **専用効果音の追加（`src/audio/soundManager.ts`）**:
   - 既存の iPad Chrome/Safari 対応 Web Audio エンジンへ、`playCoinCollect()`（軽快な2音チャイム `B5→E6`）、`playCheckpointPass(isStart)`（スタート3音チャイム／チェックポイント上昇チャイム）、`playTimeAttackGoal(isNewRecord)`（ゴールファンファーレ＋自己ベスト更新時きらめき音）、および `playVehicleRecover()`（復帰フィードバック音）を低遅延・手続き型で追加。

#### 変更ファイル一覧
- `src/gameplay/collectibles.ts`（新規作成：38枚ゴールドコイン収集・InstancedMeshゼロアロケーション更新・自動/手動再配置・`localStorage` 自動保存）
- `src/gameplay/timeAttack.ts`（新規作成：START＆8チェックポイントタイムアタック・発光リング＋光柱/ビーコン・自己ベスト `localStorage` 保存）
- `src/gameplay/vehicleRecovery.ts`（新規作成：最近接安全車道＆左側通行進行方向探索ヘルパー）
- `src/gameplay/index.ts`（新規作成：gameplay モジュールエクスポート）
- `src/audio/soundManager.ts`（コイン獲得音・チェックポイント通過音・ゴールファンファーレ音・車体復帰音を追加）
- `src/vehicle/vehicleController.ts`（安全リスポーン用 `respawnAt()` 追加）
- `src/ui/Minimap.tsx`（通常時の未取得コイン点・タイムアタック中の次目標ゲート＆レーダー外方向マーカー描画を追加）
- `src/engine/scene.ts`（コイン・タイムアタック・専用効果音・車体復帰・ミニマップ連動の統合およびリソース解放）
- `src/App.tsx`・`src/index.css`・`src/ui/DebugHud.tsx`（画面上部コイン累計HUD・再配置ボタン・運転中車体復帰ボタン・タイムアタックタイマー/中断/再挑戦UI・ゴール＆自己ベスト更新お祝いカード追加）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 4-A 品質調整（夜間ライティング・自販機／看板の発光バランス・外周道路の走行性・公園／プロップ配置の適正化）
- **実施日**: 2026-11-26
- **コミットID**: `fc850e0`（`fc850e00c6e71feb4d7118cd8e35bc3ed2fe6966`）
- **GitHub Actions Run ID**: `45775135997`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード修正・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザでの3D描画・夜間視認性確認＝状態C・高速周回/公園アクセス/発光バランス動作確認＝状態D・iPad Air 第5世代実機検証＝状態Eは未実施）

#### 調整内容
1. **夜間・夕方の視認性と発光（Emissive）バランスの適正化**:
   - `src/world/timeOfDay.ts`: `NIGHT` モードの環境光（`HemisphereLight` 強度 `0.32 → 0.52`、地面色 `0x0d111a → 0x1c2536`）、月明かり（`DirectionalLight` 強度 `0.34 → 0.52`、色 `0x93b8f2`）、`envIntensity`（`0.16 → 0.26`）、およびフォグ距離（`48..210 → 62..245`）を引き上げ、`SUNSET` モードの最低照度・フォグ距離も微調整し、道路白線・歩道境界・建物輪郭が暗闇に沈まず見やすい明るさとした。
   - `src/world/japaneseProps.ts` / `src/world/streetLights.ts` / `src/world/expandedWorld.ts` / `src/world/cityBuilder.ts`: 自動販売機ディスプレイ（`2.1 → 1.18`、発光バックライト `#e8f6ff → #cde4f5`）、店舗袖看板・ファサード看板（`1.85/1.75 → 1.15/1.10`）、街灯ディフューザー（`3.4 → 1.9`）・公園灯（`3.0 → 1.75`）、時計塔・駅看板・バス停標識・GLB建物発光マテリアルの `emissiveIntensity` およびハロー不透明度を統一調整し、白飛びを抑えた自然なネオン・照明バランスとした。
   - `src/engine/scene.ts`: プレイヤー運転車両・バイクの前方 `SpotLight` を照射距離 `46m → 88m`・広がり角 `0.25π → 0.30π`・`penumbra: 0.68`・`decay: 1.25`・照射目標距離 `14/17m → 22/28m`（高さ `0.25m`）・強度 `48/74 → 68/96` へ強化し、夜間高速走行時にも前方のカーブやガードレールを明確に照らせるよう調整。
2. **外周道路の走りやすさとガードレール・標識の干渉解消**:
   - `src/world/collisionWorld.ts` / `src/world/expandedWorld.ts` / `src/world/streetLights.ts`: 外周道路ループを中心線 `±134m`・車道幅 **`16m`**（片側2車線 `4.0m×2`）・コーナー曲率半径 **`R = 42m`** へ拡張・緩やか化し、破線・T字横断歩道・街灯（コーナー含む）を `CITY_METRICS` 基準で自動同期。最高速 `110〜160km/h` のスポーツカーやバイクでも余裕をもって周回可能とした。
   - `src/world/japaneseProps.ts`: 内側・拡張道路のガードレールおよび標識を歩道縁石の内側ライン（`±6.35m` / `±6.45m`）へオフセットし、交差点・横断歩道まわり（`±14.5m`、北西の短い孤立ガードレール撤去）・4方向T字交差点（`±16m`）・公園入口（西 `10m`・北 `14m`）の開口を拡大して進入・歩行の干渉を解消。外周コーナーガードレールは12分割で滑らかに追従。
3. **都市公園・駅前広場のアクセス性と街並みプロップの整理**:
   - `src/world/expandedWorld.ts` / `src/world/collisionWorld.ts`: 公園内遊歩道を重複ゼロの非重複セグメントへ分割し、幹線延長・外周道路・ロータリー車道の重なりとレイヤー高さ（`0.002 / 0.006 / 0.011 / 0.014 / 0.017 / 0.018`）を整理して Zファイティングを解消。公園の4方向ゲートを幅 `8m` へ広げ、北遊歩道を外周内側歩道（`z = -122.5`）へ接続。駅前広場（`plazaBounds.minZ: 80, maxZ: 122.5`）を内側街区・外周歩道へ隙間なく接続し、ロータリー東西ボラード中央へ駅エントランス・バス停前の歩行者出入口を開設。
   - `src/world/japaneseProps.ts` / `src/world/cityLayout.ts` / `src/world/expandedWorld.ts`: 歩道中央（`±8.2〜±8.8m`）にあった自動販売機（新規6基＋既存GLB3基）を歩道外縁/壁際（`±10.3〜±10.35m`）へ整列し、駅前西側ベンチを駅キャノピー沿い（`x = -27.2`）、外周街路樹を外側歩道の外縁へ整列させ、プレイヤーおよび AI 歩行者の動線を完全に確保。

#### 変更ファイル一覧
- `src/world/timeOfDay.ts`（`NIGHT` / `SUNSET` 最低照度・月光・フォグ距離調整）
- `src/world/streetLights.ts`（街灯発光・ハロー強度適正化、外周コーナー街灯の動的座標同期）
- `src/world/cityBuilder.ts`（GLB 建物窓・既存発光マテリアルの夜間強度バランス調整）
- `src/engine/scene.ts`（プレイヤー車両・バイク前方 `SpotLight` 照射距離・広がり角・強度調整）
- `src/world/collisionWorld.ts`（外周道路 `16m` 幅・`R=42m` 化、駅前広場境界のシームレス接続）
- `src/world/expandedWorld.ts`（公園遊歩道Zファイティング解消・8mゲート・ロータリー東西歩行者出入口・車道/標示同期・発光調整・ベンチ整列）
- `src/world/japaneseProps.ts`（自販機/看板/反射板/シェブロン発光適正化・ガードレール/標識の縁石オフセット＆開口拡大・自販機/外周並木の歩道外縁整列）
- `src/world/cityLayout.ts`（既存 GLB 自販機3基の歩道外縁 `±10.3m` 整列）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 4-B（AI歩行者（通行人）のクローン感解消：CC0人物モデル8種自動導入 ＋ 年齢層/体型・3D装着パーツ・カラー/歩調多様化）
- **実施日**: 2026-11-26
- **コミットID**: `953089e`（`953089e183ec3d7d3413fb8b5b8c811324f903f9`）
- **GitHub Actions Run ID**: `45770117902`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（CC0 GLB 8種の自動取得・バイナリ/スケルトン/In-Placeアニメーション解析・コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザでの3D描画確認＝状態C・歩行アニメ/3D装着パーツ追従/回避動作＝状態D・iPad Air 第5世代実機での60FPS維持検証＝状態Eは未実施）

#### 実装内容
1. **CC0 マルチキャラクター GLB 8種の自動取得・配置と歩行アニメーション統合**:
   - `public/assets/pedestrians/` を作成し、Quaternius `Ultimate Animated Character Pack`（**CC0 1.0 Universal**・商用利用可）より男女・服装・髪型が異なる都市向け8キャラクター（`casual_female.glb`, `casual2_female.glb`, `suit_female.glb`, `old_classy_female.glb`, `casual_male.glb`, `casual2_male.glb`, `suit_male.glb`, `worker_male.glb`）を自動取得・配置。
   - 全8モデルについてバイナリ解析を実施し、すべて **`+Z` 正面**・**`Walk` / `Idle` / `Run` 含む17クリップ内蔵（In-Place）**・**合計45,944三角形（平均約5,743三角形/体）**・**埋め込みテクスチャ画像0枚（低VRAM）** であることを確認し、`docs/ASSET_MANIFEST.json`（`schemaVersion: 1.6.0`）へソースURL・ミラーURL・CC0-1.0ライセンス・ポリゴン数・クリップ情報を記録。
   - `src/pedestrians/pedestrianRoutes.ts` を6人→**8人**ルートへ拡張し、8種モデル全員が重複なく街を歩行するよう構成。また、万が一外部GLB取得が失敗した場合も `player.glb` へ自動フォールバックしつつ全多様化仕様を適用する二段構成とした。
2. **年齢層・体型・3D装着パーツ・カラー・歩調テンポのさらなる多様化**:
   - `src/pedestrians/pedestrianCatalog.ts` を新規作成し、**小学生サイズ（約 `1.25m〜1.35m`・8人中2人を確実に混在）** と **大人（`1.58m〜1.82m`・`slim` 細身 / `standard` 標準 / `stocky` がっしり体型の非均一スケール）** を自動生成。帽子内蔵モデル（`old_classy_female.glb`, `worker_male.glb`）でも背が縮まないよう素体基準高（`3.204`）で正規化。
   - `src/pedestrians/pedestrianAccessories.ts` を新規作成し、全歩行者で共有ジオメトリを使い回す軽量3Dパーツ（**キャップ帽・ニット帽・メガネ・リュックサック・ショルダーバッグ**）を `Head` / `Torso` ボーン（Mixamo フォールバック時は `mixamorig:Head` / `mixamorig:Spine2`）へ精密アタッチ。内蔵帽子モデルへの二重装着を自動回避し、子供個体にはランドセル/通学リュック風カラーを高確率で配分。
   - 肌色6トーン・髪色8トーン（シニア向けシルバーグレー含む）・服装15パレットを `Skin` / `Hair` / `Shirt` / `Pants` / `Black` / `Vest` / `Hat` / `Belt` マテリアルへ個体別適用（`Face` マテリアル保護）。さらに個体ごとの歩行速度倍率（`speedFactor`）と歩調・腕振りテンポ倍率（`cadenceFactor`、子供は小股で軽快な `1.18〜1.30`）を適用。
3. **M1 iPad Air 60FPS 維持設計**:
   - AI歩行者全8体で合計約 `47,000` 三角形（アクセサリー込み）、テクスチャ追加ゼロ、`castShadow = false`、共有ジオメトリによる低メモリ・低ドロー負荷設計を確認。

#### 変更ファイル一覧
- `public/assets/pedestrians/*.glb`（新規追加8ファイル：CC0 Quaternius アニメーション付き人物モデル）
- `src/pedestrians/pedestrianCatalog.ts`（新規作成：CC0モデルカタログ・年齢層/体型・肌/髪/服パレット・多様化プランナー）
- `src/pedestrians/pedestrianAccessories.ts`（新規作成：共有ジオメトリ軽量3Dパーツ5種のボーン装着）
- `src/pedestrians/pedestrianAgent.ts`（CC0 PBRカラー適用・Mixamoフォールバック両対応・体型/年齢スケール・3Dパーツ装着・`Walk`/`Idle`＆個体別歩調テンポ）
- `src/pedestrians/pedestrianManager.ts`（8種CC0並列ロード・フォールバック・多様化プラン連携・リソース解放）
- `src/pedestrians/pedestrianRoutes.ts`（8人歩行ルートへ拡張）
- `src/pedestrians/index.ts`・`src/App.tsx`・`src/ui/DebugHud.tsx`（エクスポート・初期総数8同期・Phase 4-B表示）
- `docs/ASSET_MANIFEST.json`（8種のCC0歩行者アセット情報・ライセンス・ソースURL記録）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 4-A（街エリアの拡張：外周道路・都市公園・駅前ロータリー広場 ＋ 日本の街並み装飾 ＋ ミニマップ自動同期）
- **実施日**: 2026-11-26
- **コミットID**: `89799ed`（`89799ed7a7725493594b744250ccd6623f8423fb`）
- **GitHub Actions Run ID**: `45766053059`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での画面描画＝状態C・外周高速走行/公園散策/夜間自販機＆看板発光/コリジョン動作＝状態D・実機検証＝状態Eは未実施）

#### 実装内容
1. **街区エリアの 360m × 360m 拡張（外周道路ループ・都市公園・駅前ロータリー広場、`Y = 0` 統一）**:
   - `src/world/collisionWorld.ts` の `CITY_METRICS` を拡張（`innerCityHalfSize: 80`, `cityHalfSize: 180`, `worldHalfExtent: 174`）し、拡張した道路・外周ループ・公園・駅前広場の地面高さをすべて **`Y = 0`** に統一（既存内側4街区のみ `Y = 0.12` と縁石スロープを維持）。
   - `src/world/expandedWorld.ts` を新規作成し、既存中央十字路（`±80m`）から延長接続される **外周道路ループ（中心線 `±132m`、188m直線×4＋緩やかな `R=38m` 高速コーナー×4、車道幅 `14m`、共有 `asphaltMaterial` / `pavementMaterial` で Poly Haven 1K PBR 自動反映）**、北東拡張エリアの **都市公園「さくら中央公園」（`82m×36m`：プロシージャル芝生・遊歩道・中央円形広場・多段石造噴水・Instanced ベンチ10脚・4方向歩行者ゲート付き外周スチール柵・夜間グローブ灯8基）**、および南側拡張エリアの **駅前ロータリー広場「中央駅南口ロータリー」（`88m×40m`：環状車道・中央緑地島＆4面発光時計塔モニュメント・現代的な駅エントランスキャノピー・バス/タクシーシェルター2基・Instanced ボラード）** を構築し、各構造物へ適切な OBB コリジョンを登録。
   - `src/world/cityLayout.ts` に既存承認済み GLB 建物クローン8棟（追加ダウンロードゼロ、`castShadow: false`、`priority: 4`）を外周沿いへ配置し、街の奥行きを補強。あわせて `src/engine/scene.ts` のカメラ `far` を `480m`、`src/world/timeOfDay.ts` のスカイドーム半径を `420m` およびフォグ距離を拡張マップ向けに調整。
2. **日本の街並み装飾の追加（昼夜ライティング連動・`InstancedMesh` 最適化）**:
   - `src/world/japaneseProps.ts` を新規作成し、以下の日本らしい街並みプロップを歩道沿い・公園・駅前広場・外周カーブへバランスよく配置（新規外部 GLB ダウンロードなし、すべて `setNightFactor` と連動）：
     - **自動販売機（青・赤・白デザイン 10基）**: 3段ドリンク棚・リサイクルボックス付き。`夕方`・`夜` モード時に前面ディスプレイが `emissiveMap` で明るく発光し、足元の夜間こぼれ光デカールも連動表示。
     - **コンビニ・店舗風の光る袖看板／ファサード看板（10基）**: コンビニトリコロール袖看板（`24H MART`）・居酒屋縦型看板・カフェ＆ベーカリー看板・`P 24H` 看板および横長ファサード看板を配置し、`夕方`・`夜` に点灯＋加算ハロー連動。
     - **白いスチール製ガードレール（`InstancedMesh` 3ドローコール）**: 内側歩道境界（横断歩道・駐車/運転車両ドア付近は開放）および外周道路ループの直線・4コーナー外側/内側へ配置し、車両の歩道乗り上げ・路外逸脱を防ぐ低め OBB コライダー（高さ `0.82m`、カメラ遮蔽閾値 `1.2m` 未満のためカメラ非干渉）と夜間反射デリネーターを実装。
     - **日本の道路標識（止まれ・制限速度40/60・横断歩道・外周コーナー用黒黄シェブロン標識）**: 支柱を `InstancedMesh` 化、コーナーシェブロンは夜間視認性向けに控えめ発光対応。
     - **街路樹・公園樹木（約80本、`InstancedMesh` 5ドローコール）**: 樹皮テクスチャ幹＋多層有機樹冠（インスタンスカラー変化付き）＋歩道植樹桝＋幹 OBB コライダー。
   - `src/world/streetLights.ts` を `InstancedMesh` 化し、外周道路ループ用の街灯20基（計34基）を追加しつつドローコールを削減。新規 `PointLight` は公園噴水・駅前ロータリーの代表光源2基（`castShadow = false`）のみに抑制。
3. **ミニマップ表示範囲の自動同期（`src/ui/Minimap.tsx`）**:
   - `CITY_METRICS` の拡張定数（360m全体・160mコア・外周道路ループ・都市公園・駅前ロータリー広場）へ描画スケール・図形を同期。徒歩時 `92m`／運転時 `148m` へ滑らかにズーム切替し、高速走行時も先の外周コーナー・公園・ロータリーを視認可能とした。

#### 変更ファイル一覧
- `src/world/collisionWorld.ts`（360m拡張 `CITY_METRICS`・拡張エリア `Y = 0` 統一 `getGroundHeight`）
- `src/world/environment.ts`（共有 PBR マテリアル公開・内側コア160m基準化）
- `src/world/timeOfDay.ts`（スカイドーム半径 420m・拡張マップ向けフォグ距離調整）
- `src/world/expandedWorld.ts`（新規作成：外周道路ループ・都市公園・駅前ロータリー広場・代表光源2基）
- `src/world/japaneseProps.ts`（新規作成：夜間発光自販機・コンビニ/店舗看板・Instanced ガードレール/道路標識/街路樹）
- `src/world/streetLights.ts`（`InstancedMesh` 化・外周道路ループ街灯20基追加）
- `src/world/cityLayout.ts`（外周沿いの既存承認済み GLB 建物クローン8棟追加）
- `src/engine/scene.ts`（カメラ `far=480`・`expandedWorld` / `japaneseProps` 統合・昼夜連動・解放処理）
- `src/ui/Minimap.tsx`（拡張マップサイズ自動同期・外周ループ/公園/ロータリー描画・徒歩/運転ズーム切替）
- `src/ui/DebugHud.tsx`（Phase 4-A 表示更新）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 3-G（昼・夕方・夜の時間帯切替システム ＋ 車両ヘッドライト・街灯・信号・建物窓の発光演出）
- **実施日**: 2026-11-26
- **コミットID**: `63aa4b0`（`63aa4b0c4221a0576b19393288ef54867180be05`）
- **GitHub Actions Run ID**: `45763598865`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での画面描画＝状態C・時間帯切替/ヘッドライト照射/夜間発光動作＝状態D・実機検証＝状態Eは未実施）

#### 実装内容
1. **ワンタップ時間帯切替ボタン（`昼` / `夕方` / `夜`）と滑らかな環境トランジション**:
   - 画面上部・スピーカーボタンの左隣（`top: 12px`, `right: 218px`, `z-index: 32`、既存 HUD・ミニマップ・操作 UI と非干渉）に、タップごとに **`昼（DAY）` → `夕方（SUNSET）` → `夜（NIGHT）`** を循環切替できる軽量ピル型ボタン（`.time-of-day-btn`）を `src/App.tsx` / `src/index.css` へ設置。
   - `src/world/timeOfDay.ts`（`TimeOfDayController`）を新規作成し、1ドローコールのグラデーションスカイドームシェーダ（太陽・月グローディスク＋夜間星空付き）、フォグ色・距離、`DirectionalLight` の角度・色温度・強度、`HemisphereLight`、`scene.environmentIntensity`（HDRI IBL 減光）をゼロアロケーションの指数補間で滑らかに遷移。
2. **車両・バイク・AI交通車両のヘッドライト＆テールランプ自動点灯＋運転車両前方 `SpotLight`**:
   - `src/vehicle/vehicleLights.ts`（`createVehicleLightRig`）を新規作成し、運転可能な乗用車・スポーツカー・バイク3台および AI 交通車両4台すべてへ、`夕方`・`夜` で自動点灯（`昼` は消灯）するヘッドライト（白〜淡い暖色）＆テールランプ（赤）発光メッシュ＋軽量加算ブレンドハローを搭載（バイクは `bodyGroup` 追従でバンク時も一体傾き）。
   - `src/engine/scene.ts` にプレイヤー運転中の車両・バイク専用の前方路面照射用 `THREE.SpotLight`（`castShadow = false`、常設・消灯時は `intensity = 0` にして WebGL2 シェーダ再コンパイルを回避）を実装し、乗降時・車種切替時・バイクバンク時にも前方へ滑らかに追従。
3. **街灯・信号機・建物窓の夜間ライティング（M1 iPad Air 60FPS 維持設計）**:
   - `src/world/streetLights.ts`（`StreetLightSystem`）を新規作成し、歩道縁石沿いに共有ジオメトリ・共有マテリアルの日本式カーブアーム街灯14基（支柱 OBB コライダー付き）を配置。個別 `PointLight` の大量配置を避け、中央交差点の代表光源1基（`castShadow = false`）＋共有発光ディフューザー＋加算ブレンドハロー＋路面ライトプールで軽量に夜道を演出。
   - `src/traffic/trafficLights.ts` に `setNightFactor` を追加し、`夕方`・`夜` に信号レンズの `emissiveIntensity` を引き上げるとともに点灯中の青・黄・赤レンズへ軽量な加算ブレンドハローを連動表示。
   - `src/world/cityBuilder.ts` に `setNightFactor` を追加し、配置済み GLB 建物・自販機の窓ガラス系マテリアル（`Windows_01_tex`, `Glass`, `Cristal`, `Ventana` 等）へ夜間の温かな室内発光を付与し、既存発光マテリアル（`Inakaya_final`, `II_Lamp`, `Lamparita_luz`, `vending_machine`）も夜間ブーストするよう実装。

#### 変更ファイル一覧
- `src/world/timeOfDay.ts`（新規作成：昼・夕方・夜トランジション制御・グラデーションスカイドーム）
- `src/world/streetLights.ts`（新規作成：街灯14基・加算ハロー・路面ライトプール・中央交差点代表光源）
- `src/vehicle/vehicleLights.ts`（新規作成：四輪車・バイク共通のヘッドライト＆テールランプ発光リグ）
- `src/world/environment.ts`（昼 HDRI 背景切替フック `setDayHdriBackgroundVisible` / `hasLoadedHdri` 追加）
- `src/world/cityBuilder.ts`（建物窓・看板・自販機の夜間発光制御 `setNightFactor` 追加）
- `src/traffic/trafficLights.ts`（夜間信号発光強度ブースト＆点灯レンズ連動ハロー追加）
- `src/vehicle/vehicleModel.ts`・`src/vehicle/vehicleController.ts`（運転可能車両3台へのライトリグ統合・`getBodyGroup` / `setLightsIntensity` 追加）
- `src/traffic/trafficVehicle.ts`・`src/traffic/trafficManager.ts`（AI 交通車両4台へのライトリグ統合・一括強度同期）
- `src/engine/scene.ts`（時間帯・街灯・信号・建物窓・車両ライト・運転車両前方 `SpotLight` 統合、`cycleTimeOfDay` 公開）
- `src/App.tsx`・`src/index.css`・`src/ui/DebugHud.tsx`（ワンタップ時間帯切替ボタン設置・Phase 3-G HUD 更新）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 3-F（車・バイク運転時のiPadタッチアクセル操作性＆速度調整改善：走行モード速度リミッター・可変スロットル・自然な惰性走行）
- **実施日**: 2026-11-26
- **コミットID**: `3040ba2`（`3040ba2220d610a29ade36a609e84e5887d9bec1`）
- **GitHub Actions Run ID**: `45761929795`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での画面描画＝状態C・走行モード切替/可変スロットル/惰性走行の操作感＝状態D・実機検証＝状態Eは未実施）

#### 実装内容
1. **走行モード（速度リミッター）切替ボタンの追加**:
   - `src/vehicle/vehicleController.ts` に `DriveSpeedMode`（`'CITY' | 'CRUISE' | 'SPORT'`）および `DRIVE_SPEED_MODE_CONFIGS` を追加し、乗車時の初期状態を街中で扱いやすい **`CITY（街乗り・上限 45km/h）`** に設定。
   - 乗車中のみ表示されるデジタルスピードメーター直上に、ワンタップで `CITY（45km/h）→ CRUISE（85km/h）→ SPORT（車種本来の最高速 110〜160km/h）` を循環切替できるモードボタン（`.drive-speed-mode-btn`）を設置。
   - アクセルを押し続けても現在モードの上限速度で安定巡航でき、高速走行中に下位リミッターへ切り替えた際も急減速せず滑らかに上限速度まで減速する制御を実装。
2. **アクセルペダルの可変スロットル化（0.25〜1.0）と視覚開度バー**:
   - `src/ui/TouchControls.tsx` および `src/index.css` にてアクセルペダルを縦長拡張（`96×152px`）し、ペダル内でタッチ・ドラッグした縦位置（下端＝約 `25%` 開度 〜 上端＝`100%` 全開）に応じて連続的にアクセル開度（`0.25〜1.0`）を出力する可変スロットルへ改良。
   - ペダル内部に現在の開度を薄く視覚表示する縦バー（`.drive-pedal-throttle-fill`）とリアルタイム開度％表示を追加。
3. **実車に近い自然な惰性走行（コースティング）調整**:
   - `src/vehicle/vehicleConfig.ts` の `coastDrag` を従来の `2.4〜3.0 m/s²` から `0.72〜0.88 m/s²`（乗用車 `0.72` / スポーツカー `0.88` / バイク `0.78`）へ見直し、`src/vehicle/vehicleController.ts` のペダルオフ時減速式を緩やかな転がり抵抗＋速度連動空気抵抗（`absSpeed * 0.018 + absSpeed² * 0.0005`）へ調整。ブレーキを踏まない限り滑らかに惰性走行でき、「少し押して離す」操作でも低速維持しやすい挙動とした。

#### 変更ファイル一覧
- `src/vehicle/vehicleConfig.ts`（3車種の `coastDrag` を実車に近い緩やかな転がり抵抗へ調整）
- `src/vehicle/vehicleController.ts`（`DriveSpeedMode` リミッター制御・滑らかな上限減速・自然な惰性走行式・テレメトリ拡張）
- `src/vehicle/index.ts`（`DriveSpeedMode` 型・定数エクスポート追加）
- `src/engine/scene.ts`（`vehicleSpeedMode` / `vehicleSpeedLimitKmh` ステータス配信・`cycleVehicleSpeedMode` ハンドル追加）
- `src/App.tsx`（走行モード状態および切替コールバックを `TouchControls` へ接続）
- `src/ui/TouchControls.tsx`（スピードメーター上のワンタップ走行モード切替ボタン・縦位置可変スロットル・ペダル内開度バー実装）
- `src/index.css`（走行モードボタン・拡張アクセルペダル・開度バーのスタイル追加）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 3-E（街区配置済みバイクの運転乗り物化：135km/h・車体バンク演出・跨がり姿勢・バイク専用排気音）
- **実施日**: 2026-11-26
- **コミットID**: `bd8b30e`（`bd8b30eee14f1727cf81e0f631880458c5588c79`）
- **GitHub Actions Run ID**: `45759106903`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（GLBノード解析・コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での跨がり姿勢・バンク演出・バイク専用排気音・乗降動作の確認＝状態C/D/Eは未実施）

#### 実装内容
1. **街区配置済みバイク GLB の特定・ノード解析・3台目運転可能車両化（多重配置なし）**:
   - 南側路肩に静的配置されていた `veh_harley_bike`（`public/assets/vehicles/harley_custom_bike_v1.2.glb`、`x: 4.75, z: 14.0, targetSize: 2.3m`）を特定し、`src/world/cityLayout.ts` から静的配置エントリを除外したうえで、同一座標・同一見た目の向きのまま 3台目の運転可能車両（`type: 'bike'`、`BIKE_VEHICLE_CONFIG`）として `DRIVABLE_VEHICLES` へ統合。
   - GLB 頂点分布およびノード階層を解析し、元モデルは `-Z` がフロント／ハンドル側（`modelForwardCorrectionY: Math.PI` で `+Z` 正面へ正規化、正規化寸法 `0.951m × 1.178m × 2.300m`、ホイールベース `1.67m`、シート座面 `Y ≈ 0.74m, Z ≈ -0.34m`）であること、また内部はテクスチャアトラス単位5メッシュ（`big1_A2k_big1A_0`, `big2_B2k_big2B_0`, `sym_small_C2k_symC_0`, `sym_small_C2k_1_symC_0`, `similar_D2k_simularD_0`）で結合されており前後ホイール・ハンドルの独立ノードはないことを確認し `docs/ASSET_MANIFEST.json` へ記録。
2. **バイク専用走行挙動・スリム当たり判定・車体バンク（ロール角傾き）演出**:
   - 最高前進速度を **約 135 km/h（`37.5 m/s`）**、加速 `17.5 m/s²`、最大ステア角 `0.64 rad`、ホイールベース `1.67m`、スリムコリジョン（`colliderShrink: 0.76` ≒ 幅 `0.72m`）に設定。
   - `src/vehicle/vehicleModel.ts` にバンク回転用 `bodyGroup` と搭乗プレイヤー用 `riderAnchor` を構築し、`src/vehicle/vehicleController.ts` にて走行速度と舵角に応じてカーブ内側へ最大 `0.45 rad`（約 `26°`）自然に傾き、直進・減速時は滑らかに水平へ戻るロール演出を実装。
3. **乗車時の跨がり姿勢表示・乗降処理・カメラ＆ミニマップ対応**:
   - バイク乗車中は `player.glb` を非表示にせず、`PlayerController.enterBikeRide` により `riderAnchor` 配下のシート位置（`offsetY: 0.34m, offsetZ: -0.34m`, 軽度前傾 `0.14 rad`）へアタッチして `Driving` クリップをループ再生し、車体のバンクと一体で傾くように実装。
   - バイク付近（車体外面から `2.4m` 以内 ≒ 中心から約 `2.5m` 圏内）で「乗る」ボタンを表示し、停車時の降車でバイク左側（`halfW + 0.72m`）へ安全に降りられるよう対応。
   - `src/camera/thirdPersonCamera.ts` にバイク向け近接フレーミング、`src/ui/Minimap.tsx` にバイク用スリムアイコン（コーラルピンク `#f472b6`）を追加。
4. **バイク専用エンジン音プロファイル（`bike`）追加**:
   - `src/vehicle/vehicleConfig.ts` および `src/audio/soundManager.ts` に `bike` プロファイルを追加。`sawtooth`＋`square`（5度倍音比 `1.5`）＋`triangle` 波形、基本周波数 `46Hz〜215Hz`、`triangle` LFO による明確なアイドリング鼓動感（`10.5Hz`・深さ `0.13`）と鋭い回転応答（`freqTau: 0.035s`）により、単気筒〜2気筒バイクらしい歯切れのよい排気音をゼロアロケーションで合成。

#### 変更ファイル一覧
- `src/world/cityLayout.ts`（`veh_harley_bike` 静的配置除外）
- `src/vehicle/vehicleConfig.ts`（`VehicleType`, `VehicleLeanConfig`, `BikeRiderMountConfig`, `VEHICLE_ENGINE_AUDIO_PROFILES.bike`, `BIKE_VEHICLE_CONFIG`, `DRIVABLE_VEHICLES` 3台化）
- `src/vehicle/vehicleModel.ts`（`bodyGroup`・`riderAnchor`・`setLeanRoll` 追加）
- `src/vehicle/vehicleController.ts`（バイクバンク計算・スリム当たり判定・バイク降車オフセット・`getType`/`getRiderAnchor`/`getRiderMount` 追加）
- `src/vehicle/index.ts`（新規型・定数エクスポート）
- `src/player/playerController.ts`（`enterBikeRide`・`updateRidingAnimation`・`exitBikeRide` 追加）
- `src/audio/soundManager.ts`（`bike` プロファイル用 LFO 波形・鼓動感カーブ最適化）
- `src/camera/thirdPersonCamera.ts`（バイク乗車時カメラ距離・注視点最適化）
- `src/engine/scene.ts`（バイク乗車時プレイヤー表示＆アタッチ・降車時デタッチ・アニメ更新連携）
- `src/App.tsx`・`src/ui/Minimap.tsx`・`src/ui/DebugHud.tsx`（3台対応・バイクミニマップアイコン・Phase 3-E 表示）
- `docs/ASSET_MANIFEST.json`・`docs/PROGRESS.md`（記録更新）

---

### 作業ID: 3-D 調整（通常乗用車エンジン音の「静かな実用車」化 & スポーツカーとの差別化維持）
- **実施日**: 2026-11-26
- **コミットID**: `2fcf9a5`（`2fcf9a5d8854146c0cdc843c5ca63949271a6498`）
- **GitHub Actions Run ID**: `45757739051`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード修正・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での通常車／スポーツカー音色・音量バランス確認＝状態C/D/Eは未実施）

#### 修正内容
1. **通常乗用車（`standard`: Toyota Kijang Innova / 最高速 110km/h）の「静かな実用車」エンジン音化**:
   - `src/vehicle/vehicleConfig.ts` に車種別エンジン音パラメータ定義 `VEHICLE_ENGINE_AUDIO_PROFILES`（`VehicleEngineAudioProfileParams`）を追加し、`src/audio/soundManager.ts` にて乗車中プロファイル変更時のみオシレーター波形・倍音ミックス・フィルター特性を動的切替するゼロアロケーション構成へ拡張。
   - `standard` のオシレーター波形を角の丸い `triangle`（基音）＋ `sine`（2倍音・3倍音）へ変更し、3倍音ミックスを `0.10` まで抑制。基本周波数レンジを `54Hz〜128Hz`、ローパスフィルターカットオフを `220Hz〜420Hz`（`Q = 0.85`）、420Hz ピーキングブーストを `0.5dB`、ハイパスを `72Hz` に抑えて高回転・レーシングカー風の鋭い倍音を解消。
   - エンジン音量（`0.17` ベース、アクセル `+0.055`・速度 `+0.045`）を抑えつつ、タイヤのロードノイズ（`380Hz〜920Hz`、最大ゲイン `0.32`、指数 `1.35`）を前面に出すバランスへ調整し、全開走行時でも甲高く唸らず低いエンジン音＋ロードノイズ主体の落ち着いた実用車サウンドとした。
2. **スポーツカー（`sports`: Porsche 911 Turbo / 最高速 160km/h）との差別化維持**:
   - `sports` プロファイルは従来の `sawtooth` × 2 ＋ `triangle` 波形、基本周波数 `86Hz〜295Hz`、ローパスカットオフ `680Hz〜2600Hz`（`Q = 2.4`）、420Hz `+5.0dB` ブースト、力強いエンジン音量（ベース `0.30`＋アクセル `0.15`＋速度 `0.11`）を維持し、乗り換え時の音色差を明確化。
   - 他のシステムおよび UI には一切変更を加えていない。

#### 変更ファイル一覧
- `src/vehicle/vehicleConfig.ts`
- `src/audio/soundManager.ts`
- `docs/PROGRESS.md`

---

### 作業ID: 3-D 修正（iPad Safari 実機無音不具合修正：同期アンロック・確認チャイム・内蔵スピーカー向け音域/ゲイン最適化）
- **実施日**: 2026-11-26
- **コミットID**: `ef916cf`（`ef916cf94aaf568cfdc89a93e39a5222237ec7f4`）
- **GitHub Actions Run ID**: `45756082314`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード修正・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での発音・アンロック・ミュート切替確認＝状態C/D/Eは未実施）

#### 修正内容
1. **iPadOS Safari での確実な AudioContext アンロック**:
   - `src/App.tsx` のキャプチャリスナーに `click` を追加し、`touchstart` / `pointerdown` / `click` / `keydown` およびスピーカーボタン押下時の同期コールバック内で `SoundManager.unlock()` を実行。
   - `src/audio/soundManager.ts` にて、`AudioContext` 生成・`ctx.resume()`・短い確認チャイム音（`440Hz → 660Hz` サイン波）の `oscillator.start()` を同一同期ブロック内で実行するよう修正。
   - `statechange` 監視および `ctx.state !== 'running'` ガードを導入し、Safari の `'suspended'` / `'interrupted'` 状態から `'running'` に到達するまで再試行する構成とした。
2. **iPad 内蔵スピーカー向けゲイン＆中音域（150Hz〜1200Hz）最適化**:
   - マスターゲインを `1.0` に引き上げ、音割れ防止の軽量 `DynamicsCompressorNode` を追加。
   - 80Hz以下の超低音依存を解消するため、エンジン音（68〜295Hz 基本波＋2倍・3倍中音域倍音＋420Hzピーキングブースト＋ハイパス105Hz）、ロードノイズ（480〜1160Hz）、スキッド音（920〜1440Hz・Q=3.0）、足音＆着地音（190〜235Hz→95Hzタップ＋中音域バンドパスノイズ）、衝突音、街の環境音（140〜1100Hz帯域・ゲイン0.18）の全体音量と中音域バランスを大幅に引き上げ。
   - ミュートボタンで「音声ON」へ切り替えた際にも、マスターゲインを即時復帰させてアンロック＋短いフィードバックチャイム音（`440Hz → 660Hz`）を発音するよう改善。

#### 変更ファイル一覧
- `src/audio/soundManager.ts`
- `src/App.tsx`
- `docs/PROGRESS.md`

---

### 作業ID: 3-D（iPad Safari対応の音響システム：エンジン音・ブレーキ音・足音・街の環境音・ミュートUI）
- **実施日**: 2026-11-26
- **コミットID**: `2cfcaf1`（`2cfcaf1e569a7531b09c05fa94f0b237bdfd89fd`、初回実装 `f6c8486` + 型修正）
- **GitHub Actions Run ID**: `45752680611`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での画面描画＝状態C・Web Audio発音/ミュート切替動作＝状態D・実機検証＝状態Eは未実施）

#### 実装内容
1. **iPadOS Safari 対応の手続き型 Web Audio エンジン（`src/audio/soundManager.ts`）**:
   - 外部音声ファイルに一切依存せず、Web Audio API（オシレーター・事前生成ホワイト/ピンクノイズバッファ・ローパス/バンドパスフィルター・LFO）のみで軽量かつリアルな手続き型サウンドを合成。
   - iPadOS Safari の自動再生制限に対応し、`src/App.tsx` の初回 `pointerdown` / `touchstart` / `keydown` キャプチャイベントで `AudioContext.resume()` および無音1サンプル再生による確実なアンロックを実装。バックグラウンド遷移時の `suspend()` / 復帰時 `resume()` にも対応。
   - 画面上部・ミニマップの左隣（`top: 12px`, `right: 164px`、他UIと非干渉、`z-index: 32`）にワンタップで音声 ON / OFF を切り替えられる軽量なスピーカーアイコン型ミュートボタンを設置。
2. **状況に応じた4種類のサウンド連動**:
   - **車両のエンジン音＆走行音（乗車中）**: オシレーター3基（`sawtooth` / `triangle` / `sine`）＋アイドリング脈動 LFO ＋ローパスフィルター＋ピンクノイズ系ロードノイズを常設構築。アイドリング時の低い鼓動から、アクセル開度と車速（`km/h`）に応じてピッチ・倍音・フィルター開度が滑らかに上昇。通常乗用車（`standard`: Toyota Kijang Innova）とスポーツカー（`sports`: Porsche 911 Turbo）で音色・周波数レンジを差別化し、降車時は滑らかに減衰停止。
   - **ブレーキ・スキッド音＆衝突音**: 時速 `18 km/h` 以上からの急ブレーキ／ハンドブレーキ時にバンドパスノイズによるタイヤ摩擦音（スキッド音）を再生。建物・他車両との衝突時には `VehicleController.consumeImpactSpeed()` の衝撃速度に応じた低音衝撃＋クラッシュノイズをクールダウン制御付きで発音。
   - **プレイヤーの足音＆着地音（徒歩中）**: 接地状態での移動中に `Walk`（約 `0.50s` 間隔）・`Run`（約 `0.32s` 間隔）のテンポに合わせてわずかなピッチ揺らぎ付きの足音を再生。ジャンプ着地時は `PlayerController.consumeLandingSpeed()` に連動した着地音を再生。
   - **街の環境音（アンビエント）**: シームレスループ化したピンクノイズ＋緩やかな LFO ローパスフィルターにより、都市の遠い風と街の気配を他効果音の邪魔にならない控えめな音量で常時ループ再生。
3. **M1 iPad Air 最適化**:
   - エンジン・ロードノイズ・スキッド・環境音の全連続ノードおよび共有ノイズバッファを初期化時に1回だけ構築し、毎フレームは事前確保フレーム構造体と `setTargetAtTime` によるパラメータ更新のみを行うゼロアロケーション設計を採用。

#### 変更ファイル一覧
- `src/audio/soundManager.ts`（新規作成：iPad Safari 対応の手続き型 Web Audio エンジン）
- `src/vehicle/vehicleConfig.ts`（車種別 `audioProfile: 'standard' | 'sports'` 追加）
- `src/vehicle/vehicleController.ts`（`getAudioProfile`・`getMaxForwardSpeedKmh`・衝突衝撃計測 `consumeImpactSpeed` 追加）
- `src/player/playerController.ts`（ゼロアロケーション状態ゲッター・ジャンプ着地計測 `consumeLandingSpeed` 追加）
- `src/engine/scene.ts`（`SoundManager` 統合・毎フレームゼロアロケーション音響連動・`unlockAudio` / `toggleAudioMute` 公開）
- `src/App.tsx`・`src/index.css`（初回操作オーディオアンロック・ミニマップ左隣のワンタップミュートボタン追加）
- `src/ui/DebugHud.tsx`（Phase 3-D および Audio 状態表示追加）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 3-C（通行人の服装・髪色・身長バリエーション追加 & 画面右上の軽量ミニマップ＋運転スピードメーター）
- **実施日**: 2026-11-26
- **コミットID**: `ebe049e`（`ebe049e8047b8f6f030ebcd32a0bd58c02256e37`）
- **GitHub Actions Run ID**: `45750844534`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での描画＝状態C・ミニマップ/速度計/歩行者バリエーション動作＝状態D・実機検証＝状態Eは未実施）

#### 実装内容
1. **通行人（AI歩行者）の服装カラー・髪色・身長バリエーション追加（クローン感の解消）**:
   - `src/pedestrians/pedestrianRoutes.ts` に6種の服装＆髪色パレット `PEDESTRIAN_APPEARANCES`（ビジネス風ネイビー・ビジネス風チャコールグレー・カジュアル白・カジュアル青・カジュアルベージュ・カジュアル赤、各パレットにズボン色＆黒〜栗色/アッシュブラウンの髪色トーンを定義）および `pickRandomPedestrianHeight()`（`1.55m〜1.80m` ランダム生成）を追加。
   - `src/pedestrians/pedestrianManager.ts` にて6人の歩行者スポーン時にパレットを重複なくシャッフル割り当てし、個体ごとに `1.55m〜1.80m` のランダム身長を付与。
   - `src/pedestrians/pedestrianAgent.ts` にて各クローン生成時に `material.clone()` でマテリアルを個別複製（GPUテクスチャは完全共有し VRAM 増加ゼロ）。単一 `customProgramCacheKey`（`pedestrian-wardrobe-v1`）を共有する軽量 `onBeforeCompile` シェーダにより、肌色（顔・手）を保護しながら上半身・下半身・髪色を元テクスチャの陰影を保ったまま自然に変化させ、眉マテリアルも髪色に調和させた。
2. **画面右上の軽量ミニマップ（2D Canvas レーダー）**:
   - `src/ui/Minimap.tsx` を新規作成し、iPad 横画面の右上（`top: 12px`, `right: 12px`、左上デバッグHUDや右下操作UIと非干渉、`pointer-events: none`）に `140×140px` の円形 2D Canvas レーダーを表示。
   - 3D カメラの追加レンダリング（マルチパス描画）は一切使用せず、約 30fps スロットリング＆ゼロアロケーションスナップショット（`engine.getMinimapSnapshot`）により、160m 街区の道路・歩道・中央線・横断歩道・プレイヤー位置と向き（中央矢印＋カメラ方向コーン）・運転可能車両2台（シアン／ゴールド、範囲外時は外周エッジ表示）・AI交通車両4台（オレンジ）を軽量な2D図形で描画。
3. **運転中のデジタルスピードメーター**:
   - `src/ui/TouchControls.tsx`・`src/index.css` を更新し、車両乗車中のみ（徒歩時は非表示）画面右下ペダル UI の直上へ現在の走行速度（`km/h`）・ギア状態（`D` / `R` / `P`）・速度バーを見やすく配置。

#### 変更ファイル一覧
- `src/pedestrians/pedestrianRoutes.ts`（6種の服装・髪色パレット `PEDESTRIAN_APPEARANCES` および `1.55m〜1.80m` ランダム身長生成追加）
- `src/pedestrians/pedestrianAgent.ts`（個体別 `material.clone()`・肌色保護付き服/髪リカラーシェーダ・ランダム身長スケール反映）
- `src/pedestrians/pedestrianManager.ts`（パレットシャッフル＆ランダム身長スポーン連携）
- `src/player/playerController.ts`（ミニマップ向き表示用 `getYaw()` 追加）
- `src/ui/Minimap.tsx`（新規作成：30fps ゼロアロケーション 2D Canvas レーダーミニマップ）
- `src/engine/scene.ts`（`getMinimapSnapshot` 追加）
- `src/App.tsx`（`Minimap` マウント）
- `src/ui/TouchControls.tsx`・`src/index.css`（運転中のみ右下ペダル上へデジタルスピードメーター表示、ミニマップ用スタイル追加）
- `src/ui/DebugHud.tsx`（Phase 3-C 表示更新）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 3-B（車同士のめり込み防止修正 & 歩道を歩くAI歩行者6人 + 日本式信号サイクル連動）
- **実施日**: 2026-11-26
- **コミットID**: `5dba266`（`5dba26620b0319af816198cb754a481697865a0e`）
- **GitHub Actions Run ID**: `45748329278`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での描画＝状態C・車両分離/信号停止/歩行者横断動作＝状態D・実機検証＝状態Eは未実施）

#### 実装内容
1. **車同士のめり込み（オーバーラップ）防止修正**:
   - `src/traffic/trafficVehicle.ts` の前方検知を **前後バンパー先端基準＋安全車間バッファ（車両間 `2.6m`・歩行者 `3.2m`、減速開始 `20.0m`）** へ引き上げ、相手 OBB 9点サンプリング（中心・4隅・4辺中点）をゼロアロケーション実装。また信号待ち中や安全車間以下のデッドロック強制前進を禁止。
   - `src/world/collisionWorld.ts` にゼロアロケーションの **2D OBB vs OBB 分離軸定理（SAT）最小侵入深度分離関数 `computeObbObbSeparation`** を追加し、`resolveVehicleCollision` に OBB 分離パスを統合。
   - `src/traffic/trafficManager.ts` の毎フレーム更新末尾に、**全 AI 車両同士** および **AI 車両 vs 運転可能車両（自車含む）** の 2D OBB vs OBB SAT 最小侵入深度押し戻しパス（最大3回反復・安全マージン `0.08m`）を追加し、`applySeparationPush` で位置・セグメント距離・コライダーを即時同期。
2. **歩道を歩く通行人（AI歩行者6人）の実装**:
   - `src/pedestrians/` モジュール（`pedestrianRoutes.ts` / `pedestrianAgent.ts` / `pedestrianManager.ts` / `index.ts`）を新規作成。
   - 承認済みキャラクター GLB（`public/assets/characters/player.glb`）を1回だけロードして `SkeletonUtils.clone` で **6人** の AI 歩行者インスタンスを軽量生成（テクスチャ・ジオメトリ共有、`castShadow: false`、各個体ごとの独立 `AnimationMixer` により歩行速度連動の `Walking` と停止時 `Idle` をクロスフェード再生）。
   - 街区歩道（`±7.2m〜±9.5m`）および4方向横断歩道（`±8.4m`）を約 **4.2〜4.9 km/h（`1.16〜1.35 m/s`）** で周回・往来させ、進行方向のプレイヤー・車両・他歩行者に対して一時停止・軽回避・最小距離分離を実装。AI 交通車両側にも歩行者位置を共有して相互停止連携。
3. **日本式信号サイクルと交通・歩行者の連動**:
   - `src/traffic/trafficLights.ts` を新規作成し、中央交差点4隅に日本式の横型3灯車両信号機（左から青・黄・赤、バイザー付き）＋縦型2灯歩行者用信号機（上赤・下青）＋亜鉛メッキ支柱＆制御箱を共有ジオメトリ・発光マテリアル・支柱 OBB コライダー付きで設置。
   - **青 15秒（終盤3秒は歩行者青点滅）→ 黄 3秒 → 全赤 1.5秒 → 赤 19.5秒** のサイクルで南北・東西を交互切替。赤・黄信号時は AI 交通車両が停止線（`11.4m`）手前でバンパーを揃えて停止し、AI 歩行者は横断歩道側の信号が青点灯中のときのみ横断開始（横断中は対岸まで渡り切る）するよう連動。
4. **M1 iPad Air 最適化**:
   - 毎フレームの障害物配列・OBB・サンプリング配列をすべて事前確保プール＆固定長 `Float64Array` で再利用し、信号マテリアル更新も状態変化時のみ実行するゼロアロケーション設計を採用。

#### 変更ファイル一覧
- `src/world/collisionWorld.ts`（2D OBB vs OBB SAT 最小侵入深度分離 `computeObbObbSeparation` 追加・`resolveVehicleCollision` 統合）
- `src/traffic/trafficLights.ts`（新規作成：日本式信号機3Dモデル・発光マテリアル・青/黄/赤サイクル制御）
- `src/traffic/trafficVehicle.ts`（バンパー基準前方検知強化・信号停止連動・歩行者検知・`applySeparationPush`・ゼロアロケーション化）
- `src/traffic/trafficManager.ts`（車両間 OBB SAT 分離パス追加・信号/歩行者連携・ゼロアロケーション化）
- `src/traffic/index.ts`（`TrafficLightController` エクスポート追加）
- `src/pedestrians/pedestrianRoutes.ts`（新規作成：歩道・4方向横断歩道の6人分巡回ルート定義）
- `src/pedestrians/pedestrianAgent.ts`（新規作成：独立 `AnimationMixer`・信号連動・回避/停止/分離）
- `src/pedestrians/pedestrianManager.ts`（新規作成：`SkeletonUtils.clone` による6人統括管理）
- `src/pedestrians/index.ts`（新規作成：モジュールエクスポート）
- `src/engine/scene.ts`・`src/App.tsx`・`src/ui/DebugHud.tsx`（信号・AI歩行者統合、ゼロアロケーション更新、HUD に Phase 3-B / Pedestrians / Signal 追加）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 3-A（iPadタッチ操作UI消失不具合修正 & AI交通車両の自動走行システム）
- **実施日**: 2026-11-26
- **コミットID**: `7c84879`（`7c84879cdb1ed1b3f257c31b9f1905a371753af0`）
- **GitHub Actions Run ID**: `45745122647`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での描画＝状態C・タッチUI維持/AI交通走行/前方停止動作＝状態D・実機検証＝状態Eは未実施）

#### 実装内容
1. **iPadタッチ操作UI（移動スティック・車ステアリングアイコン）が途中で消える不具合の修正**:
   - `src/input/inputManager.ts` にタッチ対応端末判定 `isTouchCapableDevice()`（`'ontouchstart' in window || navigator.maxTouchPoints > 0`）を追加し、タッチ対応端末ではマウスやキーボードイベントが発生してもタッチ入力を無効化しないこと、またタッチ直後にブラウザが発火する互換マウスイベントの干渉を防止するよう修正。
   - `src/ui/TouchControls.tsx` から徒歩／運転 UI の条件付きアンマウントおよび `opacity: 0` を廃止し、移動スティック（ベースリング＋ノブ）および運転時左右ステアリングボタンを常時 DOM マウント・固定表示化。
   - マルチタッチ・`pointercancel`・`touchcancel`・`lostpointercapture`・`blur`・`visibilitychange` 発生時はポインタID解放とノブ原点復帰のみを行い描画自体を絶対に消さない保護処理、および iPadOS Safari のマルチタッチ時ピンチ誤爆を防ぐ `gesturestart` / `gesturechange` / `gestureend` 抑止を追加。
   - `src/index.css` にて `.viewport-root`（`100dvw` / `100dvh` 固定）と `.touch-layer`（`position: fixed; isolation: isolate; transform: translate3d(0, 0, 0)`）を補強し、WebGL キャンバス上でのコンポジット欠落を防止。
2. **AI交通車両の自動走行システム（作業ID: 3-A）**:
   - `src/traffic/` モジュール（`roadNetwork.ts` / `trafficConfig.ts` / `trafficVehicle.ts` / `trafficManager.ts` / `index.ts`）を新規作成。
   - 既存の承認済み実車 GLB（`2011_-_13_toyota_kijang_innova_2.0_g_tgn40.glb` × 2台、`thunderbolt_96_interceptor_-_low_poly_model.glb` × 2台、計 **4台**）を URL 単位のテンプレートキャッシュから `clone(true)` で軽量ロード（M1 iPad Air 最適化、`castShadow: false`）。
   - **日本の左側通行**（内側走行レーン中心 `±1.65m`）に基づく十字路道路ネットワーク（直進・小回り左折・大回り右折の2次ベジェ曲線＋街区端折り返しループ）を構築し、4輪独立回転と曲率連動の前輪ステアリングで **約 32〜38 km/h** にて自動走行。
   - 毎フレーム前方障害物（歩行中プレイヤー・運転可能車両2台・他のAI交通車両・交差点内交差車両）を OBB ベースの前方コリドーで検知し、衝突せず手前で滑らかに減速・完全停止・車間距離維持（交差点デッドロック防止ロジック付き）。
   - 全 AI 車両の OBB コライダーを毎フレーム `CollisionWorld` へ動的同期し、プレイヤーや自車がすり抜けないように実装。あわせて既存路肩駐車車両および運転可能車両2台の初期位置を路肩側（`±4.1m〜±4.35m`）へ微調整し、走行レーンとの干渉を解消。

#### 変更ファイル一覧
- `src/input/inputManager.ts`（タッチ対応端末判定・互換マウスイベント干渉防止）
- `src/ui/TouchControls.tsx`（条件付きアンマウント廃止・マルチタッチ/`pointercancel`/`touchcancel`保護・Safariジェスチャー抑止）
- `src/index.css`（固定ビューポート・コンポジットレイヤー固定・`opacity: 1` 固定表示スタイル）
- `src/traffic/roadNetwork.ts`（新規作成：日本の左側通行十字路ネットワーク・交差点ベジェ曲線・折り返しループ）
- `src/traffic/trafficConfig.ts`（新規作成：承認済み車両GLB 4台の設定・4輪独立ノード定義）
- `src/traffic/trafficVehicle.ts`（新規作成：自動走行・車輪回転・前方障害物検知・車間距離維持・OBB同期）
- `src/traffic/trafficManager.ts`（新規作成：テンプレートキャッシュ＆クローンによる4台統括管理）
- `src/traffic/index.ts`（新規作成：モジュールエクスポート）
- `src/vehicle/vehicleConfig.ts`・`src/vehicle/vehicleController.ts`・`src/world/cityLayout.ts`（路肩駐車位置の微調整・`getDimensions()` 追加）
- `src/engine/scene.ts`・`src/App.tsx`・`src/ui/DebugHud.tsx`（`TrafficManager` 統合・HUD に Phase 3-A / AI Traffic 稼働数追加）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 2-C（カメラの建物遮蔽回避・走行速度向上・街区配置済みスポーツカーの運転車両化）
- **実施日**: 2026-11-26
- **コミットID**: `2156aa0`（`2156aa0e68e4793ad5864b70371b646ad9f336ab`）
- **GitHub Actions Run ID**: `45740850455`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での描画＝状態C・カメラ遮蔽回避/高速走行/2台乗換動作＝状態D・実機検証＝状態Eは未実施）

#### 実装内容
1. **建物・障害物の裏に回り込んだ際のカメラ遮蔽回避（徒歩・運転共通）**:
   - `src/world/collisionWorld.ts` に 3D Ray vs OBB スラブ法および街区外周壁交差判定を行う軽量ゼロアロケーションの `raycastCameraOcclusion` を実装（M1 iPad Air で高ポリゴンメッシュ総当たりを避けてフレームレートを維持）。
   - `src/camera/thirdPersonCamera.ts` の徒歩カメラ（`update`）および運転カメラ（`updateDriving`、自車両コライダー ID 除外対応）の双方に遮蔽回避処理を統合。注視点とカメラの間に建物・壁・背の高い障害物が入った場合は手前マージン `0.42m` まで素早く距離を縮め、障害物から離れた際は滑らかに元の距離へ復帰するよう補間。
2. **既存主役車両（1台目: Toyota Kijang Innova）の最高速アップ＆操作安定性調整**:
   - `src/vehicle/vehicleConfig.ts` に車種別スペック定義 `VehicleHandlingSpec` を導入し、`HERO_VEHICLE_CONFIG` の最高前進速度を約 65km/h から **約 110km/h（`30.6 m/s`）** へ引き上げ。
   - 速度比に応じた自然な加速カーブ（ベース加速度 `13.0 m/s²`）、強化ブレーキ（`24.5 m/s²` / 強ブレーキ `34.0 m/s²`）、および高速域でのステアリング切れ角制限（`0.56 rad → 0.15 rad`）を調整。
3. **街区配置済みスポーツカー（1975 Porsche 911 930 Turbo）の運転可能車両化（2台目）**:
   - 街区北側車道に静的配置されていた既存スポーツカー `veh_porsche_north`（`public/assets/vehicles/free_1975_porsche_911_930_turbo.glb`、`x: -3.6, z: -22.0, rotationY: Math.PI`, 全長 `4.3m`, `castShadow: false`）を特定。GLB 内部ノード解析により4輪すべての独立グループ（`Circle.051_37` + `Circle.048_52` / `Circle.037_2` / `Circle.050_51` / `Circle.038_1`）および前輪の初期ステア角（約 `-18.5°`）を特定。
   - 多重配置を防ぐため `src/world/cityLayout.ts` から静的配置エントリを除外し、同一座標・同一向きのまま `SPORTS_CAR_VEHICLE_CONFIG`（**最高速 約 160km/h（`44.5 m/s`）・加速強化 `20.0 m/s²`・ブレーキ `32.0 m/s²`・前輪初期ステア直進補正 `+0.3236 rad`**）として `DRIVABLE_VEHICLES` へ統合。
   - `src/engine/scene.ts` を複数車両管理へ拡張し、どちらの車両でもドア付近（車体外面から `2.4m` 以内 ≒ ドア中心から約 `3.0m` 以内）に近づくと車種名付き「乗る」ボタンが表示され、自由に乗車・運転・降車・乗換ができるように実装。

#### 変更ファイル一覧
- `src/world/collisionWorld.ts`（3D Ray vs OBB カメラ遮蔽レイキャスト `raycastCameraOcclusion` 追加）
- `src/camera/thirdPersonCamera.ts`（徒歩・運転カメラ共通の遮蔽回避・滑らかな距離復帰処理追加）
- `src/world/cityLayout.ts`（`veh_porsche_north` 静的配置を除外し重複配置を防止）
- `src/vehicle/vehicleConfig.ts`（`VehicleHandlingSpec`・Innova 110km/h 化・Porsche 911 Turbo 160km/h 定義・`DRIVABLE_VEHICLES` 追加）
- `src/vehicle/vehicleModel.ts`（前輪初期ステア直進補正 `initialYawCorrection` 対応・空ステアリングノード名ガード）
- `src/vehicle/vehicleController.ts`（車種別ハンドリングスペック適用・高速ステア安定性調整・複数車両近接距離 API 追加）
- `src/vehicle/index.ts`（`DRIVABLE_VEHICLES`・`SPORTS_CAR_VEHICLE_CONFIG`・`VehicleHandlingSpec` エクスポート追加）
- `src/engine/scene.ts`（カメラ遮蔽レイキャスト接続・複数車両ロード＆自由乗換ループ実装）
- `src/App.tsx`・`src/ui/TouchControls.tsx`・`src/ui/DebugHud.tsx`（近接車種名表示・Phase 2-C 複数車両ステータス表示追加）
- `docs/ASSET_MANIFEST.json`・`docs/PROGRESS.md`（記録更新）

---

### 作業ID: 2-B（主役車両への乗降・運転物理・車輪回転・運転カメラ・iPad運転タッチUI） & ミニチュア3台セット車両修正
- **実施日**: 2026-11-26
- **コミットID**: `7a16542`（`7a165427297de52dba5c21162633c4b800b1387c`）
- **GitHub Actions Run ID**: `45734654615`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態B**（コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad Air 第5世代実機での描画＝状態C・運転/乗降/衝突動作＝状態D・実機検証＝状態Eは未実施）

#### 実装内容
1. **街区内の「ミニチュアサイズ3台セット車両」の修正**:
   - `public/assets/vehicles/low_poly_japan_offroad_car.glb` の内部に同型オフロード車が斜め3台セット（`Cube_5` / `Cube.002_14` / `Cube.004_21`）で格納されており、全体4.4mスケーリングでミニチュア化・実寸化すると車道幅を超過して干渉することを特定。
   - `src/world/cityLayout.ts` の西側車道配置（`x: -20, z: -3.6`）を単体実車 GLB `2008__mazda_furai.glb`（`veh_mazda_furai_west`、全長 `4.6m`、Y=0厳密接地、OBBコリジョン実測同期）へ差し替え、`docs/ASSET_MANIFEST.json` を更新。
2. **徒歩⇔運転の乗降システム（2-B3）**:
   - プレイヤーが主役車両（Toyota Kijang Innova）のドア付近（車体外面から約2.4m以内＝中心から約3.0m強）に近づくと「乗る（E / F）」ボタンを表示。
   - 乗車時はプレイヤーを非表示にして操作対象を車両へ切り替え、車両がほぼ停止状態（`<= 1.2 m/s`）のときに「降りる（E / F）」を押すと、車の左側（日本の歩道側 = ローカル `+X`）の安全空間をチェックして降車し徒歩操作へ復帰。
3. **車両の運転物理・車輪回転・ステアリング・衝突判定（2-B1 / 2-B2）**:
   - `src/vehicle/vehicleController.ts` を新設し、アクセル加速・ブレーキ・停車後長押し（0.22秒）によるバック・速度連動ステアリング旋回（ホイールベース `2.78m`）・慣性減速・地面接地（車道 `Y = 0`）を実装。
   - 走行速度に応じた4輪 `spinPivot` 回転および前輪 `steerPivot`・車内ハンドル `stir` の切れ角を毎フレーム連動。
   - `src/world/collisionWorld.ts` に3円カプセル近似 vs OBB 衝突解決（`resolveVehicleCollision`）と降車安全位置判定（`isPointClear`）を追加し、建物・駐車車両・街区外周壁へのすり抜け防止（停止・軽反発）および車両自身 OBB の動的同期を実現。
4. **運転専用カメラと iPad 横画面運転タッチ UI（2-B2 / 2-B4）**:
   - `src/camera/thirdPersonCamera.ts` に運転専用三人称追従カメラ（`updateDriving`：走行中は進行方向へ滑らかに追従しつつ、右画面スワイプ／マウスドラッグで周囲見回し可能）を追加。
   - `src/ui/TouchControls.tsx`・`src/index.css`・`src/input/inputManager.ts` を拡張し、運転中の iPad 横画面 UI（左下：左右ステアリングボタン、右下：アクセルペダル・ブレーキ／バックペダル・降車ボタン、下部中央：ギア＆デジタル速度計）および PC 用 `WASD` + `Space`（強ブレーキ）+ `E`/`F`（乗降）を実装。

#### 変更ファイル一覧
- `src/world/cityLayout.ts`（3台セットミニチュア車両を単体正寸 `2008__mazda_furai.glb` 4.6m へ差し替え）
- `src/world/collisionWorld.ts`（車両3円vsOBB衝突解決 `resolveVehicleCollision`・降車安全判定 `isPointClear` 追加）
- `src/vehicle/vehicleController.ts`（新規作成：運転物理・車輪/ハンドル連動・衝突反発・乗降座標計算）
- `src/vehicle/index.ts`（`VehicleController` エクスポート追加）
- `src/player/playerController.ts`（乗降用 `setVisible` / `teleportTo` 追加）
- `src/camera/thirdPersonCamera.ts`（運転追従カメラ `updateDriving`・`alignBehind` 追加）
- `src/input/inputManager.ts`（`E`/`F` 乗降・運転用 `WASD`+`Space`・タッチ運転入力統合）
- `src/engine/scene.ts`（徒歩⇔運転切替・運転ループ・シャドウ追従・HUDテレメトリ連携）
- `src/ui/TouchControls.tsx`・`src/ui/DebugHud.tsx`・`src/App.tsx`・`src/index.css`（乗降ボタン・iPad運転タッチUI・速度計追加）
- `docs/ASSET_MANIFEST.json`・`docs/PROGRESS.md`（記録更新）

---

### 作業ID: 2-A（運転可能な主役車両1台の表示・構造確認） & PHASE 1残課題（歩道境界つまづき修正）
- **実施日**: 2026-11-26
- **コミットID**: `460bdb6`（`460bdb6a0a3ed009250b9e880d3da8c310669023`）
- **GitHub Actions Run ID**: `45731910321`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**:
  - **PHASE 1（1-A〜1-E）**: iPad Air 第5世代実機にて表示・徒歩移動・街区配置を確認済み（**状態E**、残課題だった歩道境界の着地モーション誤作動を今回修正）。
  - **今回の 2-A 実装および歩道境界修正**: **状態B**（GLBノード解析・コード実装・CIビルド＆GitHub Pagesデプロイ成功／実ブラウザ・iPad実機での描画＝状態C・動作＝状態D・実機検証＝状態Eは未実施）。

#### 実装内容
1. **PHASE 1残課題：歩道・車道境界での「つまづき（落下判定誤作動）」修正**:
   - `src/player/playerController.ts` に **ステップオフセット（`STEP_OFFSET = 0.2m`）** と **コヨーテタイム（`COYOTE_TIME = 0.12s`）** を導入。
   - 歩道（`Y = 0.12m`）から車道（`Y = 0m`）へ下りる際や縁石スロープ横断時に `0 < pos.y - groundY <= 0.2m` を接地維持のまま吸着吸収し、微小な浮きでも 0.12 秒間は `FallingToLanding` へ遷移しないよう修正。
2. **主役車両1台の選定・配置・OBBコリジョン設定（作業ID: 2-A）**:
   - 承認済み車両 GLB の比較解析結果から、品質・実車プロポーション・M1 iPad Air 負荷バランス（90,503 tri / 6.5MB / CC-BY-4.0）・日本の右ハンドル適合性・可動ノード独立性のすべてが最も優れる **`2011_-_13_toyota_kijang_innova_2.0_g_tgn40.glb`（Toyota Kijang Innova 2.0 G）** を選定。
   - プレイヤー初期位置 `(0, 0, 0)`・正面 `+Z` から見やすい前方左側通行車線上 **`(x: 3.0, y: 0.0, z: 8.5)`** に全長 `4.6m`（幅 `1.89m` × 高さ `1.74m`）・正面向き（`+Z`）・`Y = 0` 厳密接地で1台配置し、OBB コライダー（`hero_vehicle_innova`）を登録。
3. **車両 GLB 内部ノード解析・`src/vehicle/` 土台構築・マニフェスト記録**:
   - 4輪すべてのタイヤ・リム・ブレーキディスク/キャリパー独立ノードとステアリング独立ノード `stir`（ローカル Z 軸回転）、およびドア固定構造を特定し `docs/ASSET_MANIFEST.json` の `heroVehicleRig` へ記録。
   - `src/vehicle/vehicleConfig.ts`・`src/vehicle/vehicleModel.ts`・`src/vehicle/index.ts` を新設し、各車輪中心に `steerPivot`（Y軸操舵）→ `spinPivot`（X軸前後回転）を自動構築して 2-B で即座に車輪回転・ステアリング制御（`setSteerAngle` / `addWheelSpin`）できる土台を整備（運転物理・乗降UIは未実装のまま停止）。

#### 変更ファイル一覧
- `src/player/playerController.ts`（ステップオフセット `0.2m`・コヨーテタイム `0.12s` 導入）
- `src/vehicle/vehicleConfig.ts`（新規作成：主役車両設定・配置・ノード定義）
- `src/vehicle/vehicleModel.ts`（新規作成：GLBロード・`+Z`正規化・`Y=0`接地・4輪/ステアリングリグ構築）
- `src/vehicle/index.ts`（新規作成：モジュールエクスポート）
- `src/engine/scene.ts`・`src/App.tsx`・`src/ui/DebugHud.tsx`（主役車両ロード・OBBコリジョン同期・HUD状態表示追加）
- `docs/ASSET_MANIFEST.json`（`heroVehicleRig` 解析結果・ノード名・回転軸を追記）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 1-D ジオラマセット・スキャン塊除外＆単体Y=0厳密接地修正
- **実施日**: 2026-11-26
- **コミットID**: `f3e12dc`（`f3e12dc205bd90060c88b3cab9921a920fe1503c`）
- **GitHub Actions Run ID**: `45727753001`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **検証ランク**: **状態E**（iPad Air 第5世代実機確認完了。歩道境界の着地モーション誤作動は 2-A にて修正）

#### 修正内容
1. **ジオラマセット・広域フォトグラメトリスキャン・干渉アセットの配置除外（ファイル自体は保持）**:
   - `stylized_little_japanese_town_street.glb`、`night_city_japan.glb`、`vancouver_police_-_cambie_st._vancouver_bc_ca.glb`、`road_pack_not_including_the_road.glb`、`japan_street.glb`、`low_road_-_2.glb`、`train_track.glb`、`train_ride.glb`、`2012_sea-doo_gti_se_130.glb`（および前回除外済みの `porco_plane.glb`）を市街地配置リストから除外。
2. **単体モデルの「埋まりゼロ・浮きゼロ」厳密接地と浮遊オブジェクト削除ガード**:
   - `src/world/cityBuilder.ts` にて各単体モデルを空の親 `THREE.Group`（`position.y = 0` 固定）に包み、スケール適用後に `updateMatrixWorld(true)` → ワールド座標 `Box3` 計測 → 子モデル `position.y = -box.min.y` とする方式へ統一（過剰埋没の原因となった `surfaceEmbedRatio` 押し下げを撤廃）。
   - 配置後の最終ワールド座標 `Box3.min.y > 0.5` の浮遊オブジェクトを自動除外するガードを追加。
   - OBB コライダー（`minY = 0` 〜 `finalWorldBox.max.y`）を修正後の配置と完全同期。
3. **実際に市街地へ配置した単体 GLB 一覧（14種・計22インスタンス）**:
   - 建物（6種・12棟）: `japanese_house.glb`, `japanese_restaurant_inakaya.glb`, `psx_japanese_house.glb`, `dae_final_assignment_milestone_house.glb`, `buster_brown_shoe_store.glb`, `tokyo_japanese_house__casa_japonesa_low_poly.glb`
   - 車両（6種・6台）: `2011_-_13_toyota_kijang_innova_2.0_g_tgn40.glb`, `free_1975_porsche_911_930_turbo.glb`, `2008__mazda_furai.glb`, `low_poly_japan_offroad_car.glb`, `thunderbolt_96_interceptor_-_low_poly_model.glb`, `harley_custom_bike_v1.2.glb`
   - 小物（2種・4個）: `japanese_inspired_vending_machines.glb`, `dog.glb`

---

### 作業ID: 1-D 実機テスト不具合修正（飛行機除外・Y=0厳密接地・ジオラマ道路面高さ修正）
- **実施日**: 2026-11-26
- **コミットID**: `6b8976b`（`6b8976bba594623ecbfee3163bed55586bdf6a44`）
- **GitHub Actions Run ID**: `45725726491`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）
- **プレイヤー・操作UI**: `player.glb` の挙動・アニメーション・三人称カメラ・iPadタッチ操作 UI は一切変更なし。

#### 修正内容（検証ランク: 状態B＝コード修正・CIビルド＆GitHub Pagesデプロイ成功／iPad実機再検証＝状態Eは未実施）
1. **街区に誤配置された飛行機 GLB の配置除外**:
   - `src/world/cityLayout.ts` から `porco_plane.glb`（`se_porco_plane`）の配置エントリを削除し、市街地配置を承認済み23種・計27インスタンスへ更新。
   - `public/assets/vehicles/porco_plane.glb` ファイル自体は削除せず、今後の空港フェーズ用に保持。
2. **空高く浮いていた建物を含む全配置モデルの厳密接地（Y = 0 厳守）**:
   - `src/world/cityBuilder.ts` にてスケール適用後に必ず `model.updateMatrixWorld(true)` を実行してから `new THREE.Box3().setFromObject(model)` でワールド境界ボックスを再計算し、`model.position.y -= scaledBox.min.y` および `wrapper.updateMatrixWorld(true)` 後の最終ワールド境界検証で底面を正確に接地するよう修正。
   - 地下基礎・突き出しパーツを持つ建物（`psx_japanese_house`, `tokyo_japanese_house__casa_japonesa_low_poly`, `japanese_restaurant_inakaya` 等）も埋設比率 `surfaceEmbedRatio` で地上基礎が地面に一致するよう補正。
3. **建物＋道路セット（ジオラマ型 GLB）の道路面高さ修正とコリジョン同期**:
   - `stylized_little_japanese_town_street.glb`・`night_city_japan.glb`・`japan_street.glb`・`buster_brown_shoe_store.glb` 等について、セット内の道路・地面プレート上面の実際の Y 座標を実行時計測（`detectDioramaRoadSurfaceOffsetY`）＋実測フォールバック比率（`surfaceEmbedRatio`）で求め、道路面が `Y = 0`（または歩道高さ `Y = 0.12m`）と一致するようモデル全体を下げて不要な厚い土台部分を地面下へ埋設。
   - 修正後の最終ワールド境界ボックス（`finalWorldBox`）に合わせて OBB コライダーの `minY` / `maxY`（地上部分 `Math.max(0, finalWorldBox.min.y)` 〜 `finalWorldBox.max.y`）を正確に同期。

---

### 作業ID: 1-D（日本の街区配置と衝突判定） & 1-E（Poly Haven 1K PBR・HDRI・環境仕上げ）
- **実施日**: 2026-11-25
- **コミットID**: `b5343ca`（`b5343cac3ca6197d5e892b27c6d1f043e1343fbd`）
- **GitHub Actions Run ID**: `45721122622`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）

#### 1. 日本の街区配置と衝突判定（1-D）— 検証ランク: 状態B（コード実装・CIビルド＆Pagesデプロイ成功／実画面描画＝状態C・実動作/衝突確認＝状態D・実機検証＝状態Eは未実施）
- `src/world/cityLayout.ts`・`src/world/cityBuilder.ts` を新設し、`docs/ASSET_MANIFEST.json` の承認済み GLB 全24種（`buildings` 12種・`vehicles` 9種・`props` 3種、計28インスタンス）を **160m × 160m の日本の街区**（中央交差点・片側2車線相当の十字車道・歩道4街区・商業/住宅/繁華街/駅前線路区画・路肩駐車車両・街の小物）としてすべて最低1つ以上配置。保留9アセットおよび箱モデル代用は一切未使用。
- 各 GLB はロード後に `Box3().setFromObject()` で実測バウンディングボックスを計測し、車は全長 `4.3〜4.7m` 前後（バイク `2.3m`・電車 `18m`）、建物は1階約 `3〜3.5m` 目安の現実的スケールへ自動調整、水平中心揃えおよび地面（車道 `Y = 0` / 歩道 `Y = 0.12`）への正確な接地を実施。
- M1 iPad Air 最適化として同時ロード数を最大 3 並列に制限し、同一 GLB の複数配置はテンプレートキャッシュから `clone(true)` で共有、高ポリゴンモデル（>150k tri 級）の `castShadow = false` とテクスチャ異方性最大 4 を適用。
- `src/world/collisionWorld.ts` を新設し、建物・車両・小物の 2D OBB コライダー（ロード前暫定登録→ロード後実測更新、壁ずり3回反復押し出し）と歩道縁石スロープ付き地面高さ判定を実装。`src/player/playerController.ts` へ非破壊で連携し、既存の徒歩移動・アニメーション・ジャンプ・TPSカメラ・iPadタッチ操作を維持。

#### 2. Poly Haven 1K PBR・HDRI・環境仕上げ（1-E）— 検証ランク: コード実装・CIビルド＆Pagesデプロイ成功（実画面描画＝状態C・実機検証＝状態Eは未実施）
- `src/world/environment.ts` を新設し、Poly Haven 公式 CC0 1K 素材（`asphalt_01`・`concrete_pavement`・`kloofendal_38d_partly_cloudy_puresky`）をランタイムで Poly Haven REST API / CDN から非同期取得して Diffuse / Normal / Roughness / PMREM 環境光＆背景へホットスワップ適用する仕組みを実装。
- オフライン環境や取得失敗時・初期描画時でも破綻しないよう、高品質なプロシージャル Canvas PBR テクスチャ（アスファルト粒状＋凹凸、歩道コンクリートタイル＋目地）およびプロシージャル青空ドーム＋軽量 `RoomEnvironment` PMREM を即座に適用するフォールバックを併設。
- 従来の仮デバッググリッドを撤去し、日本の道路標示（4方向横断歩道ゼブラ・停止線・中央線・車道外側線・歩道縁石）を構築。
- M1 iPad Air 最適化（WebGL2、DPR 1.0 基準・負荷に応じた `0.75〜1.25` 動的調整、シャドウマップ `1024px`、SSR/SSAO/DoF 無効）を維持。

#### 3. 変更ファイル一覧
- `src/world/collisionWorld.ts`（新規作成）
- `src/world/cityLayout.ts`（新規作成）
- `src/world/cityBuilder.ts`（新規作成）
- `src/world/environment.ts`（新規作成）
- `src/player/playerController.ts`（水平 OBB 衝突解決フック連携）
- `src/engine/scene.ts`（1-D / 1-E 統合、160m街区化、動的 DPR 調整）
- `src/App.tsx`・`src/ui/DebugHud.tsx`（街区ロード進捗・コライダー数・Poly Haven 環境ソース表示追加）
- `docs/ASSET_MANIFEST.json`（承認済み24アセットの配置情報および Poly Haven 1K 環境アセット記録を追記）
- `docs/PROGRESS.md`（本記録を更新）

---

### 作業ID: 1-B（人物表示） & 1-C（徒歩移動・三人称カメラ・iPadタッチ操作）
- **実施日**: 2026-11-25
- **コミットID**: `abd08be`（`abd08be96229cc91baff7beac2305def8582f38a`）
- **GitHub Actions Run ID**: `45659111031`（`Deploy to GitHub Pages`: `build` = `success`, `deploy` = `success`）

#### 1. プレイヤー表示（1-B）— 検証ランク: 状態B（コード実装・CIビルド＆デプロイ成功／実画面表示・実機確認は未実施）
- `src/player/playerModel.ts` を新設し、`public/assets/characters/player.glb`（`./assets/characters/player.glb`）を `GLTFLoader` で非同期読み込み。
- バウンディングボックス計測により身長を約 `1.7m` に正規化し、足裏を `Y = 0` へ接地、正面向き（`+Z`）で配置。
- `SkinnedMesh` の `frustumCulled = false` 設定、PBR マテリアルのテクスチャ異方性フィルタリング（最大 4）・軽量 `RoomEnvironment` PMREM 環境光適用、透過顔パーツ（目・眉・口）のシャドウアーティファクト防止（本体のみ `castShadow = true`）を実装。
- `player.glb` に実際に含まれる骨格情報（`MixamoArmature` / ルートボーン `mixamorig:Hips` / 全83ボーン）と全15アニメーションクリップ名を `docs/ASSET_MANIFEST.json` に記録。

#### 2. 徒歩移動・カメラ・iPad横画面タッチUI（1-C）— 検証ランク: コード実装・CIビルド＆デプロイ成功（実画面動作・iPad実機検証は未実施）
- `src/player/playerController.ts`: 移動速度に応じた `Idle` / `Walking` / `Running` のスムーズなクロスフェード切替、速度連動 `timeScale`、加減速・旋回補間、ジャンプ（`Jumping` / `FallingToLanding`）および基本地面衝突（`Y = 0`、ワールド境界クランプ）を独立モジュールとして実装。
- `src/camera/thirdPersonCamera.ts`: プレイヤー背後からの三人称視点（TPS）追従カメラ、水平・垂直回転、ズーム、地面めり込み防止クランプを独立モジュールとして実装。`DirectionalLight` の 1024px シャドウカメラもプレイヤー位置へ追従。
- `src/input/inputManager.ts`: タッチ入力と PC 入力（`WASD` / 矢印キー / `Shift` ダッシュ / `Space` ジャンプ / マウスドラッグ回転・ホイールズーム）を統合する独立モジュールを実装。
- `src/ui/TouchControls.tsx`: iPad 横画面（ランドスケープ）向けマルチタッチ操作 UI（画面左下：移動バーチャルスティック、画面右半分ドラッグ：カメラ回転、右下：ダッシュ・ジャンプボタン）を実装。
- `src/ui/DebugHud.tsx`: 画面左上に開閉可能な軽量 FPS・状態表示パネルを実装。

#### 3. 変更ファイル一覧
- `docs/ASSET_MANIFEST.json`（`player.glb` の骨格83ボーン・アニメーションクリップ15件を追記）
- `src/player/playerModel.ts`（新規作成）
- `src/player/playerController.ts`（新規作成）
- `src/camera/thirdPersonCamera.ts`（新規作成）
- `src/input/inputManager.ts`（新規作成）
- `src/ui/TouchControls.tsx`（新規作成）
- `src/ui/DebugHud.tsx`（新規作成）
- `src/engine/scene.ts`（1-B / 1-C 統合、軽量 PMREM 環境光・接地シャドウプレーン・シャドウ追従追加）
- `src/App.tsx`（`startGameEngine`, `TouchControls`, `DebugHud` 連携）
- `src/index.css`（iPad 横画面タッチ UI・開閉可能 HUD スタイル追加）
- `docs/PROGRESS.md`（本記録を更新）

#### 4. ビルド・デプロイおよび検証状況
- **ローカル環境**: オフライン環境制約のため `npm run build` は未実行。
- **GitHub Actions（CI / Pages）**: `Deploy to GitHub Pages`（Run ID `45659111031`）にて `npm install && npm run build`（`tsc && vite build`）および GitHub Pages（`https://sokubouzu.github.io/my-3d-game/`）へのデプロイ成功を確認済み。
- **検証ランクの明記**:
  - `player.glb` アセット単体: 既存の検証記録通り **状態D**（ヘッドレス Chromium 検証済み、実機未検証）。
  - 今回の `1-B` / `1-C` 統合アプリ実装: **コード構築・CIビルド＆GitHub Pages デプロイ成功（アプリ内描画＝状態C、アプリ内動作＝状態D、iPad Air 第5世代実機検証＝状態E はいずれも未検証）**。

---

### 作業ID: 0-C（素材棚卸し） & 1-A（最小起動基盤・GitHub Pages設定）
- **実施日**: 2026-11-25
- **コミットID**: `0c5e527`

#### 1. 素材棚卸し（0-C）— 検証ランク: 状態B
- ルート直下に配置されていた4つの `.glb` ファイルを調査し、用途別ディレクトリへ移動（ルート直下の元ファイルは削除済み）：
  - `night_city_japan.glb` → `public/assets/buildings/night_city_japan.glb`
  - `stylized_little_japanese_town_street.glb` → `public/assets/buildings/stylized_little_japanese_town_street.glb`
  - `vancouver_police_-_cambie_st._vancouver_bc_ca.glb` → `public/assets/buildings/vancouver_police_-_cambie_st._vancouver_bc_ca.glb`
  - `road_pack_not_including_the_road.glb` → `public/assets/props/road_pack_not_including_the_road.glb`
- 全34アセットのメタデータ（作者・ライセンス・URL）・ポリゴン数・解像度・バウンディングボックス寸法・Draco圧縮の有無を解析し、`docs/ASSET_MANIFEST.json` に記録：
  - 承認済み（CC-BY / Mixamo）: 25件
  - 保留（ライセンス不明のため配置対象外）: 9件
  - Draco圧縮済み: 4件（今回追加分）
- `README.md` の `## Credits / Assets License` に上記4件の CC-BY-4.0 アセットを追記。

#### 2. 最小起動基盤と GitHub Pages 設定（1-A）— 検証ランク: コード構築済み（ビルドは GitHub Actions にて検証済み）
- Vite + React + TypeScript + Three.js（WebGL2、M1 iPad Air向け DPR 1.0 基準、シャドウマップ 1024px、ポストプロセス無効）のモジュール分割構成を構築。
- `DRACOLoader` は Google 公式 CDN（`https://www.gstatic.com/draco/versioned/decoders/1.5.7/`）参照で初期設定。
- GitHub Pages（`https://sokubouzu.github.io/my-3d-game/`）向けに `vite.config.ts` へ `base: './'` を設定。
- `.github/workflows/deploy.yml` は GitHub Web 画面より手動登録完了（`ed27a04`）。

---

## 次回予定
- **実機確認**: GitHub Pages（`https://sokubouzu.github.io/my-3d-game/`）を iPad Air 第5世代（横画面）および PC ブラウザで開き、1-B / 1-C の描画・操作・FPS を確認。
- **次フェーズ**: 実機確認後、次の作業IDへ進行。
