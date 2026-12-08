"""工程项目管理模块。

每个工程使用独立目录，包含模型数据、输入快照、结果与报告。
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .database import ProjectDatabase
from .schema import StructuralModel
from .validation import validate_model


class ProjectManager:
    """管理 StructureAI 工程的生命周期。"""

    def __init__(self, root: str | Path):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.db = ProjectDatabase(self.root / "structureai.sqlite")

    def create_project(self, name: str, description: str = "") -> Path:
        """创建工程目录并登记数据库记录。"""
        if not name or not name.strip():
            raise ValueError("工程名称不能为空")
        project_dir = self.root / name
        project_dir.mkdir(parents=True, exist_ok=True)
        (project_dir / "models").mkdir(exist_ok=True)
        (project_dir / "results").mkdir(exist_ok=True)
        (project_dir / "reports").mkdir(exist_ok=True)
        self.db.create_project(name, description, datetime.now(timezone.utc).isoformat())
        return project_dir

    def save_model(self, project: str, model: StructuralModel) -> int:
        """校验并保存模型快照，返回快照 ID。"""
        warnings = validate_model(model)
        if warnings:
            for warning in warnings:
                print(f"[WARN] {warning}")
        snapshot_id = self.db.save_snapshot(project, model, datetime.now(timezone.utc).isoformat())
        path = self.root / project / "models" / f"{model.name}.json"
        path.write_text(
            json.dumps(model.model_dump(mode="json"), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        return snapshot_id

    def save_result(self, project: str, analysis_type: str, result: dict[str, Any], snapshot_id: int | None = None) -> int:
        """保存计算结果记录。"""
        return self.db.save_result(
            project, analysis_type, result, datetime.now(timezone.utc).isoformat(), snapshot_id
        )
