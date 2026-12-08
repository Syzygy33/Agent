"""SQLite 工程数据库：保存输入快照与计算结果记录。

仅操作项目目录下的 .sqlite 文件，不访问任何外部服务。
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

from .schema import StructuralModel


class ProjectDatabase:
    """轻量工程数据库，记录模型快照、计算结果与日志。"""

    def __init__(self, db_path: str | Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        """建立表结构（幂等）。"""
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS projects (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT UNIQUE NOT NULL,
                    description TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS model_snapshots (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    project TEXT NOT NULL,
                    model_name TEXT NOT NULL,
                    snapshot_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS results (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    project TEXT NOT NULL,
                    analysis_type TEXT NOT NULL,
                    snapshot_id INTEGER,
                    result_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )

    def create_project(self, name: str, description: str = "", created_at: str = "") -> int:
        """创建项目记录，返回项目 ID。"""
        with self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO projects(name, description, created_at) VALUES(?,?,?)",
                (name, description, created_at),
            )
            return int(cur.lastrowid)

    def save_snapshot(self, project: str, model: StructuralModel, created_at: str) -> int:
        """保存模型输入快照（完整 JSON），返回快照 ID。"""
        payload = json.dumps(model.model_dump(mode="json"), ensure_ascii=False)
        with self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO model_snapshots(project, model_name, snapshot_json, created_at) VALUES(?,?,?,?)",
                (project, model.name, payload, created_at),
            )
            return int(cur.lastrowid)

    def save_result(self, project: str, analysis_type: str, result: dict[str, Any], created_at: str, snapshot_id: int | None = None) -> int:
        """保存计算结果记录，返回记录 ID。"""
        payload = json.dumps(result, ensure_ascii=False, default=str)
        with self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO results(project, analysis_type, snapshot_id, result_json, created_at) VALUES(?,?,?,?,?)",
                (project, analysis_type, snapshot_id, payload, created_at),
            )
            return int(cur.lastrowid)

    def query(self, sql: str, params: tuple = ()) -> list[dict[str, Any]]:
        """执行只读查询并返回字典列表。"""
        with self._connect() as conn:
            cur = conn.execute(sql, params)
            return [dict(row) for row in cur.fetchall()]
