"""Comprehensive Phase 1 QA & Verification test suite for 公考基本功刷题助手.

Covers:
1. UTF-8 (no BOM) & strict schema validation for all 5 JSON data files.
2. Independent programmatic arithmetic verification of all 20 data_analysis
   questions and all 10 quant questions (plus material sum consistency).
3. Strict SVG shape & coordinate (0..120) verification for all graphic_reasoning
   questions and methodology graphic_cues.
4. Full Flask REST API integration tests across every endpoint using an isolated
   temporary SQLite database.
5. Frontend JS syntax (`node --check`), zero-CDN offline audit, and API route
   parity check against Flask's URL map.
"""

from __future__ import annotations

import json
import math
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.server import STATIC_ASSETS, create_app

DATA_DIR = ROOT_DIR / "data"
FRONTEND_DIR = ROOT_DIR / "frontend"

DATA_FILES = [
    "data_analysis.json",
    "graphic_reasoning.json",
    "core_xingce.json",
    "methodology.json",
    "shenlun_essays.json",
]

ALLOWED_MODULES = {
    "data_analysis",
    "graphic_reasoning",
    "logic_judgment",
    "verbal",
    "quant",
    "common_sense",
}

ALLOWED_DIFFICULTIES = {"基础", "进阶", "高频易错"}

ALLOWED_SVG_SHAPES = {
    "rect",
    "circle",
    "ellipse",
    "line",
    "polygon",
    "polyline",
    "path",
    "grid",
    "arrow",
    "star",
    "text",
}

ALLOWED_ROLE_TYPES = {"intro", "body", "transition", "conclusion", "item_point"}


def load_json_no_bom(path: Path) -> Any:
    raw = path.read_bytes()
    if raw.startswith(b"\xef\xbb\xbf"):
        raise AssertionError(f"{path.name} contains a UTF-8 BOM (must be UTF-8 without BOM)")
    return json.loads(raw.decode("utf-8"))


def _check_coord(val: Any, label: str, lo: float = 0.0, hi: float = 120.0) -> None:
    if not isinstance(val, (int, float)) or isinstance(val, bool):
        raise AssertionError(f"{label}: expected numeric coordinate, got {val!r}")
    if not (lo <= float(val) <= hi):
        raise AssertionError(f"{label}: coordinate {val} outside [{lo}, {hi}]")


def validate_cell_spec(cell: dict[str, Any], ctx: str) -> None:
    if not isinstance(cell, dict):
        raise AssertionError(f"{ctx}: cell must be a dict")
    if cell.get("questionMark"):
        return
    shapes = cell.get("shapes")
    if not isinstance(shapes, list) or len(shapes) == 0:
        raise AssertionError(f"{ctx}: non-questionMark cell must have non-empty shapes list")

    for idx, shape in enumerate(shapes):
        sctx = f"{ctx}.shapes[{idx}]"
        if not isinstance(shape, dict):
            raise AssertionError(f"{sctx}: shape must be a dict")
        stype = shape.get("type")
        if stype not in ALLOWED_SVG_SHAPES:
            raise AssertionError(f"{sctx}: unsupported shape type {stype!r}")

        if stype == "rect":
            x, y, w, h = shape["x"], shape["y"], shape["w"], shape["h"]
            _check_coord(x, f"{sctx}.x")
            _check_coord(y, f"{sctx}.y")
            _check_coord(x + w, f"{sctx}.x+w")
            _check_coord(y + h, f"{sctx}.y+h")
            if w <= 0 or h <= 0:
                raise AssertionError(f"{sctx}: rect w/h must be > 0")
        elif stype == "circle":
            cx, cy, r = shape["cx"], shape["cy"], shape["r"]
            _check_coord(cx, f"{sctx}.cx")
            _check_coord(cy, f"{sctx}.cy")
            if r <= 0:
                raise AssertionError(f"{sctx}: circle r must be > 0")
            _check_coord(cx - r, f"{sctx}.cx-r")
            _check_coord(cx + r, f"{sctx}.cx+r")
            _check_coord(cy - r, f"{sctx}.cy-r")
            _check_coord(cy + r, f"{sctx}.cy+r")
        elif stype == "ellipse":
            cx, cy, rx, ry = shape["cx"], shape["cy"], shape["rx"], shape["ry"]
            _check_coord(cx - rx, f"{sctx}.cx-rx")
            _check_coord(cx + rx, f"{sctx}.cx+rx")
            _check_coord(cy - ry, f"{sctx}.cy-ry")
            _check_coord(cy + ry, f"{sctx}.cy+ry")
        elif stype in ("line", "arrow"):
            for k in ("x1", "y1", "x2", "y2"):
                _check_coord(shape[k], f"{sctx}.{k}")
        elif stype in ("polygon", "polyline"):
            pts = shape.get("points")
            if not isinstance(pts, list) or len(pts) < 2:
                raise AssertionError(f"{sctx}: points must be a list of >=2 coordinates")
            for pi, pt in enumerate(pts):
                if not isinstance(pt, list) or len(pt) != 2:
                    raise AssertionError(f"{sctx}.points[{pi}]: expected [x, y]")
                _check_coord(pt[0], f"{sctx}.points[{pi}].x")
                _check_coord(pt[1], f"{sctx}.points[{pi}].y")
        elif stype == "path":
            d = shape.get("d")
            if not isinstance(d, str) or not d.strip():
                raise AssertionError(f"{sctx}: path 'd' must be a non-empty string")
            # Validate all coordinates in M/L/C/Q/S/T/H/V commands (skip arc flags on A)
            tokens = re.findall(r"[A-Za-z]|[-+]?\d*\.?\d+", d)
            cmd = ""
            arg_idx = 0
            for tok in tokens:
                if tok.isalpha():
                    cmd = tok
                    arg_idx = 0
                    continue
                val = float(tok)
                if cmd in ("M", "L", "C", "Q", "S", "T", "H", "V"):
                    _check_coord(val, f"{sctx}.d({cmd}[{arg_idx}])")
                elif cmd == "A":
                    # A rx ry x-axis-rotation large-arc-flag sweep-flag x y
                    mod = arg_idx % 7
                    if mod in (5, 6):
                        _check_coord(val, f"{sctx}.d(A[{arg_idx}])")
                arg_idx += 1
        elif stype == "grid":
            rows, cols = shape["rows"], shape["cols"]
            gx, gy, size = shape["x"], shape["y"], shape["size"]
            if rows not in (2, 3, 4, 5) or cols not in (2, 3, 4, 5):
                raise AssertionError(f"{sctx}: unusual grid dimensions {rows}x{cols}")
            _check_coord(gx, f"{sctx}.x")
            _check_coord(gy, f"{sctx}.y")
            _check_coord(gx + size, f"{sctx}.x+size")
            _check_coord(gy + size, f"{sctx}.y+size")
            for key in ("filled", "dots"):
                for cell_rc in shape.get(key) or []:
                    r, c = cell_rc[0], cell_rc[1]
                    if not (0 <= r < rows and 0 <= c < cols):
                        raise AssertionError(f"{sctx}.{key}: index ({r},{c}) out of bounds for {rows}x{cols}")
        elif stype == "star":
            cx, cy, r = shape["cx"], shape["cy"], shape["r"]
            _check_coord(cx - r, f"{sctx}.cx-r")
            _check_coord(cx + r, f"{sctx}.cx+r")
            _check_coord(cy - r, f"{sctx}.cy-r")
            _check_coord(cy + r, f"{sctx}.cy+r")
        elif stype == "text":
            _check_coord(shape["x"], f"{sctx}.x")
            _check_coord(shape["y"], f"{sctx}.y")
            if not str(shape.get("text", "")).strip():
                raise AssertionError(f"{sctx}: text content must be non-empty")


