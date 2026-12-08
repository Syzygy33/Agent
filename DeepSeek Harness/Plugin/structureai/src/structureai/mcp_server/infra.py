"""MCP 服务基础设施：任务管理、审计日志、路径安全、参数审核门禁。

安全约束：
- 所有文件操作限制在 D:/Cache/StructureAI 内。
- 不提供 shell / 任意 Python 代码 / 删除工具。
- 计算前检查参数是否已审核。
- 正式计算保存模型快照，重要变更保留历史版本。
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(r"D:\Cache\StructureAI").resolve()
TASKS_DIR = ROOT / "results" / "mcp_tasks"
AUDIT_DIR = ROOT / "logs" / "mcp_audit"

_status_lock = threading.Lock()
_tasks: dict[str, dict[str, Any]] = {}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def safe_path(relative: str | Path, *, must_exist: bool = False) -> Path:
    """把相对路径解析到项目根内，拒绝越界访问。

    Args:
        relative: 相对项目根目录的路径。
        must_exist: 是否要求路径已存在。
    """
    p = (ROOT / str(relative)).resolve()
    if p != ROOT and ROOT not in p.parents:
        raise PermissionError(f"路径越界，仅允许访问 {ROOT} 内的文件: {relative}")
    if must_exist and not p.exists():
        raise FileNotFoundError(f"文件不存在: {relative}")
    return p


def sha256_file(path: str | Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def new_task(tool: str, project: str = "", detail: dict[str, Any] | None = None) -> dict[str, Any]:
    """创建任务记录，返回含 task_id 与 status 的字典。"""
    tid = f"task-{uuid.uuid4().hex[:12]}"
    task = {
        "task_id": tid,
        "tool": tool,
        "project": project,
        "status": "PENDING",
        "detail": detail or {},
        "created_at": utc_now(),
        "updated_at": utc_now(),
    }
    with _status_lock:
        _tasks[tid] = task
    TASKS_DIR.mkdir(parents=True, exist_ok=True)
    (TASKS_DIR / f"{tid}.json").write_text(json.dumps(task, ensure_ascii=False, indent=2), encoding="utf-8")
    audit("task_created", tid, {"tool": tool, "project": project})
    return task


def set_task_status(tid: str, status: str, result: dict[str, Any] | None = None) -> None:
    """更新任务状态并落盘。"""
    with _status_lock:
        task = _tasks.get(tid)
        if task is None:
            return
        task["status"] = status
        task["updated_at"] = utc_now()
        if result is not None:
            task["result"] = result
        snapshot = dict(task)
    TASKS_DIR.mkdir(parents=True, exist_ok=True)
    (TASKS_DIR / f"{tid}.json").write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")
    audit("task_status", tid, {"status": status})


def get_task(tid: str) -> dict[str, Any] | None:
    with _status_lock:
        task = _tasks.get(tid)
        if task:
            return dict(task)
    p = TASKS_DIR / f"{tid}.json"
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    return None


def audit(action: str, task_id: str = "", detail: dict[str, Any] | None = None) -> None:
    """审计记录写入 logs/mcp_audit/，绝不写 stdout。"""
    AUDIT_DIR.mkdir(parents=True, exist_ok=True)
    record = {
        "time": utc_now(),
        "action": action,
        "task_id": task_id,
        "detail": detail or {},
        "pid": os.getpid(),
    }
    day = datetime.now(timezone.utc).strftime("%Y%m%d")
    with (AUDIT_DIR / f"audit-{day}.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False, default=str) + chr(10))


def audit_log(limit: int = 50) -> list[dict[str, Any]]:
    """读取最近审计记录。"""
    records: list[dict[str, Any]] = []
    for p in sorted(AUDIT_DIR.glob("audit-*.jsonl"), reverse=True):
        for line in reversed(p.read_text(encoding="utf-8").splitlines()):
            if line.strip():
                records.append(json.loads(line))
            if len(records) >= limit:
                return records
    return records


def project_dir(name: str) -> Path:
    """校验工程名并获取工程目录。"""
    if not name or not name.strip():
        raise ValueError("工程名不能为空")
    if any(c in name for c in ("/", "\\", "..")):
        raise ValueError("工程名不能包含路径分隔符或 ..")
    return safe_path(Path("projects") / name)


def save_snapshot(project: str, name: str, data: dict[str, Any], note: str = "") -> Path:
    """保存模型/参数快照到工程 history 目录（保留历史版本）。"""
    d = project_dir(project) / "history"
    d.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%f")
    payload = {
        "name": name,
        "note": note,
        "time": utc_now(),
        "data": data,
        "sha256": hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True, default=str).encode("utf-8")).hexdigest(),
    }
    p = d / f"{ts}_{name}.json"
    p.write_text(json.dumps(payload, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    return p


def require_approved(project: str, parameter_set: str = "model") -> None:
    """计算前检查参数是否已人工审核。"""
    state_path = project_dir(project) / "approval.json"
    if not state_path.exists():
        raise PermissionError(f"工程 {project} 的参数尚未审核，禁止正式计算")
    state = json.loads(state_path.read_text(encoding="utf-8"))
    if not state.get("approved", False):
        raise PermissionError(f"工程 {project} 的参数尚未审核通过，禁止正式计算")
    if parameter_set not in state.get("approved_sets", []):
        raise PermissionError(f"工程 {project} 的参数集 {parameter_set} 未单独审核，禁止正式计算")


def approve_parameters(project: str, parameter_set: str = "model", approved_by: str = "user") -> dict[str, Any]:
    """人工确认参数（由用户调用，代表完成人工审核）。"""
    state_path = project_dir(project) / "approval.json"
    state = {"approved": True, "approved_sets": [], "history": []} if not state_path.exists() else json.loads(state_path.read_text(encoding="utf-8"))
    if parameter_set not in state["approved_sets"]:
        state["approved_sets"].append(parameter_set)
    state["history"].append({"time": utc_now(), "set": parameter_set, "by": approved_by})
    state_path.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    audit("parameters_approved", "", {"project": project, "set": parameter_set, "by": approved_by})
    return state
