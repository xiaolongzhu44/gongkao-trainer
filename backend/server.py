"""Flask REST API and static frontend server for GongKao Master."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from flask import Flask, jsonify, request, send_from_directory

from . import get_data_dir, get_frontend_dir
from .db import StudyDB
from .question_engine import MODULE_NAMES, MODULE_ORDER, QuestionEngine

STATIC_ASSETS = {
    "styles.css",
    "app.js",
    "quiz.js",
    "svg_graphics.js",
    "drills.js",
    "shenlun.js",
}


def create_app(
    db_path: str | Path | None = None,
    data_dir: str | Path | None = None,
    frontend_dir: str | Path | None = None,
) -> Flask:
    """Create and configure the Flask application."""
    fe_dir = Path(frontend_dir) if frontend_dir else get_frontend_dir()
    d_dir = Path(data_dir) if data_dir else get_data_dir()

    app = Flask(__name__, static_folder=None)
    app.config["JSON_AS_ASCII"] = False
    app.json.ensure_ascii = False

    db = StudyDB(db_path=db_path)
    engine = QuestionEngine(data_dir=d_dir)

    app.extensions["db"] = db
    app.extensions["engine"] = engine
    app.extensions["frontend_dir"] = fe_dir

    # ------------------------------------------------------------------
    # Frontend & Static Asset Serving
    # ------------------------------------------------------------------
    @app.route("/")
    def serve_index() -> Any:
        index_path = fe_dir / "index.html"
        if not index_path.exists():
            return (
                "<!doctype html><html><meta charset='utf-8'><body>"
                "<h2>公考基本功刷题助手</h2><p>前端界面正在准备中...</p></body></html>",
                200,
                {"Content-Type": "text/html; charset=utf-8"},
            )
        return send_from_directory(str(fe_dir), "index.html")

    @app.route("/static/<path:filename>")
    def serve_static_prefixed(filename: str) -> Any:
        return send_from_directory(str(fe_dir), filename)

    @app.route("/<filename>")
    def serve_root_asset(filename: str) -> Any:
        if filename in STATIC_ASSETS or filename.endswith((".css", ".js", ".svg", ".png", ".ico")):
            target = fe_dir / filename
            if target.exists():
                return send_from_directory(str(fe_dir), filename)
        return jsonify({"error": "Not found"}), 404

    # ------------------------------------------------------------------
    # Health / Overview / Modules
    # ------------------------------------------------------------------
    @app.route("/api/health")
    def api_health() -> Any:
        engine.ensure_fresh()
        return jsonify(
            {
                "ok": True,
                "questions_loaded": len(engine.questions),
                "materials_loaded": len(engine.materials_by_id),
                "essays_loaded": len(engine.shenlun.get("essays") or []),
            }
        )

    @app.route("/api/overview")
    def api_overview() -> Any:
        engine.ensure_fresh()
        stats = db.get_overview_stats()
        mod_stats = stats["module_stats"]
        mod_meta = {m["id"]: m for m in engine.get_modules()}

        modules_out = []
        for mod_id, mod_name in MODULE_ORDER:
            ms = mod_stats.get(mod_id, {})
            meta = mod_meta.get(mod_id, {})
            modules_out.append(
                {
                    "id": mod_id,
                    "name": mod_name,
                    "total_questions": int(meta.get("total_questions", 0)),
                    "answered": int(ms.get("answered", 0)),
                    "correct": int(ms.get("correct", 0)),
                    "accuracy": float(ms.get("accuracy", 0.0)),
                    "avg_seconds": float(ms.get("avg_seconds", 0.0)),
                }
            )

        recent_sessions = []
        for s in stats["recent_sessions"]:
            s_copy = dict(s)
            m = s_copy.get("module", "all")
            s_copy["module_name"] = "综合练习" if m == "all" else MODULE_NAMES.get(m, m)
            recent_sessions.append(s_copy)

        return jsonify(
            {
                "total_answered": stats["total_answered"],
                "total_correct": stats["total_correct"],
                "accuracy": stats["accuracy"],
                "today_answered": stats["today_answered"],
                "streak_days": stats["streak_days"],
                "mistake_count": stats["mistake_count"],
                "mastered_mistakes": stats["mastered_mistakes"],
                "bookmark_count": stats["bookmark_count"],
                "total_questions": len(engine.questions),
                "modules": modules_out,
                "recent_sessions": recent_sessions,
            }
        )

    @app.route("/api/modules")
    def api_modules() -> Any:
        return jsonify({"modules": engine.get_modules()})

    # ------------------------------------------------------------------
    # Quiz Generate & Submit
    # ------------------------------------------------------------------
    @app.route("/api/quiz/generate", methods=["POST"])
    def api_quiz_generate() -> Any:
        payload = request.get_json(silent=True) or {}
        module = payload.get("module", "all")
        sub_topic = payload.get("sub_topic")
        difficulty = payload.get("difficulty")
        count = payload.get("count", 5)
        mode = payload.get("mode", "practice")
        explicit_ids = payload.get("question_ids")

        mistake_ids: list[str] | None = None
        if mode == "mistakes_only" and not explicit_ids:
            rows = db.get_mistakes(module=module, mastered="0")
            mistake_ids = [r["question_id"] for r in rows]

        result = engine.generate_quiz(
            module=module,
            sub_topic=sub_topic,
            difficulty=difficulty,
            count=count,
            mode=mode,
            mistake_ids=mistake_ids,
            explicit_question_ids=explicit_ids,
        )
        return jsonify(result)

    @app.route("/api/quiz/submit", methods=["POST"])
    def api_quiz_submit() -> Any:
        payload = request.get_json(silent=True) or {}
        module = str(payload.get("module") or "all")
        mode = str(payload.get("mode") or "practice")
        answers = payload.get("answers") or []
        if not isinstance(answers, list):
            return jsonify({"error": "answers must be a list"}), 400

        report = engine.evaluate_submission(module=module, mode=mode, answers=answers)
        attempt_rows = report.pop("_attempt_rows", [])

        session_id = db.record_quiz_submission(
            module=report["module"],
            mode=report["mode"],
            total=report["total"],
            correct=report["correct"],
            total_time=report["total_time"],
            target_total_time=report["target_total_time"],
            attempt_rows=attempt_rows,
        )

        # Hydrate persisted mistake_reason and user_note for each question in report
        qids = [d["question_id"] for d in report["details"]]
        mistake_map = db.get_mistake_map(qids)
        for d in report["details"]:
            m_rec = mistake_map.get(d["question_id"])
            if m_rec:
                d["mistake_reason"] = m_rec.get("mistake_reason", "")
                d["user_note"] = m_rec.get("user_note", "")

        report["session_id"] = session_id
        return jsonify(report)

    # ------------------------------------------------------------------
    # Mistake Notebook
    # ------------------------------------------------------------------
    @app.route("/api/mistakes", methods=["GET"])
    def api_mistakes_list() -> Any:
        engine.ensure_fresh()
        module = request.args.get("module", "all")
        reason = request.args.get("reason", "all")
        mastered = request.args.get("mastered", "all")

        rows = db.get_mistakes(module=module, reason=reason, mastered=mastered)
        mistakes_out: list[dict[str, Any]] = []
        materials: dict[str, Any] = {}

        for rec in rows:
            qid = rec["question_id"]
            q = engine.questions_by_id.get(qid)
            if not q:
                continue
            mid = q.get("material_id")
            if mid and mid in engine.materials_by_id:
                materials[mid] = engine.materials_by_id[mid]

            mistakes_out.append(
                {
                    "question_id": qid,
                    "module": q["module"],
                    "module_name": q.get("module_name", MODULE_NAMES.get(q["module"], q["module"])),
                    "sub_topic": q.get("sub_topic", rec.get("sub_topic", "")),
                    "difficulty": q.get("difficulty", "基础"),
                    "material_id": mid,
                    "stem": q.get("stem", ""),
                    "svg_question": q.get("svg_question"),
                    "options": q.get("options", []),
                    "answer": q.get("answer", ""),
                    "target_seconds": q.get("target_seconds", 60),
                    "key_cue": q.get("key_cue", ""),
                    "methodology_steps": q.get("methodology_steps", []),
                    "shortcut_tip": q.get("shortcut_tip", ""),
                    "pitfall_warning": q.get("pitfall_warning", ""),
                    "mistake_tags": q.get("mistake_tags", []),
                    "wrong_count": int(rec.get("wrong_count", 1)),
                    "last_selected": rec.get("last_selected", ""),
                    "mistake_reason": rec.get("mistake_reason", ""),
                    "user_note": rec.get("user_note", ""),
                    "mastered": int(rec.get("mastered", 0)),
                    "updated_at": rec.get("updated_at", ""),
                }
            )

        return jsonify({"mistakes": mistakes_out, "materials": materials})

    @app.route("/api/mistakes/<question_id>", methods=["PATCH"])
    def api_mistakes_patch(question_id: str) -> Any:
        engine.ensure_fresh()
        payload = request.get_json(silent=True) or {}
        q = engine.questions_by_id.get(question_id, {})
        updated = db.update_mistake(
            question_id=question_id,
            mistake_reason=payload.get("mistake_reason") if "mistake_reason" in payload else None,
            user_note=payload.get("user_note") if "user_note" in payload else None,
            mastered=payload.get("mastered") if "mastered" in payload else None,
            fallback_module=str(q.get("module") or ""),
            fallback_sub_topic=str(q.get("sub_topic") or ""),
        )
        return jsonify({"ok": True, "mistake": updated})

    # ------------------------------------------------------------------
    # Basic Skills Drills
    # ------------------------------------------------------------------
    @app.route("/api/drills/generate", methods=["GET"])
    def api_drills_generate() -> Any:
        drill_type = request.args.get("type", "fraction")
        try:
            count = int(request.args.get("count", 10))
        except ValueError:
            count = 10
        return jsonify(engine.generate_drills(drill_type=drill_type, count=count))

    @app.route("/api/drills/record", methods=["POST"])
    def api_drills_record() -> Any:
        payload = request.get_json(silent=True) or {}
        drill_type = str(payload.get("drill_type") or "fraction")
        total = int(payload.get("total") or 0)
        correct = int(payload.get("correct") or 0)
        avg_time_sec = float(payload.get("avg_time_sec") or 0.0)
        res = db.record_drill(
            drill_type=drill_type,
            total=total,
            correct=correct,
            avg_time_sec=avg_time_sec,
        )
        return jsonify(res)

    @app.route("/api/drills/history", methods=["GET"])
    def api_drills_history() -> Any:
        return jsonify(db.get_drill_history())

    # ------------------------------------------------------------------
    # Methodology & Shenlun
    # ------------------------------------------------------------------
    @app.route("/api/methodology", methods=["GET"])
    def api_methodology() -> Any:
        return jsonify(engine.get_methodology())

    @app.route("/api/shenlun/essays", methods=["GET"])
    def api_shenlun_essays() -> Any:
        category = request.args.get("category")
        theme = request.args.get("theme")
        q = request.args.get("q")
        bookmarks = db.list_bookmarks()
        bookmarked_texts = [b["content"] for b in bookmarks if b.get("content")]
        return jsonify(
            engine.get_shenlun(
                category=category,
                theme=theme,
                q=q,
                bookmarked_texts=bookmarked_texts,
            )
        )

    # ------------------------------------------------------------------
    # Bookmarks (Golden Sentences)
    # ------------------------------------------------------------------
    @app.route("/api/bookmarks", methods=["GET"])
    def api_bookmarks_list() -> Any:
        kind = request.args.get("kind")
        return jsonify({"bookmarks": db.list_bookmarks(kind=kind)})

    @app.route("/api/bookmarks", methods=["POST"])
    def api_bookmarks_add() -> Any:
        payload = request.get_json(silent=True) or {}
        content = str(payload.get("content") or "").strip()
        if not content:
            return jsonify({"error": "content is required"}), 400
        bm = db.add_bookmark(
            kind=str(payload.get("kind") or "golden_sentence"),
            title=str(payload.get("title") or ""),
            content=content,
            tag=str(payload.get("tag") or ""),
        )
        return jsonify({"ok": True, "bookmark": bm}), 201

    @app.route("/api/bookmarks/<int:bookmark_id>", methods=["DELETE"])
    def api_bookmarks_delete(bookmark_id: int) -> Any:
        deleted = db.delete_bookmark(bookmark_id)
        return jsonify({"ok": deleted})

    return app