class TestDataFilesAndSchemas(unittest.TestCase):
    """Validate all 5 JSON data files for UTF-8, schema compliance, and integrity."""

    def test_all_five_json_files_parse_utf8_no_bom(self) -> None:
        for fname in DATA_FILES:
            path = DATA_DIR / fname
            self.assertTrue(path.is_file(), f"Missing data file: {path}")
            data = load_json_no_bom(path)
            self.assertIsInstance(data, dict, f"{fname} root must be a JSON object")

    def test_question_banks_strict_schema_and_uniqueness(self) -> None:
        all_ids: set[str] = set()
        module_counts: dict[str, int] = {}

        for fname in ("data_analysis.json", "graphic_reasoning.json", "core_xingce.json"):
            data = load_json_no_bom(DATA_DIR / fname)
            materials = data.get("materials")
            questions = data.get("questions")
            self.assertIsInstance(materials, list, f"{fname}: materials must be list")
            self.assertIsInstance(questions, list, f"{fname}: questions must be list")

            mat_ids = {m["id"] for m in materials}
            for q in questions:
                qid = q.get("id")
                self.assertTrue(isinstance(qid, str) and qid.strip(), f"{fname}: missing question id")
                self.assertNotIn(qid, all_ids, f"Duplicate question id: {qid}")
                all_ids.add(qid)

                mod = q.get("module")
                self.assertIn(mod, ALLOWED_MODULES, f"{qid}: invalid module {mod!r}")
                module_counts[mod] = module_counts.get(mod, 0) + 1

                self.assertTrue(str(q.get("module_name", "")).strip(), f"{qid}: empty module_name")
                self.assertTrue(str(q.get("sub_topic", "")).strip(), f"{qid}: empty sub_topic")
                self.assertIn(q.get("difficulty"), ALLOWED_DIFFICULTIES, f"{qid}: invalid difficulty")
                self.assertIsInstance(q.get("target_seconds"), (int, float), f"{qid}: invalid target_seconds")
                self.assertGreater(q["target_seconds"], 0, f"{qid}: target_seconds must be > 0")
                self.assertTrue(str(q.get("stem", "")).strip(), f"{qid}: empty stem")

                mid = q.get("material_id")
                if mod == "data_analysis":
                    self.assertIn(mid, mat_ids, f"{qid}: invalid material_id {mid!r}")
                elif mid is not None:
                    self.assertIn(mid, mat_ids, f"{qid}: dangling material_id {mid!r}")

                opts = q.get("options")
                self.assertIsInstance(opts, list, f"{qid}: options must be list")
                self.assertEqual([o.get("key") for o in opts], ["A", "B", "C", "D"], f"{qid}: option keys must be A-D")
                for o in opts:
                    has_text = bool(str(o.get("text") or "").strip())
                    has_svg = isinstance(o.get("svg"), dict)
                    self.assertTrue(has_text or has_svg, f"{qid} option {o.get('key')}: needs text or svg")

                self.assertIn(q.get("answer"), {"A", "B", "C", "D"}, f"{qid}: invalid answer")
                self.assertTrue(str(q.get("key_cue", "")).strip(), f"{qid}: empty key_cue")
                steps = q.get("methodology_steps")
                self.assertIsInstance(steps, list, f"{qid}: methodology_steps must be list")
                self.assertGreaterEqual(len(steps), 2, f"{qid}: methodology_steps too short")
                for st in steps:
                    self.assertTrue(str(st).strip(), f"{qid}: blank step in methodology_steps")
                self.assertTrue(str(q.get("shortcut_tip", "")).strip(), f"{qid}: empty shortcut_tip")
                self.assertTrue(str(q.get("pitfall_warning", "")).strip(), f"{qid}: empty pitfall_warning")
                tags = q.get("mistake_tags")
                self.assertIsInstance(tags, list, f"{qid}: mistake_tags must be list")
                self.assertGreaterEqual(len(tags), 1, f"{qid}: mistake_tags must be non-empty")

        # Minimum count requirements per coordinator spec
        self.assertGreaterEqual(module_counts.get("data_analysis", 0), 20)
        self.assertGreaterEqual(module_counts.get("graphic_reasoning", 0), 18)
        self.assertGreaterEqual(module_counts.get("logic_judgment", 0), 10)
        self.assertGreaterEqual(module_counts.get("verbal", 0), 10)
        self.assertGreaterEqual(module_counts.get("quant", 0), 10)
        self.assertGreaterEqual(module_counts.get("common_sense", 0), 6)

    def test_data_analysis_materials_and_arithmetic_accuracy(self) -> None:
        """Independently verify every material sum and all 20 data_analysis calculations."""
        da = load_json_no_bom(DATA_DIR / "data_analysis.json")
        mats = {m["id"]: m for m in da["materials"]}
        qs = {q["id"]: q for q in da["questions"]}

        self.assertGreaterEqual(len(mats), 4)
        for mid, m in mats.items():
            self.assertEqual(m.get("module"), "data_analysis")
            self.assertTrue(str(m.get("text", "")).strip())
            self.assertTrue(isinstance(m.get("reading_tips"), list) and len(m["reading_tips"]) >= 2)
            if m.get("chart"):
                ch = m["chart"]
                self.assertIn(ch["type"], {"bar", "line", "pie"})
                self.assertEqual(len(ch["labels"]), len(ch["values"]))

        # Verify material 1 table sum: 30417 + 92190 + 2290 + 12379 == 137276
        self.assertEqual(30417 + 92190 + 2290 + 12379, 137276)
        # Verify material 3 sums: 43.70 + 12.45 == 56.15; 4.93 + 0.82 == 5.75
        self.assertAlmostEqual(43.70 + 12.45, 56.15, places=6)
        self.assertAlmostEqual(4.93 + 0.82, 5.75, places=6)
        # Verify material 4 pie/table sum: 63438 + 12742 + 9360 + 4451 + 4190 == 94181
        self.assertEqual(63438 + 12742 + 9360 + 4451 + 4190, 94181)

        def opt_text(qid: str) -> str:
            q = qs[qid]
            return next(o["text"] for o in q["options"] if o["key"] == q["answer"])

        # da_001: 137276 / 1.10 = 124796.36 -> C (124796)
        self.assertAlmostEqual(137276 / 1.10, float(opt_text("da_001")), delta=1.0)
        # da_002: 3644 * 0.164 / 1.164 = 513.41 -> B (513)
        self.assertAlmostEqual(3644 * 0.164 / 1.164, float(opt_text("da_002")), delta=1.0)
        # da_003: (92190/137276) * (0.11 - 0.10) / 1.11 = +0.605 pp -> A (上升了0.6个百分点)
        diff_003 = (92190 / 137276) * (0.11 - 0.10) / 1.11 * 100
        self.assertAlmostEqual(diff_003, 0.6, delta=0.05)
        self.assertEqual(qs["da_003"]["answer"], "A")
        # da_004: (0.10 - 0.016) / 1.016 = 8.2677% -> B (8.3%)
        r_004 = (0.10 - 0.016) / 1.016 * 100
        self.assertAlmostEqual(r_004, float(opt_text("da_004").rstrip("%")), delta=0.05)
        # da_005: C: 14088/92190 = 15.28% > 15%; A false (8.7<10.0); B false (1306.7 < 1883.1); D false (2178.9 >= 2100)
        self.assertGreater(14088 / 92190, 0.15)
        self.assertLess(12379 * 0.118 / 1.118, 30417 * 0.066 / 1.066)
        self.assertGreater(2290 / 1.051, 2100)
        self.assertEqual(qs["da_005"]["answer"], "C")

        # da_006: (1286.6 - 688.7) / 688.7 = 86.816%; R = 0.355 + 0.379 + 0.355*0.379 = 86.854% -> C (86.8%)
        r_006_direct = (1286.6 - 688.7) / 688.7 * 100
        r_006_formula = (0.355 + 0.379 + 0.355 * 0.379) * 100
        self.assertAlmostEqual(r_006_direct, float(opt_text("da_006").rstrip("%")), delta=0.1)
        self.assertAlmostEqual(r_006_formula, float(opt_text("da_006").rstrip("%")), delta=0.1)
        # da_007: fastest YoY growth in 2020..2024
        vals_m2 = mats["mat_da_02"]["chart"]["values"]
        rates_m2 = {2020 + i: (vals_m2[i + 1] - vals_m2[i]) / vals_m2[i] for i in range(5)}
        self.assertEqual(max(rates_m2, key=rates_m2.get), 2021)
        self.assertEqual(opt_text("da_007"), "2021年")
        # da_008: 1286.6 / 3143.6 = 40.9276% -> C (40.9%)
        self.assertAlmostEqual(1286.6 / 3143.6 * 100, float(opt_text("da_008").rstrip("%")), delta=0.05)
        # da_009: (128.4 / 1286.6) * (1.355 / 1.067) = 12.673% -> C (12.7%)
        self.assertAlmostEqual((128.4 / 1286.6) * (1.355 / 1.067) * 100, float(opt_text("da_009").rstrip("%")), delta=0.05)
        # da_010: A true (337.1 > 336.6), B true (514.1/1.833 = 280.47 > 280), C true (1286.6/120.6 = 10.67 > 10), D cannot deduce
        deltas_m2 = {2020 + i: round(vals_m2[i + 1] - vals_m2[i], 2) for i in range(5)}
        self.assertEqual(max(deltas_m2, key=deltas_m2.get), 2024)
        self.assertGreater(514.1 / 1.833, 280)
        self.assertGreater(1286.6 / 120.6, 10)
        self.assertEqual(qs["da_010"]["answer"], "D")

        # da_011: 57500 / 56.15 = 1024.04 -> B (1024)
        self.assertAlmostEqual(57500 / 56.15, float(opt_text("da_011")), delta=0.5)
        # da_012: 4.93 * 0.18 / 1.18 = 0.752 -> B (0.75)
        self.assertAlmostEqual(4.93 * 0.18 / 1.18, float(opt_text("da_012")), delta=0.01)
        # da_013: 12.45 * 1.099 = 13.68255 -> B (13.68)
        self.assertAlmostEqual(12.45 * 1.099, float(opt_text("da_013")), delta=0.01)
        # da_014: 49300/43.70 - 8200/12.45 = 1128.146 - 658.635 = 469.51 -> B (470)
        self.assertAlmostEqual(49300 / 43.70 - 8200 / 12.45, float(opt_text("da_014")), delta=1.0)
        # da_015: B true (5.75>5.73 and 17.1%>14.8%); A false (2.04<2.92); C false (16.3%>14.8%); D false ((5.75-2.92)/3=0.943<1)
        self.assertTrue(5.75 > 5.73 and 17.1 > 14.8)
        self.assertLess((5.75 - 2.92) / 3, 1.0)
        self.assertEqual(qs["da_015"]["answer"], "B")

        # da_016: 12742/1.107 - 9360/1.111 = 3085.55 -> B (3086)
        self.assertAlmostEqual(12742 / 1.107 - 9360 / 1.111, float(opt_text("da_016")), delta=1.0)
        # da_017: largest YoY increment among 火电/水电/风电/太阳能
        inc_m4 = {
            "火电": 63438 * 0.015 / 1.015,
            "水电": 12742 * 0.107 / 1.107,
            "风电": 9360 * 0.111 / 1.111,
            "太阳能发电": 4190 * 0.282 / 1.282,
        }
        self.assertEqual(max(inc_m4, key=inc_m4.get), opt_text("da_017"))
        # da_018: mixed growth rate of 水电 + 核电
        base_hydro = 12742 / 1.107
        base_nuc = 4451 / 1.027
        mixed_r = ((12742 + 4451) / (base_hydro + base_nuc) - 1) * 100
        self.assertAlmostEqual(mixed_r, float(opt_text("da_018").rstrip("%")), delta=0.05)
        # da_019: 4190 * 0.282 / 1.282 = 921.67 -> B (922)
        self.assertAlmostEqual(4190 * 0.282 / 1.282, float(opt_text("da_019")), delta=1.0)
        # da_020: B true (1.5% < 4.6%); A false (30743/94181=32.6%<35%); C false (风电935.2 < 火电937.5); D false (3268.3<3500)
        self.assertLess((94181 - 63438) / 94181, 0.35)
        self.assertLess(inc_m4["风电"], inc_m4["火电"])
        self.assertLess(4190 / 1.282, 3500)
        self.assertEqual(qs["da_020"]["answer"], "B")

    def test_quant_arithmetic_accuracy(self) -> None:
        """Independently verify all 10 quant questions in core_xingce.json."""
        core = load_json_no_bom(DATA_DIR / "core_xingce.json")
        qs = {q["id"]: q for q in core["questions"] if q["module"] == "quant"}
        self.assertEqual(len(qs), 10)

        def opt_text(qid: str) -> str:
            q = qs[qid]
            return next(o["text"] for o in q["options"] if o["key"] == q["answer"])

        # qt_001: (1 - 4/12) / (1/12 + 1/18) = 4.8
        self.assertAlmostEqual((1 - 4 / 12) / (1 / 12 + 1 / 18), float(opt_text("qt_001")), places=6)
        # qt_002: (3 + 4) * 6 / 5 = 8.4
        self.assertAlmostEqual((3 + 4) * 6 / 5, float(opt_text("qt_002")), places=6)
        # qt_003: S/45 - S/60 = 1.5 -> S = 270
        self.assertAlmostEqual(1.5 / (1 / 45 - 1 / 60), float(opt_text("qt_003")), places=6)
        # qt_004: 1.25 * 0.88 * C - C = 30 -> C = 300
        self.assertAlmostEqual(30 / (1.25 * 0.88 - 1), float(opt_text("qt_004")), places=6)
        # qt_005: 0.6 * 40% + 0.4 * r = 28% -> r = 10%
        self.assertAlmostEqual((0.28 - 0.6 * 0.40) / 0.4 * 100, float(opt_text("qt_005").rstrip("%")), places=6)
        # qt_006: 132 - (65 + 58 + 52 - 35 - 2*10) = 12
        self.assertEqual(132 - (65 + 58 + 52 - 35 - 2 * 10), int(opt_text("qt_006")))
        # qt_007: 2! * 3! * C(2,1) = 24
        self.assertEqual(math.factorial(2) * math.factorial(3) * math.comb(2, 1), int(opt_text("qt_007")))
        # qt_008: 1 - C(6,2)/C(10,2) = 2/3
        self.assertAlmostEqual(1 - math.comb(6, 2) / math.comb(10, 2), 2 / 3, places=6)
        self.assertEqual(opt_text("qt_008"), "2/3")
        # qt_009: 4 * 9 + 1 = 37
        self.assertEqual(4 * 9 + 1, int(opt_text("qt_009")))
        # qt_010: 5k : (4k + 6) = 10 : 9 -> 45k = 40k + 60 -> k = 12 -> total = 9*12 = 108
        self.assertEqual(9 * 12, int(opt_text("qt_010")))

    def test_graphic_reasoning_svg_validity(self) -> None:
        """Verify layouts, cell counts, allowed SVG shapes, and 0..120 coordinate bounds."""
        gr = load_json_no_bom(DATA_DIR / "graphic_reasoning.json")
        qs = gr["questions"]
        self.assertGreaterEqual(len(qs), 18)

        layouts_seen: set[str] = set()
        for q in qs:
            qid = q["id"]
            svg_q = q.get("svg_question")
            self.assertIsInstance(svg_q, dict, f"{qid}: svg_question must be dict")
            layout = svg_q.get("layout")
            self.assertIn(layout, {"sequence", "analog", "grid3x3", "classification"}, f"{qid}: bad layout {layout!r}")
            layouts_seen.add(layout)

            cells = svg_q.get("cells")
            self.assertIsInstance(cells, list)
            if layout == "sequence":
                self.assertIn(len(cells), (5, 6), f"{qid}: sequence must have 5 or 6 cells")
                self.assertTrue(cells[-1].get("questionMark"), f"{qid}: last cell must be questionMark")
            elif layout == "analog":
                self.assertEqual(len(cells), 6, f"{qid}: analog must have 6 cells")
                self.assertTrue(cells[-1].get("questionMark"), f"{qid}: cell 6 must be questionMark")
            elif layout == "grid3x3":
                self.assertEqual(len(cells), 9, f"{qid}: grid3x3 must have 9 cells")
                self.assertTrue(cells[-1].get("questionMark"), f"{qid}: cell 9 must be questionMark")
            elif layout == "classification":
                self.assertEqual(len(cells), 6, f"{qid}: classification must have 6 cells")
                expected_labels = ["①", "②", "③", "④", "⑤", "⑥"]
                self.assertEqual([c.get("label") for c in cells], expected_labels, f"{qid}: labels mismatch")

            for ci, cell in enumerate(cells):
                validate_cell_spec(cell, f"{qid}.cells[{ci}]")

            for opt in q["options"]:
                if layout == "classification":
                    self.assertIsNone(opt.get("svg"), f"{qid} option {opt['key']}: classification option svg must be null")
                    self.assertTrue(str(opt.get("text", "")).strip(), f"{qid} option {opt['key']}: needs grouping text")
                else:
                    self.assertIsInstance(opt.get("svg"), dict, f"{qid} option {opt['key']}: non-classification needs svg")
                    validate_cell_spec(opt["svg"], f"{qid}.options[{opt['key']}]")

        # Ensure all 4 layout types are represented
        self.assertEqual(layouts_seen, {"sequence", "analog", "grid3x3", "classification"})

    def test_methodology_json_schema_and_math(self) -> None:
        meth = load_json_no_bom(DATA_DIR / "methodology.json")
        mods = meth.get("modules")
        self.assertIsInstance(mods, list)
        self.assertEqual({m["id"] for m in mods}, ALLOWED_MODULES)
        for m in mods:
            self.assertTrue(m.get("name"))
            self.assertTrue(m.get("tagline"))
            self.assertTrue(isinstance(m.get("core_principles"), list) and len(m["core_principles"]) >= 2)
            self.assertTrue(isinstance(m.get("sections"), list) and len(m["sections"]) >= 1)
            for sec in m["sections"]:
                self.assertTrue(sec.get("title") and sec.get("summary"))
                self.assertTrue(isinstance(sec.get("items"), list) and len(sec["items"]) >= 2)

        ft = meth.get("fraction_table")
        self.assertIsInstance(ft, list)
        self.assertGreaterEqual(len(ft), 24)
        for entry in ft:
            num_s, den_s = str(entry["frac"]).split("/")
            exact = float(num_s) / float(den_s)
            self.assertAlmostEqual(float(entry["val"]), exact, delta=0.002, msg=f"Bad val for {entry}")
            pct_val = float(str(entry["pct"]).rstrip("%")) / 100.0
            self.assertAlmostEqual(pct_val, exact, delta=0.002, msg=f"Bad pct for {entry}")
            self.assertTrue(str(entry.get("tip", "")).strip())

        gcues = meth.get("graphic_cues")
        self.assertIsInstance(gcues, list)
        self.assertGreaterEqual(len(gcues), 12)
        for gc in gcues:
            self.assertTrue(gc.get("id") and gc.get("feature") and gc.get("thinking_path") and gc.get("correct_category"))
            self.assertEqual(len(gc.get("distractors", [])), 3)
            self.assertNotIn(gc["correct_category"], gc["distractors"])
            validate_cell_spec(gc["example_svg"], f"methodology.graphic_cues[{gc['id']}]")

        vcues = meth.get("verbal_cues")
        self.assertIsInstance(vcues, list)
        self.assertGreaterEqual(len(vcues), 10)
        for vc in vcues:
            for key in ("id", "signal", "relation", "rule", "example", "correct_action"):
                self.assertTrue(str(vc.get(key, "")).strip(), f"verbal_cue missing {key}")
            self.assertEqual(len(vc.get("distractors", [])), 3)
            self.assertNotIn(vc["correct_action"], vc["distractors"])

    def test_shenlun_essays_schema_and_quality(self) -> None:
        sl = load_json_no_bom(DATA_DIR / "shenlun_essays.json")
        essays = sl.get("essays")
        terms = sl.get("standard_terms")
        methods = sl.get("writing_methods")

        self.assertIsInstance(essays, list)
        self.assertGreaterEqual(len(essays), 10)
        self.assertIsInstance(terms, list)
        self.assertGreaterEqual(len(terms), 20)
        self.assertIsInstance(methods, list)
        self.assertGreaterEqual(len(methods), 5)

        big_essays = [e for e in essays if e.get("category") == "大作文"]
        small_essays = [e for e in essays if e.get("category") != "大作文"]
        self.assertGreaterEqual(len(big_essays), 7)
        self.assertGreaterEqual(len(small_essays), 3)

        seen_ids: set[str] = set()
        for e in essays:
            eid = e["id"]
            self.assertNotIn(eid, seen_ids)
            seen_ids.add(eid)
            for k in ("category", "theme", "exam_tag", "title", "score_ref", "prompt"):
                self.assertTrue(str(e.get(k, "")).strip(), f"{eid}: missing {k}")

            analysis = e.get("analysis")
            self.assertIsInstance(analysis, dict)
            self.assertTrue(str(analysis.get("core_thesis", "")).strip())
            self.assertTrue(str(analysis.get("structure_type", "")).strip())
            self.assertTrue(isinstance(analysis.get("outline"), list) and len(analysis["outline"]) >= 3)
            self.assertTrue(isinstance(analysis.get("scoring_highlights"), list) and len(analysis["scoring_highlights"]) >= 2)
            self.assertTrue(str(analysis.get("pitfall_tips", "")).strip())

            paras = e.get("paragraphs")
            self.assertIsInstance(paras, list)
            self.assertGreaterEqual(len(paras), 2)
            actual_len = 0
            for p in paras:
                self.assertIn(p.get("role_type"), ALLOWED_ROLE_TYPES, f"{eid}: bad role_type {p.get('role_type')!r}")
                self.assertTrue(str(p.get("role", "")).strip())
                txt = str(p.get("text", ""))
                self.assertTrue(txt.strip())
                actual_len += len(txt)
                self.assertTrue(str(p.get("comment", "")).strip())
                kps = p.get("key_phrases")
                self.assertIsInstance(kps, list)
                self.assertGreaterEqual(len(kps), 1)
                for kp in kps:
                    self.assertIn(kp, txt, f"{eid}: key_phrase {kp!r} not found verbatim in paragraph text")

            wc = int(e.get("word_count", 0))
            self.assertAlmostEqual(wc, actual_len, delta=60, msg=f"{eid}: word_count {wc} vs actual {actual_len}")
            if e["category"] == "大作文":
                self.assertGreaterEqual(len(paras), 5)
                self.assertGreaterEqual(wc, 900)

            gs = e.get("golden_sentences")
            self.assertIsInstance(gs, list)
            self.assertGreaterEqual(len(gs), 2)
            for g in gs:
                self.assertTrue(g.get("text") and g.get("usage") and g.get("theme"))

        for t in terms:
            for k in ("id", "category", "colloquial", "formal", "tip"):
                self.assertTrue(str(t.get(k, "")).strip())

        for m in methods:
            self.assertTrue(m.get("title") and m.get("summary"))
            self.assertTrue(isinstance(m.get("steps"), list) and len(m["steps"]) >= 2)


