# AGENTS.md — 恒久開発ガード（`sokubouzu/my-3d-game`）

本リポジトリでのすべての開発・修正タスクにおいて、以下のルールを常に厳守すること（詳細方針は `GEMINI.md` を参照）。

---

## 1. Git / PR / ビルド運用

- **1枠1テーマ**：依頼された単一テーマのみに集中し、無関係な既存エリアやロジックへ手を出さない。
- **`main` への直接 push 禁止（403回避）**：最新の `main` から作業ブランチを作成し、完了後は作業ブランチを `git push -u origin <branch>` して **Pull Request 作成 URL** を報告して停止する。
- **`npm` コマンド禁止**：`npm install` / `npm run build` / `npx tsc` 等は環境制約のため実行せずスキップする。`tsconfig.json` の厳格設定（`strict` / `noUnusedLocals` / `noUnusedParameters` / `noFallthroughCasesInSwitch` / `isolatedModules`）を目視・監査スクリプトで確認し、`TS2367` 等の CI ビルドエラーを 0 件にする。
- **誠実な検証ランク報告**：状態 A〜E を明確に区別し、ローカルで `npm run build` や iPad 実機確認を行っていない場合は必ず未実施と明記する。

---

## 2. 3D 配置・見た目の鉄則

- **共通配置ヘルパーの優先利用**：構造物・岩・大型プロップの新規配置／修正では、原則 `src/world/placementHelper.ts`（`placeGroundedObject` / `PlacementRegistry`）および純粋数学モジュール `src/world/placementMath.ts` を経由し、**フットプリント 9 点最小地面高さ接地＋コライダー明示指定（`box` / `cylinder` / 非空理由付き `none`）**を 1 セットで実行する。
- **Z ファイティング防止**：同一平面でのメッシュ重複を禁止し、甲板・縁ビーム・杭・スロープ等の境界は最低 `2cm`（`0.02m`）以上分離するか適切な `polygonOffset` 階層設計を行う。
- **ベタ塗り・単純箱モデルの禁止**：プレイヤー視界に入る完成物にテクスチャ・`SharedPbrTexturePack`・`CanvasTexture` を伴わない単色 `MeshStandardMaterial` を使用しない（透過・発光小物などやむを得ない例外のみ `// quality-guard-ignore: <理由>` を明記）。

---

## 3. GLB アセット導入の鉄則

- **事前検査必須**：新規 GLB を配置する前に必ず以下を実行し、結果を記録する：
  ```bash
  python3 scripts/quality_guard.py --glb <path...>
  ```
- **無加工配置の基準**：4MB 前後以下かつ品質検査を通過した GLB は無加工配置を基本とする。
- **不採用・要注意基準**：
  - `80,000 tris` 超 または **Draco 圧縮必須（`KHR_draco_mesh_compression`）** は原則採用見送りとする。
  - `KHR_materials_transmission` を含むモデルはロード時に必ず `transmission = 0` へ自動リセットする（M1 iPad Air 二重パス回避）。
  - `OPEN_BOTTOM_RISK` が検出されたモデルは **空中配置（アーチ等）を禁止**し、フットプリント最小地面高さから十分深く地中へ埋め込む。
  - `ORIGIN_MINY_OFFSET` が検出されたモデルはロード時 `Box3` 実測で `minY = 0` へ接地正規化する。
  - 埋め込みテクスチャは通常 `1024px` 以下（重要素材のみ最大 `2048px`）を目安とする。

---

## 4. Push 前必須ゲート

push および完了報告の前に、必ず以下を実行すること：

1. **自動品質監査スクリプト（必須）**：
   ```bash
   python3 scripts/quality_guard.py --changed
   ```
   - `src/` 全体で **破損相対 import 0 件・値レベル循環参照 0 件** であること。
   - 変更ファイルに触れる **型含む循環参照 0 件・静的エラー 0 件** であること。
   - 変更ファイルに対する **ベタ塗り警告（`FLAT_MATERIAL`）・当たり判定漏れ警告（`MISSING_COLLIDER`）** を解消するか、正当な理由を `// quality-guard-ignore: <理由>` で明示すること。
2. **純粋ロジックの Node 単体テスト**：
   - 純粋 TypeScript モジュールを新設・変更した場合は `node --experimental-strip-types` で正常系・境界系をアサート検証する。
3. **循環参照・TDZ 防止**：
   - 新設ヘルパーは軽量・疎結合とし、モジュールトップレベルで他モジュールの `const` / `class` / 関数を即時実行しない。

---

## 5. 保護対象（破壊禁止）

- **`import.meta.env.BASE_URL` ルール**：`public/assets/` 参照時に `'/assets/'` を直書きせず、必ず `BASE_URL` を経由する。
- **セーブ後方互換**：`src/systems/saveSystem.ts` の既存セーブデータ互換性を絶対に壊さない。
- **起動エラーバナー**：`index.html` の `FIX-BLACK-SCREEN` 起動エラーバナーを削除・破壊しない。
- **M1 iPad Air 最適化基準**：WebGL2・目標 60FPS（最低 30FPS 安定）・シャドウマップ `1024px`・通常テクスチャ `1024px` 以下・不要な `castShadow` 追加禁止・毎フレーム GC 確保ゼロを厳守する。
