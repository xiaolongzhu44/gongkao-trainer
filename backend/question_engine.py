"""Question bank loader, quiz generator, diagnostic grader, and basic-skills drill engine."""

from __future__ import annotations

import json
import math
import random
import uuid
from pathlib import Path
from typing import Any

from . import get_data_dir

MODULE_ORDER: list[tuple[str, str]] = [
    ("data_analysis", "资料分析"),
    ("graphic_reasoning", "图形推理"),
    ("logic_judgment", "逻辑与判断"),
    ("verbal", "言语理解与表达"),
    ("quant", "数量关系"),
    ("common_sense", "政治理论与常识"),
]

MODULE_NAMES: dict[str, str] = dict(MODULE_ORDER)

QUESTION_FILES = (
    "data_analysis.json",
    "graphic_reasoning.json",
    "core_xingce.json",
)

DRILL_TITLES: dict[str, str] = {
    "fraction": "百化分条件反射",
    "truncation": "截位直除速算",
    "growth": "增长量与基期速算",
    "graphic_cue": "图推特征图3秒速判",
    "verbal_cue": "言语关联词与行文速判",
}

DEFAULT_FRACTION_TABLE: list[dict[str, Any]] = [
    {"pct": "50%", "frac": "1/2", "n": 2, "val": 0.5, "tip": "一半即 50%，最基础锚点"},
    {"pct": "33.3%", "frac": "1/3", "n": 3, "val": 1 / 3, "tip": "三分之一约 33.3%，2/3 约 66.7%"},
    {"pct": "25%", "frac": "1/4", "n": 4, "val": 0.25, "tip": "四分之一即 25%"},
    {"pct": "20%", "frac": "1/5", "n": 5, "val": 0.2, "tip": "五分之一即 20%"},
    {"pct": "16.7%", "frac": "1/6", "n": 6, "val": 1 / 6, "tip": "1/6 ≈ 16.7%，是一半的 1/3"},
    {"pct": "14.3%", "frac": "1/7", "n": 7, "val": 1 / 7, "tip": "七上八下：1/7 ≈ 14.3%，1/8 = 12.5%"},
    {"pct": "12.5%", "frac": "1/8", "n": 8, "val": 0.125, "tip": "八分之一 12.5%，牢记 3/8=37.5%、5/8=62.5%、7/8=87.5%"},
    {"pct": "11.1%", "frac": "1/9", "n": 9, "val": 1 / 9, "tip": "9 和 11 互换记忆：1/9 ≈ 11.1%，1/11 ≈ 9.1%"},
    {"pct": "10%", "frac": "1/10", "n": 10, "val": 0.1, "tip": "十分之一 10%"},
    {"pct": "9.1%", "frac": "1/11", "n": 11, "val": 1 / 11, "tip": "9 和 11 互换记忆：1/11 ≈ 9.1%，1/9 ≈ 11.1%"},
    {"pct": "8.3%", "frac": "1/12", "n": 12, "val": 1 / 12, "tip": "1/12 是 1/6(16.7%) 的一半 ≈ 8.3%"},
    {"pct": "7.7%", "frac": "1/13", "n": 13, "val": 1 / 13, "tip": "13 与 7.7 互换：1/13 ≈ 7.7%，13×7.7≈100"},
    {"pct": "7.1%", "frac": "1/14", "n": 14, "val": 1 / 14, "tip": "1/14 是 1/7(14.3%) 的一半 ≈ 7.1%"},
    {"pct": "6.7%", "frac": "1/15", "n": 15, "val": 1 / 15, "tip": "1/15 是 1/3(33.3%) 的 1/5 ≈ 6.7%"},
    {"pct": "6.25%", "frac": "1/16", "n": 16, "val": 0.0625, "tip": "1/16 是 1/8(12.5%) 的一半 = 6.25%"},
    {"pct": "5.9%", "frac": "1/17", "n": 17, "val": 1 / 17, "tip": "17、18、19 连续递减 0.3%：5.9%、5.6%、5.3%"},
    {"pct": "5.6%", "frac": "1/18", "n": 18, "val": 1 / 18, "tip": "1/18 是 1/9(11.1%) 的一半 ≈ 5.6%"},
    {"pct": "5.3%", "frac": "1/19", "n": 19, "val": 1 / 19, "tip": "17/18/19 口诀：5.9 / 5.6 / 5.3"},
    {"pct": "5%", "frac": "1/20", "n": 20, "val": 0.05, "tip": "二十分之一 = 5%"},
    {"pct": "66.7%", "frac": "2/3", "n": 1.5, "val": 2 / 3, "tip": "三分之二 ≈ 66.7%，增长率约 66.7% 时增长量 ≈ A×2/5"},
    {"pct": "37.5%", "frac": "3/8", "n": 8 / 3, "val": 0.375, "tip": "3/8 = 3×12.5% = 37.5%"},
    {"pct": "62.5%", "frac": "5/8", "n": 1.6, "val": 0.625, "tip": "5/8 = 5×12.5% = 62.5%"},
    {"pct": "87.5%", "frac": "7/8", "n": 8 / 7, "val": 0.875, "tip": "7/8 = 1 - 12.5% = 87.5%"},
    {"pct": "42.9%", "frac": "3/7", "n": 7 / 3, "val": 3 / 7, "tip": "3/7 = 3×14.3% ≈ 42.9%"},
]