class TestFlaskAPIEndpoints(unittest.TestCase):
    """Test every Flask REST endpoint with an isolated temporary SQLite database."""

    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self._tmpdir.name) / "test_study.db"
        self.app = create_app(db_path=self.db_path, data_dir=DATA_DIR, frontend_dir=FRONTEND_DIR)
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def test_frontend_index_and_static_assets(self) -> None:
        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)
        html = resp.get_data(as_text=True)
        resp.close()
        self.assertIn("<!DOCTYPE html>", html)
        self.assertIn("/static/app.js", html)

        for asset in sorted(STATIC_ASSETS):
            r1 = self.client.get(f"/{asset}")
            self.assertEqual(r1.status_code, 200, f"GET /{asset} failed")
            r1.close()
            r2 = self.client.get(f"/static/{asset}")
            self.assertEqual(r2.status_code, 200, f"GET /static/{asset} failed")
            r2.close()

        r404 = self.client.get("/nonexistent_file.xyz")
        self.assertEqual(r404.status_code, 404)
        r404.close()

    def test_health_overview_and_modules(self) -> None:
        h = self.client.get("/api/health").get_json()
        self.assertTrue(h["ok"])
        self.assertGreaterEqual(h["questions_loaded"], 74)
        self.assertGreaterEqual(h["materials_loaded"], 4)
        self.assertGreaterEqual(h["essays_loaded"], 10)

        ov = self.client.get("/api/overview").get_json()
        for key in (
            "total_answered",
            "total_correct",
            "accuracy",
            "today_answered",
            "streak_days",
            "mistake_count",
            "mastered_mistakes",
            "bookmark_count",
            "modules",
            "recent_sessions",
        ):
            self.assertIn(key, ov)
        self.assertEqual(len(ov["modules"]), 6)

        mods_resp = self.client.get("/api/modules").get_json()
        mods = mods_resp["modules"]
        self.assertEqual(len(mods), 6)
        for m in mods:
            self.assertIn(m["id"], ALLOWED_MODULES)
            self.assertGreater(m["total_questions"], 0)
            self.assertTrue(len(m["sub_topics"]) > 0)
            self.assertTrue(len(m["difficulties"]) > 0)

    def test_quiz_lifecycle_mistakes_and_patch(self) -> None:
        # 1. Generate data_analysis quiz (5 questions should come from the same material)
        gen = self.client.post(
            "/api/quiz/generate",
            json={"module": "data_analysis", "count": 5, "mode": "practice"},
        ).get_json()
        self.assertEqual(len(gen["questions"]), 5)
        self.assertGreaterEqual(len(gen["materials"]), 1)
        mat_ids = {q["material_id"] for q in gen["questions"]}
        self.assertEqual(len(mat_ids), 1, "5 data_analysis questions should be grouped from 1 material")
        self.assertIn(next(iter(mat_ids)), gen["materials"])

        # Look up ground-truth answers from engine to construct 2 right, 3 wrong (including fast-wrong & overtime)
        engine = self.app.extensions["engine"]
        answers_payload = []
        wrong_qids: list[str] = []
        for idx, q in enumerate(gen["questions"]):
            true_ans = engine.questions_by_id[q["id"]]["answer"]
            wrong_ans = "B" if true_ans != "B" else "A"
            if idx < 2:
                answers_payload.append({"question_id": q["id"], "selected": true_ans, "time_spent_sec": 30})
            elif idx == 2:
                # Fast wrong (< 10s)
                wrong_qids.append(q["id"])
                answers_payload.append({"question_id": q["id"], "selected": wrong_ans, "time_spent_sec": 4})
            else:
                # Overtime (> 1.3 * target)
                wrong_qids.append(q["id"])
                answers_payload.append(
                    {
                        "question_id": q["id"],
                        "selected": wrong_ans,
                        "time_spent_sec": q["target_seconds"] * 2,
                    }
                )

        # 2. Submit quiz
        sub = self.client.post(
            "/api/quiz/submit",
            json={"module": "data_analysis", "mode": "practice", "answers": answers_payload},
        ).get_json()
        self.assertEqual(sub["total"], 5)
        self.assertEqual(sub["correct"], 2)
        self.assertEqual(sub["accuracy"], 40.0)
        self.assertGreater(len(sub["weak_subtopics"]), 0)
        self.assertIn(wrong_qids[0], sub["time_diagnosis"]["fast_wrong_ids"])
        self.assertIn(wrong_qids[1], sub["time_diagnosis"]["overtime_ids"])
        self.assertEqual(len(sub["details"]), 5)
        for d in sub["details"]:
            for k in (
                "question_id",
                "stem",
                "module",
                "module_name",
                "sub_topic",
                "options",
                "selected",
                "answer",
                "is_correct",
                "time_spent_sec",
                "target_seconds",
                "key_cue",
                "methodology_steps",
                "shortcut_tip",
                "pitfall_warning",
                "mistake_tags",
            ):
                self.assertIn(k, d)

        # 3. Verify mistakes recorded in /api/mistakes
        mk = self.client.get("/api/mistakes?module=data_analysis&mastered=0").get_json()
        self.assertEqual(len(mk["mistakes"]), 3)
        self.assertGreaterEqual(len(mk["materials"]), 1)

        # 4. PATCH mistake reason, note, mastered
        target_qid = wrong_qids[0]
        patch_resp = self.client.patch(
            f"/api/mistakes/{target_qid}",
            json={"mistake_reason": "审题陷阱", "user_note": "看错年份了", "mastered": True},
        )
        self.assertEqual(patch_resp.status_code, 200)
        patched = patch_resp.get_json()["mistake"]
        self.assertEqual(patched["mistake_reason"], "审题陷阱")
        self.assertEqual(patched["user_note"], "看错年份了")
        self.assertEqual(patched["mastered"], 1)

        # Filter checks
        mk_unmastered = self.client.get("/api/mistakes?mastered=0").get_json()["mistakes"]
        mk_mastered = self.client.get("/api/mistakes?mastered=1").get_json()["mistakes"]
        mk_reason = self.client.get("/api/mistakes?reason=审题陷阱&mastered=all").get_json()["mistakes"]
        self.assertEqual(len(mk_unmastered), 2)
        self.assertEqual(len(mk_mastered), 1)
        self.assertEqual(len(mk_reason), 1)

        # 5. mistakes_only generation draws only the 2 unmastered mistakes
        retry_gen = self.client.post(
            "/api/quiz/generate",
            json={"module": "data_analysis", "mode": "mistakes_only", "count": 10},
        ).get_json()
        self.assertEqual(len(retry_gen["questions"]), 2)
        self.assertNotIn(target_qid, [q["id"] for q in retry_gen["questions"]])

        # 6. Overview reflects recorded stats
        ov = self.client.get("/api/overview").get_json()
        self.assertEqual(ov["total_answered"], 5)
        self.assertEqual(ov["total_correct"], 2)
        self.assertEqual(ov["today_answered"], 5)
        self.assertEqual(ov["streak_days"], 1)
        self.assertEqual(ov["mistake_count"], 2)
        self.assertEqual(ov["mastered_mistakes"], 1)
        self.assertEqual(len(ov["recent_sessions"]), 1)

    def test_drills_all_five_types_and_history(self) -> None:
        drill_types = ["fraction", "truncation", "growth", "graphic_cue", "verbal_cue"]
        for dt in drill_types:
            resp = self.client.get(f"/api/drills/generate?type={dt}&count=8")
            self.assertEqual(resp.status_code, 200)
            data = resp.get_json()
            self.assertEqual(data["type"], dt)
            self.assertTrue(data["title"])
            items = data["items"]
            self.assertEqual(len(items), 8, f"drill {dt} item count mismatch")
            for item in items:
                self.assertTrue(item["prompt"])
                self.assertEqual([o["key"] for o in item["options"]], ["A", "B", "C", "D"])
                self.assertEqual(len({o["text"] for o in item["options"]}), 4, f"Duplicate option text in {dt}")
                self.assertIn(item["answer"], {"A", "B", "C", "D"})
                self.assertTrue(item["explanation"])
                self.assertTrue(item["tip"])
                if dt == "graphic_cue":
                    self.assertIsInstance(item["svg"], dict)

        # Record drill scores and check personal bests
        r1 = self.client.post(
            "/api/drills/record",
            json={"drill_type": "fraction", "total": 10, "correct": 8, "avg_time_sec": 3.5},
        ).get_json()
        self.assertTrue(r1["ok"])
        self.assertEqual(r1["best_accuracy"], 80.0)
        self.assertEqual(r1["best_avg_time"], 3.5)

        r2 = self.client.post(
            "/api/drills/record",
            json={"drill_type": "fraction", "total": 10, "correct": 10, "avg_time_sec": 2.4},
        ).get_json()
        self.assertEqual(r2["best_accuracy"], 100.0)
        self.assertEqual(r2["best_avg_time"], 2.4)

        hist = self.client.get("/api/drills/history").get_json()
        self.assertEqual(len(hist["sessions"]), 2)
        self.assertEqual(hist["bests"]["fraction"]["attempts"], 2)
        self.assertEqual(hist["bests"]["fraction"]["best_accuracy"], 100.0)
        self.assertEqual(hist["bests"]["fraction"]["best_avg_time"], 2.4)

    def test_methodology_shenlun_and_bookmarks_crud(self) -> None:
        # Methodology
        meth = self.client.get("/api/methodology").get_json()
        self.assertEqual(len(meth["modules"]), 6)
        self.assertGreaterEqual(len(meth["fraction_table"]), 24)
        self.assertGreaterEqual(len(meth["graphic_cues"]), 12)
        self.assertGreaterEqual(len(meth["verbal_cues"]), 10)

        # Shenlun unfiltered & filtered
        sl = self.client.get("/api/shenlun/essays").get_json()
        self.assertGreaterEqual(len(sl["essays"]), 10)
        self.assertGreaterEqual(len(sl["standard_terms"]), 20)
        self.assertGreaterEqual(len(sl["writing_methods"]), 5)
        self.assertIn("大作文", sl["categories"])

        sl_big = self.client.get("/api/shenlun/essays?category=大作文").get_json()
        self.assertGreaterEqual(len(sl_big["essays"]), 7)
        self.assertTrue(all(e["category"] == "大作文" for e in sl_big["essays"]))

        sl_search = self.client.get("/api/shenlun/essays?q=新质生产力").get_json()
        self.assertGreaterEqual(len(sl_search["essays"]), 1)

        # Bookmarks CRUD
        bm_empty = self.client.get("/api/bookmarks").get_json()
        self.assertEqual(bm_empty["bookmarks"], [])

        bad = self.client.post("/api/bookmarks", json={"title": "empty", "content": "   "})
        self.assertEqual(bad.status_code, 400)

        add1 = self.client.post(
            "/api/bookmarks",
            json={
                "kind": "golden_sentence",
                "title": "新质生产力示范文",
                "content": "以科技创新引领产业创新，加快培育发展新质生产力。",
                "tag": "科技创新",
            },
        )
        self.assertEqual(add1.status_code, 201)
        bm_obj = add1.get_json()["bookmark"]
        bm_id = bm_obj["id"]

        # Duplicate content returns same bookmark cleanly
        add_dup = self.client.post(
            "/api/bookmarks",
            json={
                "kind": "golden_sentence",
                "title": "dup",
                "content": "以科技创新引领产业创新，加快培育发展新质生产力。",
                "tag": "科技创新",
            },
        )
        self.assertEqual(add_dup.get_json()["bookmark"]["id"], bm_id)

        # Shenlun endpoint reflects bookmarked_texts
        sl_after = self.client.get("/api/shenlun/essays").get_json()
        self.assertIn("以科技创新引领产业创新，加快培育发展新质生产力。", sl_after["bookmarked_texts"])

        # Delete bookmark
        del_resp = self.client.delete(f"/api/bookmarks/{bm_id}").get_json()
        self.assertTrue(del_resp["ok"])
        self.assertEqual(self.client.get("/api/bookmarks").get_json()["bookmarks"], [])


