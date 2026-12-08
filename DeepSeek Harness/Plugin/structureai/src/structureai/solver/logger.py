"""OpenSees 命令日志：记录每一条发给 OpenSees 的命令。

用于审计和复现，不存储任何虚构结果。
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class OpenSeesLogger:
    """记录 OpenSees 命令与求解信息。"""

    def __init__(self, log_dir: str | Path):
        self.log_dir = Path(log_dir)
        self.log_dir.mkdir(parents=True, exist_ok=True)
        path = self.log_dir / "opensees_commands.jsonl"
        self.path = path
        path.write_text("", encoding="utf-8")

    def log(self, command: str, args: tuple | list | None = None, result: Any = None) -> None:
        """记录一条 OpenSees 命令。"""
        record = {
            "time": datetime.now(timezone.utc).isoformat(),
            "command": command,
            "args": list(args or []),
            "result": result,
        }
        with self.path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False, default=str) + chr(10))

    def records(self) -> list[dict[str, Any]]:
        """读取全部记录。"""
        if not self.path.exists():
            return []
        return [json.loads(line) for line in self.path.read_text(encoding="utf-8").splitlines() if line.strip()]