SUBTOPIC_ADVICE: dict[str, str] = {
    "基期量": "先判时间防现期/基期陷阱，再看选项差距决定截两位还是截三位；|r|≤5%优先化除为乘。",
    "现期量": "注意同比与环比基数区别，关注增长率正负号，估算后对照选项首位秒选。",
    "增长量": "优先百化分：正增长 A/(n+1)，负增长 A/(n-1)；若百分数介于两分数之间可取中值 n。",
    "增长率": "区分增长率与增长量、百分点与百分数；间隔增长率熟记 r = r1 + r2 + r1·r2。",
    "间隔增长率": "识别“比前两年/隔一年”时间跨度，直接套用 R = r1 + r2 + r1×r2，注意正负号。",
    "比重": "先判断现期比重、基期比重还是两期比重差；两期比重差先比 a 与 b 大小定升降，且差值通常小于 |a-b|。",
    "平均数": "牢记“后除前”（每/均/单位后面的量作分母），平均数增长率公式 (a-b)/(1+b) 切勿与两期比重差混淆。",
    "综合分析": "坚持“先易后难、从D/C看起、避开复杂计算项”，优先核查直接读数与简单比较选项。",
    "位置规律": "元素组成完全相同时优先看平移、旋转、翻转；黑块数相同走内外圈或行列平移，注意步数递增与折返。",
    "样式规律": "元素组成相似（部分相同）优先看遍历、加减同异、黑白运算；黑白运算切记先验证角落/高频格反推。",
    "属性规律": "图形规整优先画对称轴，记录对称轴数量、方向旋转角度，以及对称轴与原图线/点/面的关系。",
    "数量规律": "凌乱图形按“面→线（含一笔画）→点→素”顺序排查；看到日/田/多圆相切/出头端点立刻验奇点数！",
    "翻译推理": "熟记“如果就（前推后）、只有才（后推前）、除非否则不（后推前）”，逆否等价与德摩根定律一步写全。",
    "加强削弱": "先找论点与论据！论点论据话题不一致优先搭桥/拆桥；仅有论点时优先否定论点或举反例。",
    "类比推理": "先造句看语义与逻辑关系（并列、包容、对应），一级排不掉立刻做二级辨析（感情色彩、词性、必然/或然）。",
    "定义判断": "勾画核心要件：主体、客体、方式手段、目的结果，严格忠于题干字面，切忌凭生活常识脑补。",
    "中心理解": "抓行文脉络与关联词：转折之后、因果结论、对策句是重点；警惕以偏概全、无中生有和绝对化表述。",
    "逻辑填空": "先析语境（解释说明、相反相对、并举递进），再辨词语（搭配对象、轻重程度、感情色彩、侧重点）。",
    "语句排序": "先看选项首句排除指代/反面/结论句，再用“指代词+关联词+话题一致+时间逻辑”两两捆绑秒杀。",
    "数量关系": "行测数量重取舍：优先做工程赋值、经济利润特值、容斥公式、和差倍比与整除特性题，果断跳过难题。",
    "政治理论与常识": "紧抓题干关键词与绝对化表述（如“全部”“唯一”），善用排除法与生活/法理逻辑推导。",
}


def _safe_load_json(path: Path) -> Any:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _build_options_from_choices(correct_text: str, distractor_texts: list[str], rng: random.Random) -> tuple[list[dict[str, str]], str]:
    """Create 4 shuffled A-D options and return (options_list, answer_key)."""
    unique_distractors: list[str] = []
    seen = {correct_text}
    for d in distractor_texts:
        if d not in seen:
            seen.add(d)
            unique_distractors.append(d)
        if len(unique_distractors) == 3:
            break
    choices = [correct_text] + unique_distractors
    rng.shuffle(choices)
    keys = ["A", "B", "C", "D"]
    options = [{"key": keys[i], "text": choices[i]} for i in range(len(choices))]
    answer_key = next(o["key"] for o in options if o["text"] == correct_text)
    return options, answer_key


