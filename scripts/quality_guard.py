#!/usr/bin/env python3
"""
INFRA-QUALITY-GUARD: 自動品質監査スクリプト（Python 3 標準ライブラリのみ）

モード:
  1. コード品質監査:
     python3 scripts/quality_guard.py --changed
     python3 scripts/quality_guard.py --files <file...>
     python3 scripts/quality_guard.py --all
     - A. src/ 全体の循環参照チェック（Tarjan SCC: 破損 import / 値循環 / 対象ファイル接触の型循環）
     - B. TypeScript 静的チェック（未使用 import / SharedPbrTexturePack 不正プロパティ / BASE_URL なし '/assets/' 直書き）
     - C. ポリゴンベタ塗り・単純図形ガード（src/world/ の対象ファイル）
     - D. 当たり判定漏れガード（src/world/ の配置系対象ファイル）

  2. GLB 非破壊＆底面空洞・品質検査:
     python3 scripts/quality_guard.py --glb <path...>
     - 実バイト数（10 MB 超 WARN）、三角形数（80,000 tris 超 WARN）
     - Draco 必須（ERROR）、KHR_materials_transmission（WARN）、アニメーションクリップ一覧
     - 埋め込み PNG / JPEG / WebP の実解像度解析（1024px 超 WARN）
     - ワールド変換後バウンディングボックス（min/max/dims）＆ minY 原点ズレ WARN
     - 底面空洞リスク判定（OPEN_BOTTOM_RISK）
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import pathlib
import re
import struct
import subprocess
import sys
from typing import Dict, List, Optional, Sequence, Set, Tuple

IGNORE_MARKER = re.compile(r"//\s*quality-guard-ignore\s*:")

# --- Common helpers ---

def find_repo_root() -> pathlib.Path:
    cwd = pathlib.Path.cwd().resolve()
    for candidate in (cwd, *cwd.parents):
        if (candidate / "src").is_dir() and (candidate / "tsconfig.json").is_file():
            return candidate
    return cwd


def rel_posix(path: pathlib.Path, root: pathlib.Path) -> str:
    try:
        return path.resolve().relative_to(root.resolve()).as_posix()
    except ValueError:
        return path.as_posix()


def strip_comments_preserve_lines(source: str) -> str:
    """文字列リテラルを保護しながら // と /* */ コメントを空白化する（行番号完全維持）。"""
    out: List[str] = []
    n = len(source)
    i = 0
    in_line_comment = False
    in_block_comment = False
    in_str: Optional[str] = None
    while i < n:
        ch = source[i]
        nxt = source[i + 1] if i + 1 < n else ""
        if in_line_comment:
            if ch == "\n":
                in_line_comment = False
                out.append("\n")
            else:
                out.append(" ")
            i += 1
        elif in_block_comment:
            if ch == "*" and nxt == "/":
                out.append("  ")
                in_block_comment = False
                i += 2
            elif ch == "\n":
                out.append("\n")
                i += 1
            else:
                out.append(" ")
                i += 1
        elif in_str is not None:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(nxt)
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
        else:
            if ch == "/" and nxt == "/":
                out.append("  ")
                in_line_comment = True
                i += 2
            elif ch == "/" and nxt == "*":
                out.append("  ")
                in_block_comment = True
                i += 2
            elif ch in ("'", '"', "`"):
                in_str = ch
                out.append(ch)
                i += 1
            else:
                out.append(ch)
                i += 1
    return "".join(out)


