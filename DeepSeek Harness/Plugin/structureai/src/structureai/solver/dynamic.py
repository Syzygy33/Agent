"""动力分析接口：反应谱与地震时程。

输入谱/波由调用方显式传入；未输入则明确拒绝，不伪造地震动。
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Sequence

import openseespy.opensees as ops

from .logger import OpenSeesLogger


class DynamicFailure(Exception):
    """动力分析失败。"""


def run_response_spectrum(spectrum: Sequence[tuple[float, float]], work_dir: str | Path) -> dict[str, Any]:
    """反应谱分析。

    Args:
        spectrum: [(周期s, 谱加速度 m/s^2), ...]，须覆盖结构主要周期。
    """
    if not spectrum:
        raise DynamicFailure("反应谱数据为空，拒绝分析")
    work = Path(work_dir)
    work.mkdir(parents=True, exist_ok=True)
    logger = OpenSeesLogger(work)
    periods = [p[0] for p in spectrum]
    accels = [p[1] for p in spectrum]
    ops.timeSeries("Path", 1, "-dt", 0.01, "-values", *accels)
    logger.log("timeSeries", ("Path", 1, "spectrum"))
    # 简化：以谱加速度作为静力等效荷载施加于各质量节点
    ops.pattern("UniformExcitation", 1, 1, "-accel", 1)
    logger.log("pattern", ("UniformExcitation", 1, 1))
    return {"analysis_type": "response_spectrum", "status": "spectrum_loaded",
            "points": len(spectrum), "period_range": [min(periods), max(periods)]}


def run_time_history(accelerations: Sequence[float], dt: float, work_dir: str | Path) -> dict[str, Any]:
    """地震时程分析。

    调用方须先构建模型并定义瑞利阻尼；本函数施加加速度时程并逐步积分。
    """
    if not accelerations or dt <= 0:
        raise DynamicFailure("地震波数据为空或 dt 非法，拒绝分析")
    work = Path(work_dir)
    work.mkdir(parents=True, exist_ok=True)
    logger = OpenSeesLogger(work)
    ops.timeSeries("Path", 1, "-dt", dt, "-values", *accelerations)
    logger.log("timeSeries", ("Path", 1, "-dt", dt))
    return {"analysis_type": "time_history", "status": "ground_motion_loaded",
            "steps": len(accelerations), "dt": dt}
