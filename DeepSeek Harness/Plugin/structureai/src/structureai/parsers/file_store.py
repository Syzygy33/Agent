"""原始文件管理：保存原始文件、计算 SHA256、登记管理记录。"""

from __future__ import annotations

import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

from .models import SourceRef, SourceKind


def sha256_file(path: str | Path) -> str:
    """计算文件 SHA256。"""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_bytes(data: bytes) -> str:
    """计算字节内容 SHA256。"""
    return hashlib.sha256(data).hexdigest()


class RawFileStore:
    """原始文件仓库：文件复制到项目 raw/ 目录并登记元数据。"""

    def __init__(self, root: str | Path):
        self.root = Path(root)
        self.raw_dir = self.root / "raw"
        self.raw_dir.mkdir(parents=True, exist_ok=True)
        self.index_path = self.raw_dir / "files.json"

    def add(self, src_path: str | Path, source_kind: SourceKind, copy: bool = True) -> SourceRef:
        """登记原始文件。

        Args:
            src_path: 源文件路径。
            source_kind: 来源类型。
            copy: 是否复制到 raw/ 目录（默认复制，保留原始文件）。
        """
        src = Path(src_path)
        if not src.is_file():
            raise FileNotFoundError(f"文件不存在: {src}")
        digest = sha256_file(src)
        dest = self.raw_dir / f"{digest[:16]}_{src.name}"
        if copy and src.resolve() != dest.resolve():
            shutil.copy2(src, dest)
        else:
            dest = src
        self._append_index({
            "file_name": src.name,
            "stored_path": str(dest),
            "sha256": digest,
            "source_kind": source_kind,
            "size": src.stat().st_size,
            "registered_at": datetime.now(timezone.utc).isoformat(),
        })
        return SourceRef(file_name=src.name, sha256=digest, source_kind=source_kind)

    def add_bytes(self, name: str, data: bytes, source_kind: SourceKind) -> SourceRef:
        """登记内存中的文件字节。"""
        digest = sha256_bytes(data)
        dest = self.raw_dir / f"{digest[:16]}_{name}"
        dest.write_bytes(data)
        self._append_index({
            "file_name": name,
            "stored_path": str(dest),
            "sha256": digest,
            "source_kind": source_kind,
            "size": len(data),
            "registered_at": datetime.now(timezone.utc).isoformat(),
        })
        return SourceRef(file_name=name, sha256=digest, source_kind=source_kind)

    def _append_index(self, record: dict) -> None:
        records = []
        if self.index_path.exists():
            try:
                records = json.loads(self.index_path.read_text(encoding="utf-8"))
            except Exception:
                records = []
        records.append(record)
        self.index_path.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")

    def list_files(self) -> list[dict]:
        """列出所有登记的原始文件。"""
        if not self.index_path.exists():
            return []
        return json.loads(self.index_path.read_text(encoding="utf-8"))