def line_number_at(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


def has_ignore_comment(raw_lines: Sequence[str], start_line: int, end_line: Optional[int] = None) -> bool:
    """1-indexed start_line（直前行含む）〜 end_line に ignore コメントがあるか確認。"""
    lo = max(0, start_line - 2)
    hi = min(len(raw_lines), (end_line if end_line is not None else start_line))
    for idx in range(lo, hi):
        if IGNORE_MARKER.search(raw_lines[idx]):
            return True
    return False


# --- Mode 1: Code Quality Audit ---

IMPORT_EXPORT_RE = re.compile(
    r"""(?P<kind>import|export)\s+"""
    r"""(?:(?P<type_kw>type)\s+)?"""
    r"""(?P<clause>[^;'"]*?)\s+from\s+['"](?P<spec>[^'"]+)['"]""",
    re.DOTALL,
)
SIDE_EFFECT_IMPORT_RE = re.compile(
    r"""^\s*import\s+['"](?P<spec>[^'"]+)['"]""",
    re.MULTILINE,
)
DYNAMIC_IMPORT_RE = re.compile(
    r"""\bimport\s*\(\s*['"](?P<spec>[^'"]+)['"]\s*\)""",
)


def is_clause_all_type_only(clause: str) -> bool:
    c = clause.strip()
    if not c.startswith("{") or not c.endswith("}"):
        return False
    inner = c[1:-1].strip()
    if not inner:
        return True
    parts = [p.strip() for p in inner.split(",") if p.strip()]
    if not parts:
        return True
    return all(re.match(r"^type\s+\S", p) is not None for p in parts)


def extract_edges(clean_src: str) -> List[Tuple[str, bool, int]]:
    """(module_specifier, is_type_only, line_no) のリストを返す。"""
    edges: List[Tuple[str, bool, int]] = []
    seen_spans: List[Tuple[int, int]] = []

    for m in IMPORT_EXPORT_RE.finditer(clean_src):
        clause = m.group("clause")
        # 誤って複数文にまたがないよう ';' や '\n\n' 後の文を簡易ガード
        if "from " in clause:
            continue
        spec = m.group("spec")
        type_only = bool(m.group("type_kw")) or is_clause_all_type_only(clause)
        line_no = line_number_at(clean_src, m.start())
        edges.append((spec, type_only, line_no))
        seen_spans.append((m.start(), m.end()))

    for m in SIDE_EFFECT_IMPORT_RE.finditer(clean_src):
        spec = m.group("spec")
        line_no = line_number_at(clean_src, m.start())
        edges.append((spec, False, line_no))

    for m in DYNAMIC_IMPORT_RE.finditer(clean_src):
        spec = m.group("spec")
        line_no = line_number_at(clean_src, m.start())
        edges.append((spec, False, line_no))

    return edges


def resolve_relative_import(from_file: pathlib.Path, spec: str) -> Optional[pathlib.Path]:
    base = (from_file.parent / spec).resolve()
    candidates = [
        base,
        base.with_suffix(".ts"),
        base.with_suffix(".tsx"),
        base.with_suffix(".d.ts"),
        base / "index.ts",
        base / "index.tsx",
    ]
    if base.suffix in (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"):
        stem = base.with_suffix("")
        candidates.extend([
            stem.with_suffix(".ts"),
            stem.with_suffix(".tsx"),
        ])
    for cand in candidates:
        if cand.is_file():
            return cand.resolve()
    return None


def tarjan_scc(graph: Dict[str, List[str]]) -> List[List[str]]:
    """再帰制限に当たらない反復版 Tarjan SCC。"""
    index_counter = 0
    indices: Dict[str, int] = {}
    lowlink: Dict[str, int] = {}
    on_stack: Set[str] = set()
    stack: List[str] = []
    sccs: List[List[str]] = []

    for start in sorted(graph.keys()):
        if start in indices:
            continue
        call_stack: List[Tuple[str, int]] = [(start, 0)]
        indices[start] = index_counter
        lowlink[start] = index_counter
        index_counter += 1
        stack.append(start)
        on_stack.add(start)

        while call_stack:
            v, ni = call_stack[-1]
            neighbors = graph.get(v, [])
            if ni < len(neighbors):
                call_stack[-1] = (v, ni + 1)
                w = neighbors[ni]
                if w not in indices:
                    indices[w] = index_counter
                    lowlink[w] = index_counter
                    index_counter += 1
                    stack.append(w)
                    on_stack.add(w)
                    call_stack.append((w, 0))
                elif w in on_stack:
                    if indices[w] < lowlink[v]:
                        lowlink[v] = indices[w]
            else:
                call_stack.pop()
                if call_stack:
                    parent = call_stack[-1][0]
                    if lowlink[v] < lowlink[parent]:
                        lowlink[parent] = lowlink[v]
                if lowlink[v] == indices[v]:
                    comp: List[str] = []
                    while True:
                        w = stack.pop()
                        on_stack.remove(w)
                        comp.append(w)
                        if w == v:
                            break
                    if len(comp) >= 2 or (len(comp) == 1 and v in graph.get(v, [])):
                        sccs.append(sorted(comp))
    return sccs


def parse_shared_pbr_props(root: pathlib.Path) -> Set[str]:
    pbr_file = root / "src" / "world" / "sharedPbrTextures.ts"
    if not pbr_file.is_file():
        return set()
    text = pbr_file.read_text(encoding="utf-8")
    m = re.search(r"export\s+interface\s+SharedPbrTexturePack\s*\{([\s\S]*?)\}", text)
    if not m:
        return set()
    body = strip_comments_preserve_lines(m.group(1))
    props: Set[str] = set()
    for pm in re.finditer(r"^\s*(?:readonly\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\??\s*:", body, re.MULTILINE):
        props.add(pm.group(1))
    return props


def collect_named_imports(clean_src: str) -> Tuple[List[Tuple[str, int, int, int]], List[Tuple[int, int]]]:
    """
    import 宣言から (local_name, line_no, stmt_start, stmt_end) と
    本体から除外する import 文スパイン一覧を返す。
    """
    bindings: List[Tuple[str, int, int, int]] = []
    spans: List[Tuple[int, int]] = []

    stmt_re = re.compile(
        r"""^\s*import\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"][^'"]+['"]\s*;?""",
        re.MULTILINE,
    )
    for m in stmt_re.finditer(clean_src):
        clause = m.group(1).strip()
        stmt_start = m.start()
        stmt_end = m.end()
        if ";" in clause:
            continue
        spans.append((stmt_start, stmt_end))
        clause_abs_start = m.start(1)

        # * as Ns
        ns_match = re.search(r"\*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)", clause)
        if ns_match:
            ln = line_number_at(clean_src, clause_abs_start + ns_match.start(1))
            bindings.append((ns_match.group(1), ln, stmt_start, stmt_end))
            clause_no_ns = clause[: ns_match.start()] + " " * (ns_match.end() - ns_match.start()) + clause[ns_match.end() :]
        else:
            clause_no_ns = clause

        # { a, b as c, type d as e }
        brace_match = re.search(r"\{([\s\S]*?)\}", clause_no_ns)
        if brace_match:
            inner = brace_match.group(1)
            inner_abs = clause_abs_start + brace_match.start(1)
            cursor = 0
            for part in inner.split(","):
                part_start = cursor
                cursor += len(part) + 1
                stripped = part.strip()
                if not stripped:
                    continue
                stripped = re.sub(r"^type\s+", "", stripped)
                as_m = re.match(r"^[A-Za-z_$][A-Za-z0-9_$]*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$", stripped)
                if as_m:
                    local = as_m.group(1)
                else:
                    id_m = re.match(r"^([A-Za-z_$][A-Za-z0-9_$]*)$", stripped)
                    if not id_m:
                        continue
                    local = id_m.group(1)
                local_rel = part.find(local)
                ln = line_number_at(clean_src, inner_abs + part_start + max(0, local_rel))
                bindings.append((local, ln, stmt_start, stmt_end))
            before_brace = clause_no_ns[: brace_match.start()].strip().rstrip(",").strip()
        else:
            before_brace = clause_no_ns.strip().rstrip(",").strip()

        # default import
        if before_brace and re.match(r"^[A-Za-z_$][A-Za-z0-9_$]*$", before_brace):
            if before_brace != "type":
                def_rel = clause_no_ns.find(before_brace)
                ln = line_number_at(clean_src, clause_abs_start + max(0, def_rel))
                bindings.append((before_brace, ln, stmt_start, stmt_end))

    return bindings, spans


def mask_spans(text: str, spans: Sequence[Tuple[int, int]]) -> str:
    if not spans:
        return text
    chars = list(text)
    for s, e in spans:
        for i in range(s, min(e, len(chars))):
            if chars[i] != "\n":
                chars[i] = " "
    return "".join(chars)


def strip_string_literals_preserve_lines(text: str) -> str:
    """テンプレート文字列内の ${...} は残しつつ通常文字列リテラルの中身を空白化する。"""
    out: List[str] = []
    n = len(text)
    i = 0
    while i < n:
        ch = text[i]
        if ch in ("'", '"'):
            quote = ch
            out.append(ch)
            i += 1
            while i < n:
                c = text[i]
                if c == "\\" and i + 1 < n:
                    out.append("  ")
                    i += 2
                    continue
                if c == quote:
                    out.append(c)
                    i += 1
                    break
                out.append("\n" if c == "\n" else " ")
                i += 1
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def check_unused_imports(clean_src: str, raw_lines: Sequence[str], rel_path: str, is_tsx: bool) -> List[str]:
    errors: List[str] = []
    bindings, spans = collect_named_imports(clean_src)
    if not bindings:
        return errors
    body = mask_spans(clean_src, spans)
    # 文字列リテラル内の単語による誤検出を防止
    body_no_str = strip_string_literals_preserve_lines(body)

    for local, ln, stmt_s, stmt_e in bindings:
        if is_tsx and local == "React":
            continue
        stmt_end_ln = line_number_at(clean_src, stmt_e)
        if has_ignore_comment(raw_lines, ln, stmt_end_ln):
            continue
        # 単独識別子出現（直前が '.' ではない、ただしスプレッド '...' は許可）
        pat = re.compile(rf"(?:(?<!\.)|\.\.\.)\b{re.escape(local)}\b")
        if not pat.search(body_no_str):
            errors.append(f"[ERROR][UNUSED_IMPORT] {rel_path}:{ln} 未使用インポート '{local}'")
    return errors


def check_shared_pbr_props(
    clean_src: str,
    raw_lines: Sequence[str],
    rel_path: str,
    valid_props: Set[str],
) -> List[str]:
    errors: List[str] = []
    if not valid_props or "SharedPbrTexturePack" not in clean_src:
        return errors

    var_names: Set[str] = set()
    # param: SharedPbrTexturePack / var: SharedPbrTexturePack | undefined
    for m in re.finditer(r"\b([A-Za-z_$][A-Za-z0-9_$]*)\s*\??\s*:\s*SharedPbrTexturePack\b", clean_src):
        var_names.add(m.group(1))
    # options.sharedPbr のようなプロパティアクセス
    for m in re.finditer(r"\b([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*[A-Za-z_$][A-Za-z0-9_$]*\??\.sharedPbr\b", clean_src):
        var_names.add(m.group(1))

    # よくある名前 sharedPbr を安全に検査
    if re.search(r"\bsharedPbr\b", clean_src):
        var_names.add("sharedPbr")

    for var in sorted(var_names):
        access_re = re.compile(rf"(?<![.\w$]){re.escape(var)}\s*\??\.\s*([A-Za-z_$][A-Za-z0-9_$]*)")
        for m in access_re.finditer(clean_src):
            prop = m.group(1)
            ln = line_number_at(clean_src, m.start())
            if has_ignore_comment(raw_lines, ln):
                continue
            if prop not in valid_props:
                errors.append(
                    f"[ERROR][INVALID_SHARED_PBR_PROP] {rel_path}:{ln} "
                    f"SharedPbrTexturePack に存在しないプロパティ '{var}.{prop}'"
                )
    return errors


HARDCODED_ASSETS_RE = re.compile(r"""(['"`])/assets/[^'"`\s]*\1""")


def check_hardcoded_assets(clean_src: str, raw_lines: Sequence[str], rel_path: str) -> List[str]:
    errors: List[str] = []
    for m in HARDCODED_ASSETS_RE.finditer(clean_src):
        ln = line_number_at(clean_src, m.start())
        if has_ignore_comment(raw_lines, ln):
            continue
        errors.append(
            f"[ERROR][HARDCODED_ASSETS_PATH] {rel_path}:{ln} "
            f"import.meta.env.BASE_URL を経由しない '/assets/' 直書き: {m.group(0)}"
        )
    return errors


PRIMITIVE_GEO_RE = re.compile(
    r"\b(?:BoxGeometry|SphereGeometry|CylinderGeometry|ConeGeometry|PlaneGeometry|TorusGeometry|DodecahedronGeometry|IcosahedronGeometry|OctahedronGeometry)\b"
)
STD_MAT_RE = re.compile(r"\bnew\s+(?:THREE\.)?Mesh(?:Standard|Physical)Material\s*\(\s*\{")
TEXTURE_KEYS_RE = re.compile(
    r"\b(?:map|normalMap|bumpMap|roughnessMap|metalnessMap|aoMap|alphaMap|emissiveMap|sharedPbr|SharedPbr|CanvasTexture|DataTexture)\b"
)
MAT_EXEMPT_KEYS_RE = re.compile(r"\b(?:transparent\s*:\s*true|emissive\s*:)")


def extract_balanced_braces(text: str, open_idx: int) -> int:
    depth = 0
    n = len(text)
    in_str: Optional[str] = None
    i = open_idx
    while i < n:
        ch = text[i]
        if in_str is not None:
            if ch == "\\" and i + 1 < n:
                i += 2
                continue
            if ch == in_str:
                in_str = None
        else:
            if ch in ("'", '"', "`"):
                in_str = ch
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return i
        i += 1
    return -1


def check_flat_materials(clean_src: str, raw_lines: Sequence[str], rel_path: str) -> List[str]:
    warns: List[str] = []
    if not rel_path.startswith("src/world/"):
        return warns
    if not PRIMITIVE_GEO_RE.search(clean_src):
        return warns

    for m in STD_MAT_RE.finditer(clean_src):
        open_idx = clean_src.find("{", m.start())
        if open_idx < 0:
            continue
        close_idx = extract_balanced_braces(clean_src, open_idx)
        if close_idx < 0:
            continue
        start_ln = line_number_at(clean_src, m.start())
        end_ln = line_number_at(clean_src, close_idx)
        if has_ignore_comment(raw_lines, start_ln, end_ln):
            continue
        block = clean_src[open_idx : close_idx + 1]
        if TEXTURE_KEYS_RE.search(block) or MAT_EXEMPT_KEYS_RE.search(block):
            continue

        # 直後の代入 (mat.map = ... など) を簡易チェック
        before_line = clean_src[clean_src.rfind("\n", 0, m.start()) + 1 : m.start()]
        var_m = re.search(r"\b(?:const|let|var)?\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*$", before_line)
        if var_m:
            var_name = var_m.group(1)
            after_snippet = clean_src[close_idx : close_idx + 400]
            if re.search(rf"\b{re.escape(var_name)}\.(?:map|normalMap|bumpMap|roughnessMap|emissiveMap)\s*=", after_snippet):
                continue

        warns.append(
            f"[WARN][FLAT_MATERIAL] {rel_path}:{start_ln} "
            "テクスチャ/SharedPbr/emissive/transparent 未指定の単色 MeshStandardMaterial（必要なら // quality-guard-ignore: <理由> を記載）"
        )
    return warns


PLACEMENT_NAME_RE = re.compile(
    r"(?:Builder|Structures|Props|GlbAssets|Landmarks|Exteriors|NewTown|JapanStreet|Shops)"
)
PLACEMENT_EXCLUDE_RE = re.compile(r"(?:Config|Textures|Math|Helper|Registry)")
MESH_PLACE_RE = re.compile(r"\b(?:new\s+THREE\.(?:Instanced)?Mesh|loadAsync|getGltfLoader|SkeletonUtils\.clone)\b")
COLLIDER_REF_RE = re.compile(
    r"\b(?:placementHelper|placeGroundedObject|PlacementRegistry|CollisionWorld|collisionWorld|upsertCollider|Collider)\b"
)


def check_missing_collider(clean_src: str, raw_src: str, rel_path: str) -> List[str]:
    warns: List[str] = []
    if not rel_path.startswith("src/world/"):
        return warns
    stem = pathlib.Path(rel_path).stem
    if PLACEMENT_EXCLUDE_RE.search(stem) or not PLACEMENT_NAME_RE.search(stem):
        return warns
    if not MESH_PLACE_RE.search(clean_src):
        return warns
    if COLLIDER_REF_RE.search(clean_src) or IGNORE_MARKER.search(raw_src):
        return warns
    warns.append(
        f"[WARN][MISSING_COLLIDER] {rel_path} "
        "メッシュ/GLB 配置ファイルに placementHelper / CollisionWorld / Collider 登録の記述が見つかりません"
    )
    return warns


def get_changed_ts_files(root: pathlib.Path) -> List[pathlib.Path]:
    found: Set[str] = set()
    cmds: List[List[str]] = [
        ["git", "diff", "--name-only"],
        ["git", "diff", "--cached", "--name-only"],
        ["git", "ls-files", "--others", "--exclude-standard"],
    ]
    # main ブランチがあり HEAD が main と異なればコミット済み差分も含める
    chk_main = subprocess.run(
        ["git", "rev-parse", "--verify", "main"],
        cwd=root,
        capture_output=True,
        text=True,
    )
    chk_head = subprocess.run(
        ["git", "rev-parse", "HEAD"],
        cwd=root,
        capture_output=True,
        text=True,
    )
    if chk_main.returncode == 0 and chk_head.returncode == 0:
        if chk_main.stdout.strip() != chk_head.stdout.strip():
            cmds.append(["git", "diff", "--name-only", "main...HEAD"])

    for cmd in cmds:
        res = subprocess.run(cmd, cwd=root, capture_output=True, text=True)
        if res.returncode == 0:
            for line in res.stdout.splitlines():
                p = line.strip()
                if p:
                    found.add(p)

    files: List[pathlib.Path] = []
    for rel in sorted(found):
        if not (rel.startswith("src/") and rel.endswith((".ts", ".tsx"))):
            continue
        full = (root / rel).resolve()
        if full.is_file():
            files.append(full)
    return files


def run_code_audit(root: pathlib.Path, target_files: List[pathlib.Path]) -> int:
    src_dir = root / "src"
    all_ts_files = sorted(
        p.resolve()
        for p in src_dir.rglob("*")
        if p.is_file() and p.suffix in (".ts", ".tsx")
    )
    target_set = {p.resolve() for p in target_files}
    target_rels = {rel_posix(p, root) for p in target_set}

    errors: List[str] = []
    warns: List[str] = []
    infos: List[str] = []

    value_graph: Dict[str, List[str]] = {}
    all_graph: Dict[str, List[str]] = {}
    clean_cache: Dict[str, str] = {}
    raw_cache: Dict[str, str] = {}

    for fp in all_ts_files:
        r = rel_posix(fp, root)
        raw = fp.read_text(encoding="utf-8", errors="replace")
        clean = strip_comments_preserve_lines(raw)
        raw_cache[r] = raw
        clean_cache[r] = clean
        value_graph[r] = []
        all_graph[r] = []

        for spec, type_only, ln in extract_edges(clean):
            if not (spec.startswith("./") or spec.startswith("../")):
                continue
            resolved = resolve_relative_import(fp, spec)
            if resolved is None:
                errors.append(f"[ERROR][BROKEN_IMPORT] {r}:{ln} 壊れた相対インポート '{spec}'")
                continue
            dest_rel = rel_posix(resolved, root)
            all_graph[r].append(dest_rel)
            if not type_only:
                value_graph[r].append(dest_rel)

    # 重複エッジ除去
    for g in (value_graph, all_graph):
        for k in g:
            g[k] = sorted(set(g[k]))

    value_sccs = tarjan_scc(value_graph)
    all_sccs = tarjan_scc(all_graph)

    for scc in value_sccs:
        errors.append(f"[ERROR][VALUE_CYCLE] 値レベル循環参照: {' <-> '.join(scc)}")

    value_scc_sets = {frozenset(c) for c in value_sccs}
    target_type_cycles = 0
    preexisting_type_cycles = 0
    for scc in all_sccs:
        if frozenset(scc) in value_scc_sets:
            continue
        if any(member in target_rels for member in scc):
            target_type_cycles += 1
            errors.append(f"[ERROR][TARGET_CYCLE] 対象ファイルに触れる型含む循環参照: {' <-> '.join(scc)}")
        else:
            preexisting_type_cycles += 1
            infos.append(f"[INFO][PREEXISTING_TYPE_CYCLE] 既存の他ドメイン型循環: {' <-> '.join(scc)}")

    valid_pbr_props = parse_shared_pbr_props(root)

    for fp in sorted(target_set):
        r = rel_posix(fp, root)
        if r not in clean_cache:
            raw = fp.read_text(encoding="utf-8", errors="replace")
            clean = strip_comments_preserve_lines(raw)
        else:
            raw = raw_cache[r]
            clean = clean_cache[r]
        raw_lines = raw.splitlines()
        is_tsx = fp.suffix == ".tsx"

        errors.extend(check_unused_imports(clean, raw_lines, r, is_tsx))
        errors.extend(check_shared_pbr_props(clean, raw_lines, r, valid_pbr_props))
        errors.extend(check_hardcoded_assets(clean, raw_lines, r))
        warns.extend(check_flat_materials(clean, raw_lines, r))
        warns.extend(check_missing_collider(clean, raw, r))

    print("=== QUALITY GUARD: CODE AUDIT ===")
    print(f"Scanned src/ files: {len(all_ts_files)} | Target files: {len(target_set)}")
    if target_set:
        for fp in sorted(target_set):
            print(f"  - {rel_posix(fp, root)}")
    print(
        f"Circular deps: value_cycles={len(value_sccs)}, "
        f"target_type_cycles={target_type_cycles}, "
        f"preexisting_type_cycles={preexisting_type_cycles}"
    )
    print(f"SharedPbrTexturePack valid props loaded: {len(valid_pbr_props)}")

    for msg in infos:
        print(msg)
    for msg in warns:
        print(msg)
    for msg in errors:
        print(msg)

    print(f"Summary: {len(errors)} error(s), {len(warns)} warning(s)")
    return 1 if errors else 0


# --- Mode 2: GLB Non-Destructive & Open-Bottom Inspection ---

COMP_FMT = {
    5120: ("b", 1),
    5121: ("B", 1),
    5122: ("h", 2),
    5123: ("H", 2),
    5125: ("I", 4),
    5126: ("f", 4),
}
TYPE_NUM = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}


def mat4_mul(a: Sequence[float], b: Sequence[float]) -> List[float]:
    out = [0.0] * 16
    for c in range(4):
        for r in range(4):
            out[c * 4 + r] = (
                a[0 * 4 + r] * b[c * 4 + 0]
                + a[1 * 4 + r] * b[c * 4 + 1]
                + a[2 * 4 + r] * b[c * 4 + 2]
                + a[3 * 4 + r] * b[c * 4 + 3]
            )
    return out


def mat4_det3(m: Sequence[float]) -> float:
    return (
        m[0] * (m[5] * m[10] - m[9] * m[6])
        - m[4] * (m[1] * m[10] - m[9] * m[2])
        + m[8] * (m[1] * m[6] - m[5] * m[2])
    )


def trs_to_mat4(t: Sequence[float], q: Sequence[float], s: Sequence[float]) -> List[float]:
    x, y, z, w = q
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    sx, sy, sz = s
    return [
        (1.0 - 2.0 * (yy + zz)) * sx, (2.0 * (xy + wz)) * sx, (2.0 * (xz - wy)) * sx, 0.0,
        (2.0 * (xy - wz)) * sy, (1.0 - 2.0 * (xx + zz)) * sy, (2.0 * (yz + wx)) * sy, 0.0,
        (2.0 * (xz + wy)) * sz, (2.0 * (yz - wx)) * sz, (1.0 - 2.0 * (xx + yy)) * sz, 0.0,
        float(t[0]), float(t[1]), float(t[2]), 1.0,
    ]


def transform_pt(m: Sequence[float], p: Tuple[float, float, float]) -> Tuple[float, float, float]:
    x, y, z = p
    return (
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )


def parse_image_dimensions(data: bytes, mime: str) -> Tuple[str, Optional[int], Optional[int]]:
    # PNG
    if data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) >= 24:
        w, h = struct.unpack_from(">II", data, 16)
        return ("PNG", w, h)
    # JPEG
    if data[:2] == b"\xff\xd8":
        i = 2
        n = len(data)
        while i + 4 <= n:
            if data[i] != 0xFF:
                i += 1
                continue
            while i < n and data[i] == 0xFF:
                i += 1
            if i >= n:
                break
            marker = data[i]
            i += 1
            if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
                continue
            if i + 2 > n:
                break
            seg_len = struct.unpack_from(">H", data, i)[0]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                if i + 7 <= n:
                    h, w = struct.unpack_from(">HH", data, i + 3)
                    return ("JPEG", w, h)
            if seg_len < 2:
                break
            i += seg_len
        return ("JPEG", None, None)
    # WebP
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP" and len(data) >= 30:
        chunk = data[12:16]
        if chunk == b"VP8X" and len(data) >= 30:
            w = 1 + int.from_bytes(data[24:27], "little")
            h = 1 + int.from_bytes(data[27:30], "little")
            return ("WEBP", w, h)
        if chunk == b"VP8L" and len(data) >= 25:
            bits = struct.unpack_from("<I", data, 21)[0]
            w = (bits & 0x3FFF) + 1
            h = ((bits >> 14) & 0x3FFF) + 1
            return ("WEBP", w, h)
        if chunk == b"VP8 " and len(data) >= 30:
            w = struct.unpack_from("<H", data, 26)[0] & 0x3FFF
            h = struct.unpack_from("<H", data, 28)[0] & 0x3FFF
            return ("WEBP", w, h)
    return (mime or "UNKNOWN", None, None)


