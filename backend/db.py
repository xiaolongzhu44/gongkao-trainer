"""SQLite persistence layer for study sessions, attempts, mistakes, drills, and bookmarks."""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Iterator

from . import get_db_path


def _now_str() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _today_str() -> str:
    return datetime.now().strftime("%Y-%m-%d")


class StudyDB:
    """Thread-safe SQLite storage for GongKao Master."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path) if db_path else get_db_path()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA foreign_keys=ON;")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    module TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    total INTEGER NOT NULL,
                    correct INTEGER NOT NULL,
                    total_time REAL NOT NULL DEFAULT 0,
                    target_total_time REAL NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS attempts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id INTEGER NOT NULL,
                    question_id TEXT NOT NULL,
                    module TEXT NOT NULL,
                    sub_topic TEXT NOT NULL DEFAULT '',
                    selected TEXT NOT NULL DEFAULT '',
                    answer TEXT NOT NULL DEFAULT '',
                    is_correct INTEGER NOT NULL DEFAULT 0,
                    time_spent_sec REAL NOT NULL DEFAULT 0,
                    target_seconds REAL NOT NULL DEFAULT 60,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_attempts_module ON attempts(module);
                CREATE INDEX IF NOT EXISTS idx_attempts_created ON attempts(created_at);
                CREATE INDEX IF NOT EXISTS idx_attempts_qid ON attempts(question_id);

                CREATE TABLE IF NOT EXISTS mistakes (
                    question_id TEXT PRIMARY KEY,
                    module TEXT NOT NULL,
                    sub_topic TEXT NOT NULL DEFAULT '',
                    wrong_count INTEGER NOT NULL DEFAULT 1,
                    last_selected TEXT NOT NULL DEFAULT '',
                    mistake_reason TEXT NOT NULL DEFAULT '',
                    user_note TEXT NOT NULL DEFAULT '',
                    mastered INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_mistakes_module ON mistakes(module);
                CREATE INDEX IF NOT EXISTS idx_mistakes_mastered ON mistakes(mastered);

                CREATE TABLE IF NOT EXISTS drill_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    drill_type TEXT NOT NULL,
                    total INTEGER NOT NULL,
                    correct INTEGER NOT NULL,
                    accuracy REAL NOT NULL,
                    avg_time_sec REAL NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_drills_type ON drill_sessions(drill_type);

                CREATE TABLE IF NOT EXISTS bookmarks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    kind TEXT NOT NULL DEFAULT 'golden_sentence',
                    title TEXT NOT NULL DEFAULT '',
                    content TEXT NOT NULL,
                    tag TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );
                """
            )

    # ------------------------------------------------------------------
    # Quiz sessions, attempts, and mistakes
    # ------------------------------------------------------------------
    def record_quiz_submission(
        self,
        module: str,
        mode: str,
        total: int,
        correct: int,
        total_time: float,
        target_total_time: float,
        attempt_rows: list[dict[str, Any]],
    ) -> int:
        now = _now_str()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO sessions (module, mode, total, correct, total_time, target_total_time, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (module, mode, total, correct, total_time, target_total_time, now),
            )
            session_id = int(cur.lastrowid)

            for row in attempt_rows:
                qid = str(row["question_id"])
                q_module = str(row["module"])
                sub_topic = str(row.get("sub_topic", ""))
                selected = str(row.get("selected", ""))
                answer = str(row.get("answer", ""))
                is_correct = 1 if row.get("is_correct") else 0
                time_spent = float(row.get("time_spent_sec", 0) or 0)
                target_sec = float(row.get("target_seconds", 60) or 60)
                reason = str(row.get("mistake_reason", "") or "").strip()

                conn.execute(
                    """
                    INSERT INTO attempts
                        (session_id, question_id, module, sub_topic, selected, answer, is_correct, time_spent_sec, target_seconds, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        session_id,
                        qid,
                        q_module,
                        sub_topic,
                        selected,
                        answer,
                        is_correct,
                        time_spent,
                        target_sec,
                        now,
                    ),
                )

                if not is_correct:
                    existing = conn.execute(
                        "SELECT wrong_count, mistake_reason FROM mistakes WHERE question_id = ?",
                        (qid,),
                    ).fetchone()
                    if existing:
                        new_reason = reason or existing["mistake_reason"]
                        conn.execute(
                            """
                            UPDATE mistakes
                            SET wrong_count = wrong_count + 1,
                                last_selected = ?,
                                mistake_reason = ?,
                                mastered = 0,
                                updated_at = ?
                            WHERE question_id = ?
                            """,
                            (selected, new_reason, now, qid),
                        )
                    else:
                        conn.execute(
                            """
                            INSERT INTO mistakes
                                (question_id, module, sub_topic, wrong_count, last_selected, mistake_reason, user_note, mastered, created_at, updated_at)
                            VALUES (?, ?, ?, 1, ?, ?, '', 0, ?, ?)
                            """,
                            (qid, q_module, sub_topic, selected, reason, now, now),
                        )
                elif mode == "mistakes_only":
                    # Update timestamp if answered correctly during mistake retry (keep manual mastery control or track progress)
                    conn.execute(
                        "UPDATE mistakes SET updated_at = ? WHERE question_id = ?",
                        (now, qid),
                    )

            return session_id

    def get_mistakes(
        self,
        module: str | None = None,
        reason: str | None = None,
        mastered: str | None = None,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []

        if module and module != "all":
            clauses.append("module = ?")
            params.append(module)
        if reason and reason != "all":
            if reason == "untagged":
                clauses.append("(mistake_reason IS NULL OR mistake_reason = '')")
            else:
                clauses.append("mistake_reason = ?")
                params.append(reason)
        if mastered is not None and mastered != "" and mastered != "all":
            if str(mastered) in ("0", "false", "False"):
                clauses.append("mastered = 0")
            elif str(mastered) in ("1", "true", "True"):
                clauses.append("mastered = 1")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM mistakes {where_sql} ORDER BY mastered ASC, updated_at DESC"
        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()
            return [dict(r) for r in rows]

    def get_mistake_map(self, question_ids: list[str]) -> dict[str, dict[str, Any]]:
        if not question_ids:
            return {}
        placeholders = ",".join("?" for _ in question_ids)
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM mistakes WHERE question_id IN ({placeholders})",
                question_ids,
            ).fetchall()
            return {r["question_id"]: dict(r) for r in rows}

    def update_mistake(
        self,
        question_id: str,
        mistake_reason: str | None = None,
        user_note: str | None = None,
        mastered: bool | int | None = None,
        fallback_module: str = "",
        fallback_sub_topic: str = "",
    ) -> dict[str, Any]:
        now = _now_str()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM mistakes WHERE question_id = ?",
                (question_id,),
            ).fetchone()
            if not row:
                # Upsert cleanly if user annotates a question from review
                conn.execute(
                    """
                    INSERT INTO mistakes
                        (question_id, module, sub_topic, wrong_count, last_selected, mistake_reason, user_note, mastered, created_at, updated_at)
                    VALUES (?, ?, ?, 1, '', ?, ?, ?, ?, ?)
                    """,
                    (
                        question_id,
                        fallback_module,
                        fallback_sub_topic,
                        mistake_reason or "",
                        user_note or "",
                        1 if mastered else 0,
                        now,
                        now,
                    ),
                )
            else:
                updates: list[str] = ["updated_at = ?"]
                params: list[Any] = [now]
                if mistake_reason is not None:
                    updates.append("mistake_reason = ?")
                    params.append(str(mistake_reason).strip())
                if user_note is not None:
                    updates.append("user_note = ?")
                    params.append(str(user_note))
                if mastered is not None:
                    updates.append("mastered = ?")
                    params.append(1 if bool(mastered) else 0)
                params.append(question_id)
                conn.execute(
                    f"UPDATE mistakes SET {', '.join(updates)} WHERE question_id = ?",
                    params,
                )

            updated = conn.execute(
                "SELECT * FROM mistakes WHERE question_id = ?",
                (question_id,),
            ).fetchone()
            return dict(updated)

    # ------------------------------------------------------------------
    # Overview / Analytics
    # ------------------------------------------------------------------
    def get_overview_stats(self) -> dict[str, Any]:
        today = _today_str()
        with self._connect() as conn:
            agg = conn.execute(
                """
                SELECT COUNT(*) AS total_answered,
                       COALESCE(SUM(is_correct), 0) AS total_correct
                FROM attempts
                """
            ).fetchone()
            total_answered = int(agg["total_answered"] or 0)
            total_correct = int(agg["total_correct"] or 0)
            accuracy = round((total_correct / total_answered) * 100, 1) if total_answered else 0.0

            today_row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM attempts WHERE substr(created_at, 1, 10) = ?",
                (today,),
            ).fetchone()
            today_answered = int(today_row["cnt"] or 0)

            # Compute study streak across attempts and drill_sessions
            day_rows = conn.execute(
                """
                SELECT DISTINCT substr(created_at, 1, 10) AS d FROM attempts
                UNION
                SELECT DISTINCT substr(created_at, 1, 10) AS d FROM drill_sessions
                ORDER BY d DESC
                """
            ).fetchall()
            active_days = {r["d"] for r in day_rows if r["d"]}
            streak_days = 0
            cursor = datetime.now().date()
            if cursor.strftime("%Y-%m-%d") not in active_days:
                # Allow ongoing streak from yesterday if today hasn't started yet
                yesterday = cursor - timedelta(days=1)
                if yesterday.strftime("%Y-%m-%d") in active_days:
                    cursor = yesterday
            while cursor.strftime("%Y-%m-%d") in active_days:
                streak_days += 1
                cursor -= timedelta(days=1)

            mistake_row = conn.execute(
                """
                SELECT
                    SUM(CASE WHEN mastered = 0 THEN 1 ELSE 0 END) AS unmastered,
                    SUM(CASE WHEN mastered = 1 THEN 1 ELSE 0 END) AS mastered
                FROM mistakes
                """
            ).fetchone()
            mistake_count = int(mistake_row["unmastered"] or 0)
            mastered_mistakes = int(mistake_row["mastered"] or 0)

            bm_row = conn.execute("SELECT COUNT(*) AS cnt FROM bookmarks").fetchone()
            bookmark_count = int(bm_row["cnt"] or 0)

            mod_rows = conn.execute(
                """
                SELECT module,
                       COUNT(*) AS answered,
                       COALESCE(SUM(is_correct), 0) AS correct,
                       COALESCE(AVG(time_spent_sec), 0) AS avg_seconds
                FROM attempts
                GROUP BY module
                """
            ).fetchall()
            module_stats = {
                r["module"]: {
                    "answered": int(r["answered"] or 0),
                    "correct": int(r["correct"] or 0),
                    "accuracy": round((int(r["correct"] or 0) / int(r["answered"])) * 100, 1)
                    if int(r["answered"] or 0) > 0
                    else 0.0,
                    "avg_seconds": round(float(r["avg_seconds"] or 0.0), 1),
                }
                for r in mod_rows
            }

            session_rows = conn.execute(
                """
                SELECT id, module, mode, total, correct, total_time, target_total_time, created_at
                FROM sessions
                ORDER BY id DESC
                LIMIT 10
                """
            ).fetchall()
            recent_sessions = []
            for s in session_rows:
                tot = int(s["total"] or 0)
                cor = int(s["correct"] or 0)
                recent_sessions.append(
                    {
                        "id": int(s["id"]),
                        "module": s["module"],
                        "mode": s["mode"],
                        "total": tot,
                        "correct": cor,
                        "accuracy": round((cor / tot) * 100, 1) if tot > 0 else 0.0,
                        "total_time": round(float(s["total_time"] or 0), 1),
                        "target_total_time": round(float(s["target_total_time"] or 0), 1),
                        "created_at": s["created_at"],
                    }
                )

        return {
            "total_answered": total_answered,
            "total_correct": total_correct,
            "accuracy": accuracy,
            "today_answered": today_answered,
            "streak_days": streak_days,
            "mistake_count": mistake_count,
            "mastered_mistakes": mastered_mistakes,
            "bookmark_count": bookmark_count,
            "module_stats": module_stats,
            "recent_sessions": recent_sessions,
        }

    # ------------------------------------------------------------------
    # Basic Skills Drills
    # ------------------------------------------------------------------
    def record_drill(
        self,
        drill_type: str,
        total: int,
        correct: int,
        avg_time_sec: float,
    ) -> dict[str, Any]:
        total = max(1, int(total))
        correct = max(0, min(total, int(correct)))
        accuracy = round((correct / total) * 100, 1)
        avg_time_sec = round(max(0.0, float(avg_time_sec)), 2)
        now = _now_str()

        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO drill_sessions (drill_type, total, correct, accuracy, avg_time_sec, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (drill_type, total, correct, accuracy, avg_time_sec, now),
            )
            best = conn.execute(
                """
                SELECT MAX(accuracy) AS best_accuracy,
                       MIN(avg_time_sec) AS best_avg_time
                FROM drill_sessions
                WHERE drill_type = ?
                """,
                (drill_type,),
            ).fetchone()

        return {
            "ok": True,
            "accuracy": accuracy,
            "best_accuracy": round(float(best["best_accuracy"] or accuracy), 1),
            "best_avg_time": round(float(best["best_avg_time"] or avg_time_sec), 2),
        }

    def get_drill_history(self, limit: int = 20) -> dict[str, Any]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, drill_type, total, correct, accuracy, avg_time_sec, created_at
                FROM drill_sessions
                ORDER BY id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            sessions = [dict(r) for r in rows]

            best_rows = conn.execute(
                """
                SELECT drill_type,
                       COUNT(*) AS attempts,
                       MAX(accuracy) AS best_accuracy,
                       MIN(avg_time_sec) AS best_avg_time,
                       AVG(accuracy) AS avg_accuracy
                FROM drill_sessions
                GROUP BY drill_type
                """
            ).fetchall()
            bests = {
                r["drill_type"]: {
                    "attempts": int(r["attempts"] or 0),
                    "best_accuracy": round(float(r["best_accuracy"] or 0.0), 1),
                    "best_avg_time": round(float(r["best_avg_time"] or 0.0), 2),
                    "avg_accuracy": round(float(r["avg_accuracy"] or 0.0), 1),
                }
                for r in best_rows
            }

        return {"sessions": sessions, "bests": bests}

    # ------------------------------------------------------------------
    # Bookmarks (Golden Sentences / Notes)
    # ------------------------------------------------------------------
    def list_bookmarks(self, kind: str | None = None) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if kind and kind != "all":
                rows = conn.execute(
                    "SELECT * FROM bookmarks WHERE kind = ? ORDER BY id DESC",
                    (kind,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM bookmarks ORDER BY id DESC"
                ).fetchall()
            return [dict(r) for r in rows]

    def add_bookmark(
        self,
        kind: str,
        title: str,
        content: str,
        tag: str = "",
    ) -> dict[str, Any]:
        content_clean = str(content or "").strip()
        now = _now_str()
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT * FROM bookmarks WHERE content = ?",
                (content_clean,),
            ).fetchone()
            if existing:
                return dict(existing)
            cur = conn.execute(
                """
                INSERT INTO bookmarks (kind, title, content, tag, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (kind or "golden_sentence", title or "", content_clean, tag or "", now),
            )
            row = conn.execute(
                "SELECT * FROM bookmarks WHERE id = ?",
                (int(cur.lastrowid),),
            ).fetchone()
            return dict(row)

    def delete_bookmark(self, bookmark_id: int) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM bookmarks WHERE id = ?", (bookmark_id,))
            return cur.rowcount > 0
