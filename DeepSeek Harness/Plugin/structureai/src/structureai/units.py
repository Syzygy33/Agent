"""统一单位管理模块。

所有结构数据以 **SI 基准单位** 存储：
- 长度: m
- 力: N
- 应力/弹性模量: Pa
- 质量: kg
- 加速度: m/s^2
- 角度: rad

求解器输入与输出必须通过本模块显式转换，禁止把单位换算硬编码在求解器里。
"""

from __future__ import annotations

from dataclasses import dataclass

from .errors import UnitError


@dataclass(frozen=True)
class UnitSystem:
    """单位制定义。"""

    name: str
    length: str
    force: str
    stress: str
    mass: str
    acceleration: str


SI = UnitSystem("SI", "m", "N", "Pa", "kg", "m/s^2")
N_MM = UnitSystem("N-mm", "mm", "N", "MPa", "kg", "m/s^2")
KN_M = UnitSystem("kN-m", "m", "kN", "kPa", "kg", "m/s^2")

# 因子表示：1 单位 = factor × SI 基准单位
_LENGTH_FACTORS = {"m": 1.0, "mm": 0.001, "cm": 0.01, "in": 0.0254}
_FORCE_FACTORS = {"N": 1.0, "kN": 1000.0, "MN": 1e6, "kgf": 9.80665}
_STRESS_FACTORS = {"Pa": 1.0, "kPa": 1000.0, "MPa": 1e6, "GPa": 1e9}


def convert_length(value: float, source: str, target: str) -> float:
    """把长度从 source 单位转换为 target 单位。

    Args:
        value: 数值。
        source: 源单位 (m/mm/cm/in)。
        target: 目标单位。

    Raises:
        UnitError: 单位不受支持。
    """
    if source not in _LENGTH_FACTORS or target not in _LENGTH_FACTORS:
        raise UnitError(f"不支持的长度单位: {source} -> {target}")
    return value * _LENGTH_FACTORS[source] / _LENGTH_FACTORS[target]


def convert_force(value: float, source: str, target: str) -> float:
    """把力从 source 单位转换为 target 单位。"""
    if source not in _FORCE_FACTORS or target not in _FORCE_FACTORS:
        raise UnitError(f"不支持的力单位: {source} -> {target}")
    return value * _FORCE_FACTORS[source] / _FORCE_FACTORS[target]


def convert_stress(value: float, source: str, target: str) -> float:
    """把应力从 source 单位转换为 target 单位。"""
    if source not in _STRESS_FACTORS or target not in _STRESS_FACTORS:
        raise UnitError(f"不支持的应力单位: {source} -> {target}")
    return value * _STRESS_FACTORS[source] / _STRESS_FACTORS[target]


def to_si(value: float, unit: str, quantity: str) -> float:
    """把带单位数值转换为 SI 基准单位。

    Args:
        value: 数值。
        unit: 原单位。
        quantity: 物理量类别 (length/force/stress)。

    Raises:
        UnitError: 未知物理量或单位。
    """
    converters = {
        "length": lambda v: convert_length(v, unit, "m"),
        "force": lambda v: convert_force(v, unit, "N"),
        "stress": lambda v: convert_stress(v, unit, "Pa"),
    }
    if quantity not in converters:
        raise UnitError(f"未知物理量类别: {quantity}")
    return converters[quantity](value)
