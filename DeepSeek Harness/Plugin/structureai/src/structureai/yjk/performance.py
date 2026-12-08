"""整体性能指标计算（YJK 风格）：位移角、位移比、周期比、刚重比。

只计算数值，不写入限值判定；limit_status 默认 REVIEW，须按正式规范复核。
"""

from __future__ import annotations

from typing import Any

from .schema_yjk import PerformanceCheck


def story_drift(story: int, delta_u_mm: float, story_height_mm: float) -> PerformanceCheck:
    """层间位移角 θ = Δu / h。"""
    if story_height_mm <= 0:
        raise ValueError("层高必须为正")
    return PerformanceCheck(story=story, drift_ratio=round(delta_u_mm / story_height_mm, 8),
        note="位移角=Δu/h；限值须按GB50011/高规正式条文复核", limit_status="REVIEW")


def displacement_ratio(story: int, max_disp_mm: float, avg_disp_mm: float) -> PerformanceCheck:
    """位移比 = 最大水平位移 / 平均水平位移（规定水平地震力下）。"""
    if avg_disp_mm == 0:
        raise ValueError("平均位移为0，无法计算位移比")
    return PerformanceCheck(story=story, displacement_ratio=round(max_disp_mm / avg_disp_mm, 5),
        note="位移比=最大位移/平均位移；规定水平地震力下，限值须按正式条文复核",
        limit_status="REVIEW")


def period_ratio(t_torsional: float, t_first: float) -> PerformanceCheck:
    """周期比 Tt/T1。"""
    if t_first <= 0:
        raise ValueError("第一周期必须为正")
    return PerformanceCheck(story=0, period_ratio=round(t_torsional / t_first, 5),
        note="周期比=Tt/T1；限值须按高规正式条文复核", limit_status="REVIEW")


def gravity_stiffness_ratio(weight_kN: float, drift_mm: float, height_mm: float, story_count: int) -> PerformanceCheck:
    """刚重比简化估算：W*H/(Σ Gi·Δi) 的等效形式。

    说明：仅提供工程量级参考，非规范公式，严禁用于判定。
    """
    if drift_mm <= 0 or height_mm <= 0:
        raise ValueError("位移与高度必须为正")
    eq = weight_kN * height_mm / (drift_mm * story_count)
    return PerformanceCheck(story=0, gravity_stiffness_ratio=round(eq, 3),
        note="刚重比为工程估算，非规范公式，禁止用于判定", limit_status="NOT_IMPLEMENTED")


def assemble_checks(checks: list[PerformanceCheck]) -> list[dict[str, Any]]:
    return [c.model_dump(mode="json") for c in checks]