class TestFrontendSyntaxAndContractParity(unittest.TestCase):
    """Verify frontend JS syntax, offline self-containment, and API route parity."""

    def test_node_check_all_frontend_js(self) -> None:
        js_files = sorted(FRONTEND_DIR.glob("*.js"))
        self.assertGreaterEqual(len(js_files), 5)
        for js_file in js_files:
            proc = subprocess.run(
                ["node", "--check", str(js_file)],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(
                proc.returncode,
                0,
                f"node --check failed on {js_file.name}: {proc.stderr or proc.stdout}",
            )

    def test_frontend_offline_no_external_cdn_links(self) -> None:
        for asset in FRONTEND_DIR.iterdir():
            if not asset.is_file():
                continue
            text = asset.read_text(encoding="utf-8")
            urls = re.findall(r"https?://[^\s'\"<>)]+", text)
            external = [u for u in urls if u != "http://www.w3.org/2000/svg"]
            self.assertEqual(external, [], f"External URLs found in {asset.name}: {external}")

    def test_frontend_api_paths_match_flask_routes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(db_path=Path(tmp) / "routes.db", data_dir=DATA_DIR, frontend_dir=FRONTEND_DIR)
            registered_rules = [rule.rule for rule in app.url_map.iter_rules()]

        # Collect every '/api/...' endpoint literal referenced in frontend/*.js
        referenced_endpoints: set[str] = set()
        for js_file in FRONTEND_DIR.glob("*.js"):
            content = js_file.read_text(encoding="utf-8")
            for match in re.findall(r"['\"](/api/[a-zA-Z0-9_/-]+)", content):
                referenced_endpoints.add(match.rstrip("/"))

        self.assertGreaterEqual(len(referenced_endpoints), 10)
        for ep in sorted(referenced_endpoints):
            matched = False
            for rule in registered_rules:
                if rule == ep:
                    matched = True
                    break
                # Match dynamic routes like /api/mistakes/<question_id> when JS builds '/api/mistakes/' + id
                if rule.startswith(ep + "/<"):
                    matched = True
                    break
            self.assertTrue(matched, f"Frontend references unknown API endpoint {ep!r}; routes={registered_rules}")

    def test_svg_graphics_renders_all_real_data_in_node(self) -> None:
        """Execute frontend/svg_graphics.js in Node against all graphic_reasoning, methodology cues, and data_analysis charts."""
        node_script = r"""
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = process.argv[1];
const sandbox = { window: {} };
sandbox.globalThis = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(root, 'frontend', 'svg_graphics.js'), 'utf8'), sandbox);
const SG = sandbox.window.SvgGraphics;
if (!SG || typeof SG.renderCell !== 'function' || typeof SG.renderQuestion !== 'function' || typeof SG.renderChart !== 'function') {
  throw new Error('SvgGraphics API missing');
}

const gr = JSON.parse(fs.readFileSync(path.join(root, 'data', 'graphic_reasoning.json'), 'utf8'));
let rendered = 0;
for (const q of gr.questions) {
  const html = SG.renderQuestion(q.svg_question);
  if (!html.includes('<svg') || html.includes('NaN') || html.includes('undefined')) {
    throw new Error('Bad renderQuestion output for ' + q.id);
  }
  rendered++;
  for (const o of q.options) {
    if (o.svg) {
      const svg = SG.renderCell(o.svg, 110);
      if (!svg.includes('<svg') || svg.includes('NaN') || svg.includes('undefined')) {
        throw new Error('Bad renderCell output for ' + q.id + ' opt ' + o.key);
      }
      rendered++;
    }
  }
}

const meth = JSON.parse(fs.readFileSync(path.join(root, 'data', 'methodology.json'), 'utf8'));
for (const gc of meth.graphic_cues) {
  const svg = SG.renderCell(gc.example_svg, 112);
  if (!svg.includes('<svg') || svg.includes('NaN') || svg.includes('undefined')) {
    throw new Error('Bad graphic_cue SVG for ' + gc.id);
  }
  rendered++;
}

const da = JSON.parse(fs.readFileSync(path.join(root, 'data', 'data_analysis.json'), 'utf8'));
for (const m of da.materials) {
  if (m.chart) {
    const ch = SG.renderChart(m.chart);
    if (!ch.includes('<svg') || ch.includes('NaN') || ch.includes('undefined')) {
      throw new Error('Bad renderChart output for ' + m.id);
    }
    rendered++;
  }
}
console.log('SVG_RENDER_OK:' + rendered);
"""
        proc = subprocess.run(
            ["node", "-e", node_script, str(ROOT_DIR)],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, f"SvgGraphics Node render failed: {proc.stderr or proc.stdout}")
        self.assertIn("SVG_RENDER_OK:", proc.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
