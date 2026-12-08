"""基础设计三组合分离（YJK-F 手册逻辑）。

标准组合基底压力 -> 地基承载力；
基本组合基底压力 -> 基础构件截面；
准永久组合基底压力 -> 沉降。
"""

from __future__ import annotations

from typing import Any


def base_pressure(
    n_kN: float, area_m2: float, foundation_self_weight_kN: float,
    include_self_weight: bool = True,
) -> float:
    """基底压力 p = (N + G)/(A)，kPa。G 为基础自重+覆土重。"""
    if area_m2 <= 0:
        raise ValueError("基础面积必须为正")
    g = foundation_self_weight_kN if include_self_weight else 0.0
    return (n_kN + g) / area_m2


def bearing_check(pk_kPa: float, fa_kPa: float) -> dict[str, Any]:
    """地基承载力验算（标准组合，含基础自重与覆土重）。"""
    return {"pk_kPa": round(pk_kPa, 3), "fa_kPa": round(fa_kPa, 3),
            "utilization": round(pk_kPa / fa_kPa, 4) if fa_kPa > 0 else None,
            "status": "PASS" if pk_kPa <= fa_kPa else "FAIL",
            "note": "按GB50007-2011 5.2.1/5.2.2；本项目无全文索引，系数须正式原文复核"}


def design_pressure_for_section(p_kN: float, area_m2: float) -> float:
    """基础构件截面设计用净反力（基本组合，不含基础自重与覆土重）。"""
    if area_m2 <= 0:
        raise ValueError("基础面积必须为正")
    return p_kN / area_m2


def combination_usage() -> dict[str, dict[str, str]]:
    return {
        "standard": {"use": "地基承载力验算", "self_weight": "包含"},
        "fundamental": {"use": "基础构件截面设计", "self_weight": "不包含（用净反力）"},
        "quasi_permanent": {"use": "沉降计算", "self_weight": "包含"},
    }
