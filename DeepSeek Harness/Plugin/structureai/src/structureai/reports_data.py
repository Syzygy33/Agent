"""报告统一数据源：只读取实际计算数据库与结果文件。

禁止编造结果：任何缺失数据返回 NOT_AVAILABLE，不生成通过结论。
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

ROOT = Path(r"D:\Cache\StructureAI")
PROJECTS_DB = ROOT / "projects" / "structureai.sqlite"
SOLVER_RESULTS = ROOT / "results" / "solver"
STANDARDS_PENDING = ROOT / "results" / "standards_pending.json"

NOT_AVAILABLE = "NOT_AVAILABLE"


class ReportDataSource:
    """从真实数据源读取计算记录。"""

    def __init__(self, project_name: str):
        self.project_name = project_name
        self.project_dir = ROOT / "projects" / project_name

    def _project_db(self) -> Path | None:
        p = self.project_dir / "structureai.sqlite"
        return p if p.exists() else None

    def task_records(self) -> list[dict[str, Any]]:
        """从工程数据库读取分析任务记录。"""
        db = self._project_db()
        if not db:
            return []
        with sqlite3.connect(str(db)) as conn:
            rows = conn.execute(
                "SELECT analysis_type, result_json, created_at, snapshot_id FROM results WHERE project=? ORDER BY id",
                (self.project_name,),
            ).fetchall()
        return [
            {"analysis_type": r[0], "result": json.loads(r[1]), "created_at": r[2], "snapshot_id": r[3]}
            for r in rows
        ]

    def model_snapshot(self) -> dict[str, Any] | None:
        """读取最新模型快照。"""
        db = self._project_db()
        if not db:
            return None
        try:
            with sqlite3.connect(str(db)) as conn:
                row = conn.execute(
                    "SELECT snapshot_json FROM model_snapshots WHERE project=? ORDER BY id DESC LIMIT 1",
                    (self.project_name,),
                ).fetchone()
            return json.loads(row[0]) if row else None
        except sqlite3.OperationalError:
            return None

    def solver_result(self, name: str) -> dict[str, Any] | None:
        """读取标准算例真实求解结果。"""
        p = SOLVER_RESULTS / name
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None

    def standards_pending(self) -> list[dict[str, Any]]:
        """读取待开发规范条目。"""
        if not STANDARDS_PENDING.exists():
            return []
        return json.loads(STANDARDS_PENDING.read_text(encoding="utf-8"))

    def audit_task_ids(self, limit: int = 20) -> list[str]:
        """从 MCP 任务目录读取本工程相关任务 ID。"""
        d = ROOT / "results" / "mcp_tasks"
        ids: list[str] = []
        if not d.exists():
            return ids
        for p in sorted(d.glob("*.json"), key=lambda x: x.stat().st_mtime, reverse=True):
            try:
                rec = json.loads(p.read_text(encoding="utf-8"))
                if rec.get("project") == self.project_name:
                    ids.append(rec.get("task_id", ""))
            except Exception:
                continue
            if len(ids) >= limit:
                break
        return ids

    def has_real_results(self) -> bool:
        return bool(self.task_records())

    def has_results(self) -> bool:
        """has_real_results 的别名。"""
        return self.has_real_results()

    def build_context(self) -> dict[str, Any]:
        """生成报告上下文，所有字段来自实际数据源。"""
        tasks = self.task_records()
        checks: list[dict[str, Any]] = []
        pending: list[dict[str, Any]] = []
        for t in tasks:
            for c in t["result"].get("results", []):
                checks.append({"analysis_type": t["analysis_type"], "check": c})
                if c.get("status") in ("REVIEW", "NOT_IMPLEMENTED", "INSUFFICIENT_DATA"):
                    pending.append({"analysis_type": t["analysis_type"], "check": c})
        return {
            "project_name": self.project_name,
            "model": self.model_snapshot(),
            "tasks": tasks,
            "checks": checks,
            "failed_checks": [c for c in checks if c["check"].get("status") == "FAIL"],
            "pending_items": pending,
            "task_ids": self.audit_task_ids(),
            "has_results": bool(tasks),
            "standards_pending": self.standards_pending(),
        }
