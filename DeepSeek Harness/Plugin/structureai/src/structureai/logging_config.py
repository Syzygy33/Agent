"""统一日志记录系统。

日志写入项目 logs/ 目录，不修改 DSH 自身的日志配置。
"""

from __future__ import annotations

import logging
from pathlib import Path


def configure_logging(log_dir: str | Path, level: int = logging.INFO) -> logging.Logger:
    """配置并返回 StructureAI 专用 logger。

    Args:
        log_dir: 日志文件目录。
        level: 日志级别。

    Returns:
        名为 structureai 的 Logger。
    """
    log_dir = Path(log_dir)
    log_dir.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("structureai")
    logger.setLevel(level)
    logger.handlers.clear()
    formatter = logging.Formatter(
        "%(asctime)s [%(levelname)s] %(name)s: %(message)s", datefmt="%Y-%m-%d %H:%M:%S"
    )
    file_handler = logging.FileHandler(log_dir / "structureai.log", encoding="utf-8")
    file_handler.setFormatter(formatter)
    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    logger.addHandler(file_handler)
    logger.addHandler(stream_handler)
    return logger