class QuestionEngine:
    """Loads question banks & methodology data with automatic reload on file changes."""

    def __init__(self, data_dir: str | Path | None = None) -> None:
        self.data_dir = Path(data_dir) if data_dir else get_data_dir()
        self._mtimes: dict[str, float] = {}
        self.questions: list[dict[str, Any]] = []
        self.questions_by_id: dict[str, dict[str, Any]] = {}
        self.materials_by_id: dict[str, dict[str, Any]] = {}
        self.methodology: dict[str, Any] = {}
        self.shenlun: dict[str, Any] = {}
        self.reload(force=True)

    def _tracked_files(self) -> list[str]:
        return list(QUESTION_FILES) + ["methodology.json", "shenlun_essays.json"]

    def _needs_reload(self) -> bool:
        for fname in self._tracked_files():
            p = self.data_dir / fname
            mtime = p.stat().st_mtime if p.exists() else -1.0
            if self._mtimes.get(fname) != mtime:
                return True
        return False

    def reload(self, force: bool = False) -> None:
        if not force and not self._needs_reload():
            return

        new_mtimes: dict[str, float] = {}
        for fname in self._tracked_files():
            p = self.data_dir / fname
            new_mtimes[fname] = p.stat().st_mtime if p.exists() else -1.0

        questions: list[dict[str, Any]] = []
        questions_by_id: dict[str, dict[str, Any]] = {}
        materials_by_id: dict[str, dict[str, Any]] = {}

        for fname in QUESTION_FILES:
            raw = _safe_load_json(self.data_dir / fname)
            if not isinstance(raw, dict):
                continue
            for mat in raw.get("materials") or []:
                if isinstance(mat, dict) and mat.get("id"):
                    materials_by_id[str(mat["id"])] = mat
            for q in raw.get("questions") or []:
                if not isinstance(q, dict) or not q.get("id"):
                    continue
                q_copy = dict(q)
                mod = str(q_copy.get("module") or "")
                q_copy["module_name"] = q_copy.get("module_name") or MODULE_NAMES.get(mod, mod)
                q_copy.setdefault("sub_topic", "综合")
                q_copy.setdefault("difficulty", "基础")
                q_copy.setdefault("target_seconds", 60)
                q_copy.setdefault("material_id", None)
                q_copy.setdefault("svg_question", None)
                q_copy.setdefault("options", [])
                q_copy.setdefault("key_cue", "")
                q_copy.setdefault("methodology_steps", [])
                q_copy.setdefault("shortcut_tip", "")
                q_copy.setdefault("pitfall_warning", "")
                q_copy.setdefault("mistake_tags", [])
                questions.append(q_copy)
                questions_by_id[str(q_copy["id"])] = q_copy

        meth = _safe_load_json(self.data_dir / "methodology.json")
        if not isinstance(meth, dict):
            meth = {
                "modules": [],
                "fraction_table": DEFAULT_FRACTION_TABLE,
                "graphic_cues": [],
                "verbal_cues": [],
            }

        shenlun = _safe_load_json(self.data_dir / "shenlun_essays.json")
        if not isinstance(shenlun, dict):
            shenlun = {"essays": [], "standard_terms": [], "writing_methods": []}

        self._mtimes = new_mtimes
        self.questions = questions
        self.questions_by_id = questions_by_id
        self.materials_by_id = materials_by_id
        self.methodology = meth
        self.shenlun = shenlun

    def ensure_fresh(self) -> None:
        if self._needs_reload():
            self.reload(force=True)

    # ------------------------------------------------------------------
    # Module metadata
    # ------------------------------------------------------------------
    def get_modules(self) -> list[dict[str, Any]]:
        self.ensure_fresh()
        result: list[dict[str, Any]] = []
        diff_rank = {"基础": 0, "进阶": 1, "高频易错": 2}
        for mod_id, mod_name in MODULE_ORDER:
            mod_qs = [q for q in self.questions if q.get("module") == mod_id]
            sub_topics: list[str] = []
            seen_sub: set[str] = set()
            difficulties_set: set[str] = set()
            for q in mod_qs:
                st = str(q.get("sub_topic") or "").strip()
                if st and st not in seen_sub:
                    seen_sub.add(st)
                    sub_topics.append(st)
                df = str(q.get("difficulty") or "").strip()
                if df:
                    difficulties_set.add(df)
            difficulties = sorted(difficulties_set, key=lambda d: (diff_rank.get(d, 99), d))
            result.append(
                {
                    "id": mod_id,
                    "name": mod_name,
                    "total_questions": len(mod_qs),
                    "sub_topics": sub_topics,
                    "difficulties": difficulties,
                }
            )
        return result

    # ------------------------------------------------------------------
    # Quiz generation
    # ------------------------------------------------------------------
    def _public_question(self, q: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": q["id"],
            "module": q["module"],
            "module_name": q.get("module_name", MODULE_NAMES.get(q["module"], q["module"])),
            "sub_topic": q.get("sub_topic", ""),
            "difficulty": q.get("difficulty", "基础"),
            "target_seconds": q.get("target_seconds", 60),
            "material_id": q.get("material_id"),
            "stem": q.get("stem", ""),
            "svg_question": q.get("svg_question"),
            "options": q.get("options", []),
            "key_cue": q.get("key_cue", ""),
        }

    def generate_quiz(
        self,
        module: str | None = None,
        sub_topic: str | None = None,
        difficulty: str | None = None,
        count: int = 5,
        mode: str = "practice",
        mistake_ids: list[str] | None = None,
        explicit_question_ids: list[str] | None = None,
    ) -> dict[str, Any]:
        self.ensure_fresh()
        mod_clean = (module or "all").strip()
        mode_clean = mode if mode in ("practice", "timed", "mistakes_only") else "practice"

        if explicit_question_ids:
            pool = [
                self.questions_by_id[qid]
                for qid in explicit_question_ids
                if qid in self.questions_by_id
            ]
        elif mode_clean == "mistakes_only":
            ids = mistake_ids or []
            pool = [
                self.questions_by_id[qid]
                for qid in ids
                if qid in self.questions_by_id
            ]
            if mod_clean and mod_clean != "all":
                pool = [q for q in pool if q.get("module") == mod_clean]
        else:
            pool = list(self.questions)
            if mod_clean and mod_clean != "all":
                pool = [q for q in pool if q.get("module") == mod_clean]

        if sub_topic and sub_topic != "all":
            pool = [q for q in pool if q.get("sub_topic") == sub_topic]
        if difficulty and difficulty != "all":
            pool = [q for q in pool if q.get("difficulty") == difficulty]

        if count is None or int(count) <= 0:
            target_count = len(pool)
        else:
            target_count = min(int(count), len(pool))

        selected: list[dict[str, Any]] = []
        if target_count > 0:
            if mod_clean == "data_analysis" or any(q.get("material_id") for q in pool):
                # Keep questions from the same material grouped together
                groups: dict[str, list[dict[str, Any]]] = {}
                ungrouped: list[dict[str, Any]] = []
                for q in pool:
                    mid = q.get("material_id")
                    if mid:
                        groups.setdefault(str(mid), []).append(q)
                    else:
                        ungrouped.append(q)
                group_keys = list(groups.keys())
                random.shuffle(group_keys)
                for gk in group_keys:
                    if len(selected) >= target_count:
                        break
                    grp = list(groups[gk])
                    need = target_count - len(selected)
                    selected.extend(grp[:need])
                if len(selected) < target_count and ungrouped:
                    random.shuffle(ungrouped)
                    selected.extend(ungrouped[: target_count - len(selected)])
            else:
                selected = random.sample(pool, target_count)

        materials: dict[str, Any] = {}
        for q in selected:
            mid = q.get("material_id")
            if mid and mid in self.materials_by_id:
                materials[mid] = self.materials_by_id[mid]

        return {
            "session_id": f"quiz_{uuid.uuid4().hex[:10]}",
            "module": mod_clean,
            "module_name": "综合练习" if mod_clean == "all" else MODULE_NAMES.get(mod_clean, mod_clean),
            "mode": mode_clean,
            "questions": [self._public_question(q) for q in selected],
            "materials": materials,
        }

    # ------------------------------------------------------------------
    # Quiz grading & post-practice diagnostic analysis
    # ------------------------------------------------------------------
    def _advice_for_subtopic(self, sub_topic: str, module: str) -> str:
        if sub_topic in SUBTOPIC_ADVICE:
            return SUBTOPIC_ADVICE[sub_topic]
        for key, advice in SUBTOPIC_ADVICE.items():
            if key in sub_topic or sub_topic in key:
                return advice
        mod_name = MODULE_NAMES.get(module, "")
        if mod_name in SUBTOPIC_ADVICE:
            return SUBTOPIC_ADVICE[mod_name]
        return "建议对照方法论宝典复盘审题破题点，将该考点错题归因后集中重刷巩固。"

    def evaluate_submission(
        self,
        module: str,
        mode: str,
        answers: list[dict[str, Any]],
    ) -> dict[str, Any]:
        self.ensure_fresh()
        details: list[dict[str, Any]] = []
        attempt_rows: list[dict[str, Any]] = []
        materials: dict[str, Any] = {}

        subtopic_stats: dict[str, dict[str, Any]] = {}
        overtime_ids: list[str] = []
        fast_wrong_ids: list[str] = []

        total_time = 0.0
        target_total_time = 0.0
        correct_count = 0

        for item in answers:
            qid = str(item.get("question_id") or "")
            q = self.questions_by_id.get(qid)
            if not q:
                continue

            selected = str(item.get("selected") or "").strip().upper()
            correct_ans = str(q.get("answer") or "").strip().upper()
            is_correct = bool(selected and selected == correct_ans)
            time_spent = max(0.0, float(item.get("time_spent_sec") or 0.0))
            target_sec = max(10.0, float(q.get("target_seconds") or 60.0))
            mistake_reason = str(item.get("mistake_reason") or "").strip()

            total_time += time_spent
            target_total_time += target_sec
            if is_correct:
                correct_count += 1

            if time_spent > target_sec * 1.3:
                overtime_ids.append(qid)
            if not is_correct and time_spent < max(10.0, target_sec * 0.45):
                fast_wrong_ids.append(qid)

            st = str(q.get("sub_topic") or "综合")
            entry = subtopic_stats.setdefault(st, {"sub_topic": st, "module": q["module"], "wrong": 0, "total": 0})
            entry["total"] += 1
            if not is_correct:
                entry["wrong"] += 1

            mid = q.get("material_id")
            if mid and mid in self.materials_by_id:
                materials[mid] = self.materials_by_id[mid]

            detail = {
                "question_id": qid,
                "stem": q.get("stem", ""),
                "module": q["module"],
                "module_name": q.get("module_name", MODULE_NAMES.get(q["module"], q["module"])),
                "sub_topic": st,
                "material_id": mid,
                "svg_question": q.get("svg_question"),
                "options": q.get("options", []),
                "selected": selected,
                "answer": correct_ans,
                "is_correct": is_correct,
                "time_spent_sec": round(time_spent, 1),
                "target_seconds": round(target_sec, 1),
                "key_cue": q.get("key_cue", ""),
                "methodology_steps": q.get("methodology_steps", []),
                "shortcut_tip": q.get("shortcut_tip", ""),
                "pitfall_warning": q.get("pitfall_warning", ""),
                "mistake_tags": q.get("mistake_tags", []),
                "mistake_reason": mistake_reason,
                "user_note": "",
            }
            details.append(detail)
            attempt_rows.append(
                {
                    "question_id": qid,
                    "module": q["module"],
                    "sub_topic": st,
                    "selected": selected,
                    "answer": correct_ans,
                    "is_correct": is_correct,
                    "time_spent_sec": time_spent,
                    "target_seconds": target_sec,
                    "mistake_reason": mistake_reason,
                }
            )

        total = len(details)
        accuracy = round((correct_count / total) * 100, 1) if total > 0 else 0.0
        avg_time = round(total_time / total, 1) if total > 0 else 0.0

        weak_subtopics = [
            {
                "sub_topic": st_info["sub_topic"],
                "wrong": st_info["wrong"],
                "total": st_info["total"],
                "advice": self._advice_for_subtopic(st_info["sub_topic"], st_info["module"]),
            }
            for st_info in subtopic_stats.values()
            if st_info["wrong"] > 0
        ]
        weak_subtopics.sort(key=lambda x: (-x["wrong"], -x["wrong"] / max(1, x["total"])))

        # Build time diagnosis summary
        diag_parts: list[str] = []
        if total == 0:
            diag_parts.append("本次未提交有效题目。")
        else:
            if total_time <= target_total_time:
                diag_parts.append(f"整体节奏达标（实际用时 {round(total_time)}秒 ≤ 目标 {round(target_total_time)}秒）。")
            else:
                over_sec = round(total_time - target_total_time)
                diag_parts.append(f"整体偏慢，超出目标用时 {over_sec} 秒，建议强化基本功速算与特征图直觉。")
            if overtime_ids:
                diag_parts.append(f"有 {len(overtime_ids)} 道超时题，需重点复习对应速解技巧并学会果断取舍。")
            if fast_wrong_ids:
                diag_parts.append(f"有 {len(fast_wrong_ids)} 道“秒错题”（用时极短却答错），警惕审题陷阱或惯性思维！")
            if not overtime_ids and not fast_wrong_ids and accuracy >= 80:
                diag_parts.append("速度与正确率兼顾出色，可适当挑战“高频易错”难度巩固上限。")

        mod_clean = module or (details[0]["module"] if details else "all")
        return {
            "module": mod_clean,
            "module_name": "综合练习" if mod_clean == "all" else MODULE_NAMES.get(mod_clean, mod_clean),
            "mode": mode or "practice",
            "total": total,
            "correct": correct_count,
            "accuracy": accuracy,
            "total_time": round(total_time, 1),
            "target_total_time": round(target_total_time, 1),
            "avg_time": avg_time,
            "weak_subtopics": weak_subtopics,
            "time_diagnosis": {
                "overtime_ids": overtime_ids,
                "fast_wrong_ids": fast_wrong_ids,
                "summary": " ".join(diag_parts),
            },
            "details": details,
            "materials": materials,
            "_attempt_rows": attempt_rows,
        }

    # ------------------------------------------------------------------
    # Dynamic Basic-Skills Drills
    # ------------------------------------------------------------------
    def _get_fraction_table(self) -> list[dict[str, Any]]:
        self.ensure_fresh()
        table = self.methodology.get("fraction_table")
        if isinstance(table, list) and len(table) >= 10:
            return table
        return DEFAULT_FRACTION_TABLE

    def _drill_fraction(self, count: int, rng: random.Random) -> list[dict[str, Any]]:
        table = self._get_fraction_table()
        # Sort by numerical val to pick plausible nearby distractors
        sorted_table = sorted(table, key=lambda x: float(x.get("val", 0)))
        items: list[dict[str, Any]] = []
        pool_indices = list(range(len(sorted_table)))
        rng.shuffle(pool_indices)

        for i in range(count):
            idx = pool_indices[i % len(pool_indices)]
            entry = sorted_table[idx]
            pct = str(entry["pct"])
            frac = str(entry["frac"])
            tip = str(entry.get("tip") or f"熟记 {frac} ≈ {pct}")

            # Gather nearby entries as realistic distractors
            neighbor_indices = [
                j for j in range(max(0, idx - 4), min(len(sorted_table), idx + 5)) if j != idx
            ]
            rng.shuffle(neighbor_indices)
            picked = neighbor_indices[:3]
            if len(picked) < 3:
                others = [j for j in range(len(sorted_table)) if j != idx and j not in picked]
                rng.shuffle(others)
                picked.extend(others[: 3 - len(picked)])

            pct_to_frac = (i % 2 == 0)
            if pct_to_frac:
                correct_text = frac
                distractors = [str(sorted_table[j]["frac"]) for j in picked]
                prompt = f"百分数 {pct} 最接近以下哪个分数？"
                sub_prompt = "百化分互测 · 百分数 → 分数"
            else:
                correct_text = pct
                distractors = [str(sorted_table[j]["pct"]) for j in picked]
                prompt = f"分数 {frac} 对应的百分数最接近？"
                sub_prompt = "百化分互测 · 分数 → 百分数"

            options, answer_key = _build_options_from_choices(correct_text, distractors, rng)
            val_pct = round(float(entry.get("val", 0)) * 100, 2)
            items.append(
                {
                    "id": f"frac_{i + 1}_{uuid.uuid4().hex[:6]}",
                    "type": "fraction",
                    "prompt": prompt,
                    "sub_prompt": sub_prompt,
                    "svg": None,
                    "options": options,
                    "answer": answer_key,
                    "answer_text": correct_text,
                    "explanation": f"{frac} = {val_pct}% ≈ {pct}。",
                    "tip": tip,
                }
            )
        return items

    def _drill_truncation(self, count: int, rng: random.Random) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for i in range(count):
            two_digit_mode = (i % 2 == 0)
            if two_digit_mode:
                # 首位不同，截两位直除
                # Pick quotient leading digit in 2..8 and exact result in 20..88
                lead = rng.randint(2, 7)
                b_val = rng.randint(1350, 6850)
                target_q = lead * 10 + rng.uniform(1.5, 8.4)
                a_val = int(round(b_val * target_q))
                exact = a_val / b_val
                exact_str = f"{exact:.1f}"

                # Generate 3 distractors with strictly different leading digits
                cand_leads = [d for d in range(1, 10) if d != int(exact // 10)]
                rng.shuffle(cand_leads)
                distractors = []
                for dl in cand_leads[:3]:
                    val = dl * 10 + rng.uniform(1.1, 8.9)
                    distractors.append(f"{val:.1f}")

                b_trunc = int(round(b_val / 100.0))  # 2-digit rounding of 4-digit B
                a_head = int(round(a_val / 100.0))
                prompt = f"快速估算：{a_val:,} ÷ {b_val:,} ≈ ?"
                sub_prompt = "截位直除 · 选项首位不同（截两位）"
                explanation = (
                    f"观察四个选项首位各不相同，分母四舍五入截两位：{b_val} → {b_trunc}（百位），"
                    f"化简为 {a_head} ÷ {b_trunc} ≈ {a_head / b_trunc:.1f}，精确值 {exact:.2f}，首位立刻锁定 {exact_str}。"
                )
                tip = "口诀：选项首位不同截两位，只截分母不动分子，算出首位直接秒选！"
            else:
                # 首位相同、次位不同，截三位直除（基期量经典式 A / (1 + r)）
                r_pct = rng.choice([8.4, 11.6, 13.7, 16.4, 18.8, 21.3, 24.6, 27.2, 31.5, 34.8])
                denom = 1.0 + r_pct / 100.0
                # Pick exact result whose leading digit is L (e.g., 3..7) and second digit varies cleanly
                lead = rng.randint(3, 7)
                second = rng.randint(2, 7)
                base_val = lead * 10000 + second * 1000 + rng.randint(120, 880)
                a_val = int(round(base_val * denom))
                exact = a_val / denom
                exact_int = int(round(exact))
                exact_str = f"{exact_int:,}"

                # Build 3 distractors with the SAME leading digit, differing in 2nd digit by >= 1 (spaced cleanly)
                exact_second = (exact_int // 1000) % 10
                cand_seconds = [s for s in range(0, 10) if abs(s - exact_second) >= 1]
                rng.shuffle(cand_seconds)
                # Prefer close but distinct second digits (diff 1..3) so 截三位 is truly needed
                cand_seconds.sort(key=lambda s: abs(s - exact_second))
                chosen_seconds = cand_seconds[:3]
                distractors = []
                lead_actual = exact_int // 10000
                for cs in chosen_seconds:
                    d_val = lead_actual * 10000 + cs * 1000 + rng.randint(110, 890)
                    distractors.append(f"{d_val:,}")

                denom_3 = round(denom, 2)  # 3 significant digits e.g. 1.14
                approx_3 = int(round(a_val / denom_3))
                prompt = f"基期直除速算：{a_val:,} ÷ (1 + {r_pct}%) ≈ ?"
                sub_prompt = "截位直除 · 选项首位相同（截三位）"
                explanation = (
                    f"选项首位均为 {lead_actual}、次位不同，分母 1+{r_pct}%={denom:.3f} 四舍五入截三位为 {denom_3:.2f}；"
                    f"估算 {a_val:,} ÷ {denom_3:.2f} ≈ {approx_3:,}（精确值 {exact_int:,}），轻松锁定 {exact_str}。"
                )
                tip = "口诀：选项首位相同截三位，看清前两位有效数字即可停止计算！"

            options, answer_key = _build_options_from_choices(exact_str, distractors, rng)
            items.append(
                {
                    "id": f"trunc_{i + 1}_{uuid.uuid4().hex[:6]}",
                    "type": "truncation",
                    "prompt": prompt,
                    "sub_prompt": sub_prompt,
                    "svg": None,
                    "options": options,
                    "answer": answer_key,
                    "answer_text": exact_str,
                    "explanation": explanation,
                    "tip": tip,
                }
            )
        return items

    def _drill_growth(self, count: int, rng: random.Random) -> list[dict[str, Any]]:
        # Clean fractions for 百化分增长量/基期速算
        frac_choices = [
            (4, 25.0, "1/4"),
            (5, 20.0, "1/5"),
            (6, 16.7, "1/6"),
            (7, 14.3, "1/7"),
            (8, 12.5, "1/8"),
            (9, 11.1, "1/9"),
            (10, 10.0, "1/10"),
            (11, 9.1, "1/11"),
            (12, 8.3, "1/12"),
            (13, 7.7, "1/13"),
            (14, 7.1, "1/14"),
            (15, 6.7, "1/15"),
            (16, 6.25, "1/16"),
        ]
        items: list[dict[str, Any]] = []
        for i in range(count):
            kind = i % 3
            if kind == 0:
                # 正增长量 A / (n + 1)
                n, r_pct, frac_str = rng.choice(frac_choices)
                unit = rng.randint(18, 95) * 10
                a_val = unit * (n + 1) + rng.randint(-15, 15)
                r_val = r_pct / 100.0
                exact = a_val * r_val / (1.0 + r_val)
                approx = a_val / (n + 1)
                ans_num = int(round(exact))
                ans_str = f"{ans_num:,}"

                # Plausible distractors including trap A/n and A/(n-1) when separated by >=7%
                cand_nums = [
                    int(round(a_val / n)),
                    int(round(a_val / max(2, n - 1))),
                    int(round(ans_num * 0.84)),
                    int(round(ans_num * 1.18)),
                    int(round(ans_num * 0.72)),
                ]
                distractors: list[str] = []
                used_vals = [ans_num]
                for cn in cand_nums:
                    if cn > 0 and all(abs(cn - uv) / max(1, uv) >= 0.07 for uv in used_vals):
                        used_vals.append(cn)
                        distractors.append(f"{cn:,}")
                    if len(distractors) == 3:
                        break

                prompt = f"现期量为 {a_val:,}，同比增长 {r_pct}%，求同比增长量约为？"
                sub_prompt = "百化分速算 · 同比增长量 A/(n+1)"
                explanation = (
                    f"识别 {r_pct}% ≈ {frac_str}（n={n}）。正增长量公式 ≈ 现期量 ÷ (n+1) = "
                    f"{a_val:,} ÷ {n + 1} ≈ {approx:.0f}（精确值 {exact:.1f}），选 {ans_str}。"
                )
                tip = f"增长率 +{r_pct}% ≈ +{frac_str} → 增长量直接用 A/(n+1) = A/{n + 1}，切忌错除 n！"
            elif kind == 1:
                # 同比减少量 A / (n - 1)
                n, r_pct, frac_str = rng.choice([c for c in frac_choices if c[0] >= 5])
                unit = rng.randint(18, 90) * 10
                a_val = unit * (n - 1) + rng.randint(-15, 15)
                r_val = r_pct / 100.0
                exact = a_val * r_val / (1.0 - r_val)
                approx = a_val / (n - 1)
                ans_num = int(round(exact))
                ans_str = f"{ans_num:,}"

                cand_nums = [
                    int(round(a_val / (n + 1))),
                    int(round(a_val / n)),
                    int(round(ans_num * 1.22)),
                    int(round(ans_num * 0.78)),
                    int(round(ans_num * 1.35)),
                ]
                distractors = []
                used_vals = [ans_num]
                for cn in cand_nums:
                    if cn > 0 and all(abs(cn - uv) / max(1, uv) >= 0.07 for uv in used_vals):
                        used_vals.append(cn)
                        distractors.append(f"{cn:,}")
                    if len(distractors) == 3:
                        break

                prompt = f"现期量为 {a_val:,}，同比下降 {r_pct}%，求同比减少量约为？"
                sub_prompt = "百化分速算 · 同比减少量 A/(n-1)"
                explanation = (
                    f"识别 -{r_pct}% ≈ -{frac_str}（n={n}）。减少量公式 ≈ 现期量 ÷ (n-1) = "
                    f"{a_val:,} ÷ {n - 1} ≈ {approx:.0f}（精确值 {exact:.1f}），选 {ans_str}。"
                )
                tip = f"下降 {r_pct}% ≈ -{frac_str} → 减少量用 A/(n-1) = A/{n - 1}，牢记“加号配加1，减号配减1”！"
            else:
                # 化除为乘求基期量（|r| <= 5%）
                r_pct = rng.choice([1.8, 2.2, 2.5, 3.0, 3.4, 4.0, 4.5])
                is_neg = rng.choice([True, False])
                a_val = rng.randint(240, 880) * 100
                r_val = r_pct / 100.0
                if not is_neg:
                    exact = a_val / (1.0 + r_val)
                    approx = a_val * (1.0 - r_val)
                    sign_word = f"增长 {r_pct}%"
                    formula_str = f"{a_val:,} × (1 - {r_pct}%) = {a_val:,} - {int(round(a_val * r_val)):,} = {int(round(approx)):,}"
                else:
                    exact = a_val / (1.0 - r_val)
                    approx = a_val * (1.0 + r_val)
                    sign_word = f"下降 {r_pct}%"
                    formula_str = f"{a_val:,} × (1 + {r_pct}%) = {a_val:,} + {int(round(a_val * r_val)):,} = {int(round(approx)):,}"

                ans_num = int(round(exact))
                ans_str = f"{ans_num:,}"
                # Opposite-direction trap + shifted distractors
                opposite = int(round(a_val * (1.0 + r_val) if not is_neg else a_val * (1.0 - r_val)))
                cand_nums = [
                    opposite,
                    int(round(ans_num * 0.94)),
                    int(round(ans_num * 1.06)),
                    int(round(ans_num * 0.90)),
                    int(round(ans_num * 1.10)),
                ]
                distractors = []
                used_vals = [ans_num]
                for cn in cand_nums:
                    if cn > 0 and all(abs(cn - uv) / max(1, uv) >= 0.035 for uv in used_vals):
                        used_vals.append(cn)
                        distractors.append(f"{cn:,}")
                    if len(distractors) == 3:
                        break

                prompt = f"现期量为 {a_val:,}，同比{sign_word}，用化除为乘估算基期量约为？"
                sub_prompt = "基期速算 · 化除为乘（|r|≤5%）"
                explanation = (
                    f"因 |r|={r_pct}% ≤ 5%，直接化除为乘：{formula_str}（精确值 {exact:.0f}），迅速锁定 {ans_str}。"
                )
                tip = "口诀：|r|≤5% 求基期，A/(1±r) ≈ A×(1∓r)，变号后口算 A×r 减/加即可！"

            options, answer_key = _build_options_from_choices(ans_str, distractors, rng)
            items.append(
                {
                    "id": f"growth_{i + 1}_{uuid.uuid4().hex[:6]}",
                    "type": "growth",
                    "prompt": prompt,
                    "sub_prompt": sub_prompt,
                    "svg": None,
                    "options": options,
                    "answer": answer_key,
                    "answer_text": ans_str,
                    "explanation": explanation,
                    "tip": tip,
                }
            )
        return items

    def _drill_graphic_cue(self, count: int, rng: random.Random) -> list[dict[str, Any]]:
        self.ensure_fresh()
        cues = self.methodology.get("graphic_cues")
        if not isinstance(cues, list) or not cues:
            cues = [
                {
                    "id": "gc_fallback_1",
                    "feature": "“日”字/“田”字变形与多圆相切",
                    "thinking_path": "出现日/田字变形、五角星、多端点出头图形时，第一时间数奇点数判断是否一笔画（0或2个奇点为一笔画）。",
                    "example_svg": {
                        "shapes": [
                            {"type": "rect", "x": 30, "y": 20, "w": 60, "h": 80, "fill": "none", "stroke": "#1e293b", "sw": 2.4},
                            {"type": "line", "x1": 30, "y1": 60, "x2": 90, "y2": 60, "stroke": "#1e293b", "sw": 2.4},
                        ]
                    },
                    "correct_category": "一笔画（奇点数）",
                    "distractors": ["位置平移", "黑白运算", "开闭性"],
                },
                {
                    "id": "gc_fallback_2",
                    "feature": "黑白块总数相同且分布在九宫格内",
                    "thinking_path": "黑块数量完全相等时优先看位置平移（行/列/内外圈），若数量不同再看黑白运算或部分数。",
                    "example_svg": {
                        "shapes": [
                            {"type": "grid", "rows": 3, "cols": 3, "x": 15, "y": 15, "size": 90, "filled": [[0, 0], [1, 1], [2, 2]], "fillColor": "#1e293b"}
                        ]
                    },
                    "correct_category": "位置规律（平移/旋转）",
                    "distractors": ["一笔画", "曲直性", "切点数"],
                },
            ]

        pool = list(cues)
        rng.shuffle(pool)
        items: list[dict[str, Any]] = []
        for i in range(min(count, len(pool)) if len(pool) >= count else count):
            cue = pool[i % len(pool)]
            correct_cat = str(cue.get("correct_category") or "")
            distractors = [str(d) for d in (cue.get("distractors") or [])]
            options, answer_key = _build_options_from_choices(correct_cat, distractors, rng)
            items.append(
                {
                    "id": f"gc_{cue.get('id', i)}_{uuid.uuid4().hex[:4]}",
                    "type": "graphic_cue",
                    "prompt": "看到该特征图，3秒内首选的切入规律是？",
                    "sub_prompt": f"特征识别：{cue.get('feature', '')}",
                    "svg": cue.get("example_svg"),
                    "options": options,
                    "answer": answer_key,
                    "answer_text": correct_cat,
                    "explanation": str(cue.get("thinking_path") or ""),
                    "tip": f"特征图条件反射：{cue.get('feature', '')} → {correct_cat}",
                }
            )
        return items

    def _drill_verbal_cue(self, count: int, rng: random.Random) -> list[dict[str, Any]]:
        self.ensure_fresh()
        cues = self.methodology.get("verbal_cues")
        if not isinstance(cues, list) or not cues:
            cues = [
                {
                    "id": "vc_fallback_1",
                    "signal": "但是 / 然而 / 事实上 / 殊不知",
                    "relation": "转折关系",
                    "rule": "转折之后是重点，转折前的内容多为铺垫或干扰项。",
                    "example": "传统工艺虽然历史悠久，但是面临后继无人的困境。",
                    "correct_action": "重点定位转折后的核心观点",
                    "distractors": ["全面概括前后并列信息", "只看转折前的背景引入", "忽略结论只看例子"],
                },
                {
                    "id": "vc_fallback_2",
                    "signal": "因此 / 由此可见 / 换言之 / 归根结底",
                    "relation": "因果/总结关系",
                    "rule": "结论引导词之后往往直接点明文段主旨，优先锁定结论句。",
                    "example": "由于资源约束趋紧，因此必须加快绿色低碳转型。",
                    "correct_action": "直接锁定结论词后的主旨句",
                    "distractors": ["重点分析前文原因细节", "当成反面论证处理", "只提炼首句背景"],
                },
            ]

        pool = list(cues)
        rng.shuffle(pool)
        items: list[dict[str, Any]] = []
        for i in range(min(count, len(pool)) if len(pool) >= count else count):
            cue = pool[i % len(pool)]
            correct_act = str(cue.get("correct_action") or "")
            distractors = [str(d) for d in (cue.get("distractors") or [])]
            options, answer_key = _build_options_from_choices(correct_act, distractors, rng)
            items.append(
                {
                    "id": f"vc_{cue.get('id', i)}_{uuid.uuid4().hex[:4]}",
                    "type": "verbal_cue",
                    "prompt": f"文段出现标志词【{cue.get('signal', '')}】，做题时应如何快速定位重点？",
                    "sub_prompt": f"典型例句：{cue.get('example', '')}",
                    "svg": None,
                    "options": options,
                    "answer": answer_key,
                    "answer_text": correct_act,
                    "explanation": f"【{cue.get('relation', '')}】{cue.get('rule', '')}",
                    "tip": str(cue.get("rule") or ""),
                }
            )
        return items

    def generate_drills(self, drill_type: str, count: int = 10) -> dict[str, Any]:
        dtype = (drill_type or "fraction").strip()
        if dtype not in DRILL_TITLES:
            dtype = "fraction"
        n = max(1, min(30, int(count or 10)))
        rng = random.Random()

        if dtype == "fraction":
            items = self._drill_fraction(n, rng)
        elif dtype == "truncation":
            items = self._drill_truncation(n, rng)
        elif dtype == "growth":
            items = self._drill_growth(n, rng)
        elif dtype == "graphic_cue":
            items = self._drill_graphic_cue(n, rng)
        elif dtype == "verbal_cue":
            items = self._drill_verbal_cue(n, rng)
        else:
            items = self._drill_fraction(n, rng)

        return {
            "type": dtype,
            "title": DRILL_TITLES[dtype],
            "items": items,
        }

    # ------------------------------------------------------------------
    # Methodology & Shenlun
    # ------------------------------------------------------------------
    def get_methodology(self) -> dict[str, Any]:
        self.ensure_fresh()
        return self.methodology

    def get_shenlun(
        self,
        category: str | None = None,
        theme: str | None = None,
        q: str | None = None,
        bookmarked_texts: list[str] | None = None,
    ) -> dict[str, Any]:
        self.ensure_fresh()
        all_essays = self.shenlun.get("essays") or []
        standard_terms = self.shenlun.get("standard_terms") or []
        writing_methods = self.shenlun.get("writing_methods") or []

        categories: list[str] = []
        themes: list[str] = []
        for e in all_essays:
            c = str(e.get("category") or "").strip()
            t = str(e.get("theme") or "").strip()
            if c and c not in categories:
                categories.append(c)
            if t and t not in themes:
                themes.append(t)

        filtered = list(all_essays)
        if category and category != "all":
            filtered = [e for e in filtered if e.get("category") == category]
        if theme and theme != "all":
            filtered = [e for e in filtered if e.get("theme") == theme]
        if q and q.strip():
            kw = q.strip().lower()
            matched = []
            for e in filtered:
                haystack_parts = [
                    str(e.get("title") or ""),
                    str(e.get("subtitle") or ""),
                    str(e.get("theme") or ""),
                    str(e.get("category") or ""),
                    str(e.get("prompt") or ""),
                    str((e.get("analysis") or {}).get("core_thesis") or ""),
                ]
                for p in e.get("paragraphs") or []:
                    haystack_parts.append(str(p.get("text") or ""))
                    haystack_parts.append(" ".join(p.get("key_phrases") or []))
                for gs in e.get("golden_sentences") or []:
                    haystack_parts.append(str(gs.get("text") or ""))
                if kw in " ".join(haystack_parts).lower():
                    matched.append(e)
            filtered = matched

        return {
            "essays": filtered,
            "standard_terms": standard_terms,
            "writing_methods": writing_methods,
            "categories": categories,
            "themes": themes,
            "bookmarked_texts": bookmarked_texts or [],
        }