def read_accessor(gltf: dict, bin_chunk: bytes, acc_idx: int) -> list:
    acc = gltf["accessors"][acc_idx]
    bv_idx = acc.get("bufferView")
    if bv_idx is None:
        return []
    bv = gltf["bufferViews"][bv_idx]
    comp_type = acc["componentType"]
    if comp_type not in COMP_FMT:
        return []
    fmt_c, comp_sz = COMP_FMT[comp_type]
    num_c = TYPE_NUM[acc["type"]]
    stride = bv.get("byteStride") or (comp_sz * num_c)
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    count = acc["count"]
    st = struct.Struct("<" + fmt_c * num_c)
    out = []
    for i in range(count):
        off = base + i * stride
        if off + st.size > len(bin_chunk):
            break
        vals = st.unpack_from(bin_chunk, off)
        out.append(vals[0] if num_c == 1 else vals)
    return out


def decode_data_uri(uri: str) -> Optional[bytes]:
    if not uri.startswith("data:"):
        return None
    comma = uri.find(",")
    if comma < 0:
        return None
    header = uri[:comma]
    payload = uri[comma + 1 :]
    if ";base64" in header:
        return base64.b64decode(payload)
    return payload.encode("utf-8", errors="ignore")


def inspect_glb(glb_path: pathlib.Path) -> Tuple[int, int]:
    """(error_count, warn_count) を返す。"""
    errs = 0
    warns = 0
    print(f"\n=== GLB INSPECT: {glb_path.as_posix()} ===")
    if not glb_path.is_file():
        print(f"  [ERROR] FILE_NOT_FOUND: {glb_path}")
        return (1, 0)

    raw = glb_path.read_bytes()
    size_bytes = len(raw)
    size_mb = size_bytes / (1024 * 1024)
    print(f"  Size: {size_bytes:,} bytes ({size_mb:.2f} MB)")
    if size_bytes > 10 * 1024 * 1024:
        print("  [WARN] FILE_SIZE_OVER_10MB: 10MB を超過しています")
        warns += 1

    if size_bytes < 20:
        print("  [ERROR] INVALID_GLB: ファイルが小さすぎます")
        return (errs + 1, warns)

    magic, version, _total_len = struct.unpack_from("<III", raw, 0)
    if magic != 0x46546C67 or version != 2:
        print(f"  [ERROR] INVALID_GLB: 非対応ヘッダ magic=0x{magic:x} version={version}")
        return (errs + 1, warns)

    c0_len, c0_type = struct.unpack_from("<II", raw, 12)
    if c0_type != 0x4E4F534A or 20 + c0_len > size_bytes:
        print("  [ERROR] INVALID_GLB: JSON チャンクが破損しています")
        return (errs + 1, warns)

    gltf = json.loads(raw[20 : 20 + c0_len].decode("utf-8"))
    bin_off = 20 + c0_len
    bin_chunk = b""
    if bin_off + 8 <= size_bytes:
        c1_len, c1_type = struct.unpack_from("<II", raw, bin_off)
        if c1_type == 0x004E4942:
            bin_chunk = raw[bin_off + 8 : bin_off + 8 + c1_len]

    ext_used = gltf.get("extensionsUsed") or []
    ext_req = gltf.get("extensionsRequired") or []
    print(f"  Extensions Used: {ext_used} | Required: {ext_req}")

    draco_required = "KHR_draco_mesh_compression" in ext_req
    if draco_required:
        print("  [ERROR] DRACO_REQUIRED: KHR_draco_mesh_compression が必須です（採用見送り推奨）")
        errs += 1

    has_transmission = "KHR_materials_transmission" in ext_used or "KHR_materials_transmission" in ext_req
    for mat in gltf.get("materials") or []:
        mext = mat.get("extensions") or {}
        if "KHR_materials_transmission" in mext:
            has_transmission = True
    if has_transmission:
        print("  [WARN] KHR_MATERIALS_TRANSMISSION: transmission=0 自動リセット必須（M1 iPad Air 二重パス回避）")
        warns += 1

    if "KHR_materials_pbrSpecularGlossiness" in ext_used or "KHR_materials_pbrSpecularGlossiness" in ext_req:
        print("  [INFO] KHR_materials_pbrSpecularGlossiness 使用（loaders.ts 互換プラグイン対象）")

    anims = [a.get("name") or f"<unnamed_{idx}>" for idx, a in enumerate(gltf.get("animations") or [])]
    print(f"  Animations ({len(anims)}): {anims}")

    images = gltf.get("images") or []
    print(f"  Embedded Images ({len(images)}):")
    for idx, im in enumerate(images):
        mime = im.get("mimeType") or ""
        img_bytes: Optional[bytes] = None
        if "bufferView" in im:
            bv = gltf["bufferViews"][im["bufferView"]]
            off = bv.get("byteOffset", 0)
            ln = bv["byteLength"]
            img_bytes = bin_chunk[off : off + ln]
        elif "uri" in im:
            img_bytes = decode_data_uri(im["uri"])
        if img_bytes is None:
            print(f"    [{idx}] external/missing ({mime})")
            continue
        fmt, w, h = parse_image_dimensions(img_bytes, mime)
        dim_str = f"{w}x{h}" if (w is not None and h is not None) else "unknown"
        flag = ""
        if w is not None and h is not None and max(w, h) > 1024:
            flag = " [WARN] TEXTURE_OVER_1024"
            warns += 1
        print(f"    [{idx}] {fmt} {dim_str} ({len(img_bytes):,} bytes){flag}")

    if draco_required:
        print("  Geometry: Draco 圧縮必須のため頂点/底面解析をスキップ")
        return (errs, warns)

    # ワールド変換後メッシュ走査
    nodes = gltf.get("nodes") or []
    scenes = gltf.get("scenes") or []
    root_indices = scenes[gltf.get("scene", 0)].get("nodes") or [] if scenes else []
    ident = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]

    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")
    total_tris = 0
    all_tris: List[Tuple[Tuple[float, float, float], Tuple[float, float, float], Tuple[float, float, float], float]] = []

    def walk(ni: int, parent_m: List[float]) -> None:
        nonlocal min_x, min_y, min_z, max_x, max_y, max_z, total_tris
        if ni < 0 or ni >= len(nodes):
            return
        nd = nodes[ni]
        if "matrix" in nd:
            local_m = [float(v) for v in nd["matrix"]]
        else:
            local_m = trs_to_mat4(
                nd.get("translation", [0.0, 0.0, 0.0]),
                nd.get("rotation", [0.0, 0.0, 0.0, 1.0]),
                nd.get("scale", [1.0, 1.0, 1.0]),
            )
        world_m = mat4_mul(parent_m, local_m)
        winding_flip = -1.0 if mat4_det3(world_m) < 0.0 else 1.0

        if "mesh" in nd:
            mesh = gltf["meshes"][nd["mesh"]]
            for prim in mesh.get("primitives") or []:
                mode = prim.get("mode", 4)
                if mode not in (4, 5, 6):
                    continue
                pos_idx = (prim.get("attributes") or {}).get("POSITION")
                if pos_idx is None:
                    continue
                raw_pts = read_accessor(gltf, bin_chunk, pos_idx)
                if not raw_pts:
                    continue
                pts = [transform_pt(world_m, (float(p[0]), float(p[1]), float(p[2]))) for p in raw_pts]
                for px, py, pz in pts:
                    if px < min_x: min_x = px
                    if py < min_y: min_y = py
                    if pz < min_z: min_z = pz
                    if px > max_x: max_x = px
                    if py > max_y: max_y = py
                    if pz > max_z: max_z = pz

                if "indices" in prim:
                    idxs = [int(i) for i in read_accessor(gltf, bin_chunk, prim["indices"])]
                else:
                    idxs = list(range(len(pts)))

                if mode == 4:
                    for k in range(0, len(idxs) - 2, 3):
                        i0, i1, i2 = idxs[k], idxs[k + 1], idxs[k + 2]
                        if i0 < len(pts) and i1 < len(pts) and i2 < len(pts):
                            all_tris.append((pts[i0], pts[i1], pts[i2], winding_flip))
                            total_tris += 1
                elif mode == 5:
                    for k in range(0, len(idxs) - 2):
                        if k % 2 == 0:
                            i0, i1, i2 = idxs[k], idxs[k + 1], idxs[k + 2]
                        else:
                            i0, i1, i2 = idxs[k + 1], idxs[k], idxs[k + 2]
                        if i0 < len(pts) and i1 < len(pts) and i2 < len(pts):
                            all_tris.append((pts[i0], pts[i1], pts[i2], winding_flip))
                            total_tris += 1
                elif mode == 6:
                    for k in range(1, len(idxs) - 1):
                        i0, i1, i2 = idxs[0], idxs[k], idxs[k + 1]
                        if i0 < len(pts) and i1 < len(pts) and i2 < len(pts):
                            all_tris.append((pts[i0], pts[i1], pts[i2], winding_flip))
                            total_tris += 1

        for ch in nd.get("children") or []:
            walk(ch, world_m)

    for r_idx in root_indices:
        walk(r_idx, ident)

    print(f"  Triangles: {total_tris:,}")
    if total_tris > 80_000:
        print("  [WARN] TRIS_OVER_80K: 80,000 tris を超過しています（採用見送り推奨）")
        warns += 1

    if total_tris == 0 or not math.isfinite(min_x):
        print("  [WARN] NO_TRIANGLES: 解析可能な三角形がありません")
        return (errs, warns + 1)

    dims_x = max_x - min_x
    dims_y = max_y - min_y
    dims_z = max_z - min_z
    print(f"  World BBox min=({min_x:.3f}, {min_y:.3f}, {min_z:.3f}) max=({max_x:.3f}, {max_y:.3f}, {max_z:.3f})")
    print(f"  World BBox dims=({dims_x:.3f}, {dims_y:.3f}, {dims_z:.3f})")

    if abs(min_y) > max(0.05, dims_y * 0.05):
        print(
            f"  [WARN] ORIGIN_MINY_OFFSET: minY={min_y:.3f} が原点 Y=0 からズレています（ロード時 Box3 接地正規化必須）"
        )
        warns += 1

    # 底面空洞リスク簡易判定（下位 15% 高さ帯の下向き法線面積 vs 水平投影 BBox 面積）
    band_y = min_y + 0.15 * dims_y
    bottom_down_proj = 0.0
    up_proj = 0.0
    for a, b, c, wflip in all_tris:
        ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
        nx = (uy * vz - uz * vy) * wflip
        ny = (uz * vx - ux * vz) * wflip
        nz = (ux * vy - uy * vx) * wflip
        mag = math.sqrt(nx * nx + ny * ny + nz * nz)
        if mag < 1e-12:
            continue
        area = 0.5 * mag
        ny_n = ny / mag
        cy = (a[1] + b[1] + c[1]) / 3.0
        if ny_n > 0.5:
            up_proj += area * ny_n
        if cy <= band_y and ny_n < -0.5:
            bottom_down_proj += area * abs(ny_n)

    horiz_bbox = max(1e-9, dims_x * dims_z)
    ratio_bbox = bottom_down_proj / horiz_bbox
    ratio_up = bottom_down_proj / max(1e-9, up_proj)
    print(
        f"  Bottom Coverage (lower 15% band, ny<-0.5): "
        f"ratio_vs_bbox={ratio_bbox * 100:.2f}% | ratio_vs_up={ratio_up * 100:.2f}%"
    )
    if dims_y > 1e-6 and ratio_bbox < 0.10:
        print(
            "  [WARN] OPEN_BOTTOM_RISK: 底面が開いている可能性大 → "
            "空中配置（アーチ等）禁止・周囲最小地面高さから深く埋め込むこと"
        )
        warns += 1
    else:
        print("  Bottom Coverage Status: OK (底面ポリゴンあり)")

    return (errs, warns)


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="my-3d-game 自動品質監査スクリプト")
    parser.add_argument("--changed", action="store_true", help="git diff の新規・変更 src/**/*.ts(x) を監査")
    parser.add_argument("--files", nargs="+", metavar="FILE", help="指定した .ts/.tsx ファイルを監査")
    parser.add_argument("--all", action="store_true", help="src/ 配下の全 .ts/.tsx ファイルを監査")
    parser.add_argument("--glb", nargs="+", metavar="GLB", help="指定した .glb ファイルを非破壊・底面空洞検査")
    args = parser.parse_args(argv)

    if not (args.changed or args.files or args.all or args.glb):
        parser.print_help()
        return 2

    root = find_repo_root()
    exit_code = 0

    if args.changed or args.files or args.all:
        targets: List[pathlib.Path] = []
        if args.all:
            targets = sorted(
                p.resolve()
                for p in (root / "src").rglob("*")
                if p.is_file() and p.suffix in (".ts", ".tsx")
            )
        else:
            seen: Set[pathlib.Path] = set()
            if args.changed:
                for p in get_changed_ts_files(root):
                    if p not in seen:
                        seen.add(p)
                        targets.append(p)
            if args.files:
                for raw_f in args.files:
                    fp = pathlib.Path(raw_f)
                    if not fp.is_absolute():
                        fp = (root / fp).resolve()
                    if fp.is_file() and fp not in seen:
                        seen.add(fp)
                        targets.append(fp)
        rc = run_code_audit(root, targets)
        if rc != 0:
            exit_code = rc

    if args.glb:
        total_errs = 0
        total_warns = 0
        for raw_g in args.glb:
            gp = pathlib.Path(raw_g)
            if not gp.is_absolute():
                gp = (root / gp).resolve()
            e, w = inspect_glb(gp)
            total_errs += e
            total_warns += w
        print(f"\nGLB Inspection Summary: {total_errs} error(s), {total_warns} warning(s)")
        if total_errs > 0:
            exit_code = 1

    return exit_code


if __name__ == "__main__":
    sys.exit(main())
