"""工程参数识别引擎。

识别：单位、材料、截面、结构轴线、尺寸。
所有识别结果带来源追踪与置信度；关键参数须人工确认后才可进入正式模型。
"""

from __future__ import annotations

import re
from typing import Any

from .models import (
    Conflict, ParsedEngineeringData, PendingItem, RecognizedParameter, SourceRef,
)

KEY_PARAMETERS = {
    "elastic_modulus", "compressive_strength", "yield_strength", "section_area",
    "section_depth", "section_width", "axis_grid", "story_height", "span_length",
}


def confidence_level(score: float) -> str:
    """把数值置信度映射为等级。"""
    if score >= 0.9:
        return "high"
    if score >= 0.6:
        return "medium"
    return "low"


def add_parameter(
    data: ParsedEngineeringData,
    name: str,
    value: Any,
    category: str,
    source: SourceRef,
    confidence: float,
    unit: str | None = None,
    value_si: float | None = None,
    key: bool | None = None,
    confirmed: bool = False,
) -> RecognizedParameter:
    """向解析结果添加一条识别参数（统一入口）。"""
    param = RecognizedParameter(
        name=name,
        value=value,
        unit=unit,
        value_si=value_si,
        category=category,
        source=source,
        confidence=confidence,
        confidence_level=confidence_level(confidence),
        key=bool(key if key is not None else name in KEY_PARAMETERS),
        confirmed=confirmed,
    )
    data.parameters.append(param)
    return param


# ---------- 单位识别 ----------
UNIT_PATTERNS = [
    (re.compile(r"\b(kN.m|kN-m|KN/M)\b", re.I), "kN·m", 0.95),
    (re.compile(r"\b(kN|KN)\b"), "kN", 0.95),
    (re.compile(r"\b(N/mm2|MPa|N/mm2)\b", re.I), "MPa", 0.95),
    (re.compile(r"\b(mm|MM)\b"), "mm", 0.95),
    (re.compile(r"\b(cm)\b", re.I), "cm", 0.9),
    (re.compile(r"\b(m|meter|meters)\b", re.I), "m", 0.8),
    (re.compile(r"\b(kg/m3)\b", re.I), "kg/m3", 0.9),
]

LENGTH_TO_M = {"m": 1.0, "mm": 0.001, "cm": 0.01}
FORCE_TO_N = {"kN": 1000.0, "N": 1.0}
STRESS_TO_PA = {"MPa": 1e6, "kPa": 1e3, "Pa": 1.0}


def to_si(value: float, unit: str) -> float | None:
    """把数值换算为 SI 基准单位。"""
    if unit in LENGTH_TO_M:
        return float(value) * LENGTH_TO_M[unit]
    if unit in FORCE_TO_N:
        return float(value) * FORCE_TO_N[unit]
    if unit in STRESS_TO_PA:
        return float(value) * STRESS_TO_PA[unit]
    return None


def recognize_units(text: str, source: SourceRef, data: ParsedEngineeringData) -> None:
    """从文本识别单位制。"""
    found: dict[str, float] = {}
    for pattern, unit, conf in UNIT_PATTERNS:
        for match in pattern.finditer(text):
            found[unit] = max(found.get(unit, 0.0), conf)
            break
    for unit, conf in found.items():
        add_parameter(data, f"unit_{unit}", unit, "unit", source, conf, unit=unit, key=False)


# ---------- 材料识别 ----------
MATERIAL_PATTERNS = [
    (re.compile(r"\b(Q235B?|Q345B?|Q355B?)\b", re.I), "steel", 0.9),
    (re.compile(r"\b(C[0-9]{2,3})\b", re.I), "concrete", 0.85),
    (re.compile(r"HRB400|HRB500|HPB300", re.I), "rebar", 0.9),
]


def recognize_materials(text: str, source: SourceRef, data: ParsedEngineeringData) -> None:
    """识别材料牌号。"""
    for pattern, kind, conf in MATERIAL_PATTERNS:
        for m in pattern.finditer(text):
            grade = m.group(1) if m.lastindex else m.group(0)
            add_parameter(data, "material_grade", grade.upper(), "material", source, conf)
            add_parameter(data, "material_type", kind, "material", source, conf)


# ---------- 截面识别 ----------
SECTION_PATTERNS = [
    (re.compile(r"\b(HN?s*[0-9]{3,4}x[0-9]{2,3})\b", re.I), "steel_H", 0.9),
    (re.compile(r"\b(Is?[0-9]{3,4})\b", re.I), "steel_I", 0.85),
    (re.compile(r"([0-9]{3,4})s*[xX]s*([0-9]{3,4})s*[xX]s*([0-9]{2,3})", re.I), "concrete_rect", 0.8),
]


def recognize_sections(text: str, source: SourceRef, data: ParsedEngineeringData) -> None:
    """识别截面规格与尺寸。"""
    for pattern, kind, conf in SECTION_PATTERNS:
        for m in pattern.finditer(text):
            label = m.group(0).strip()
            add_parameter(data, "section_label", label, "section", source, conf)
            add_parameter(data, "section_type", kind, "section", source, conf)
            if kind == "concrete_rect" and m.lastindex == 3:
                vals = [float(m.group(i)) for i in (1, 2, 3)]
                add_parameter(data, "section_width", vals[0], "section", source, conf, unit="mm", value_si=vals[0] / 1000)
                add_parameter(data, "section_depth", vals[1], "section", source, conf, unit="mm", value_si=vals[1] / 1000)


# ---------- 轴线与尺寸识别 ----------
AXIS_PATTERN = re.compile(r"(?:轴?线|axis)[:：]?\s*([A-Z1-9][A-Z0-9,\s/\-]*)", re.I)
DIM_PATTERN = re.compile(r"(?:跨度|层高|span|height)[:：]?\s*([0-9]+(?:\.[0-9]+)?)[ ]*(mm|m|cm)?", re.I)


def recognize_axes(text: str, source: SourceRef, data: ParsedEngineeringData) -> None:
    """识别结构轴线编号。"""
    for m in AXIS_PATTERN.finditer(text):
        axes = [a.strip() for a in re.split(r"[,s/]+", m.group(1)) if a.strip()]
        if axes:
            add_parameter(data, "axis_grid", axes, "axis", source, 0.85, key=True)


def recognize_dimensions(text: str, source: SourceRef, data: ParsedEngineeringData) -> None:
    """识别跨度/层高尺寸。"""
    for m in DIM_PATTERN.finditer(text):
        value = float(m.group(1))
        unit = (m.group(2) or "mm").lower()
        name = "span_length" if "跨" in m.group(0) or "span" in m.group(0).lower() else "story_height"
        add_parameter(data, name, value, "dimension", source, 0.8, unit=unit, value_si=to_si(value, unit), key=True)


def recognize_all(text: str, source: SourceRef, data: ParsedEngineeringData) -> None:
    """运行全部识别器。"""
    recognize_units(text, source, data)
    recognize_materials(text, source, data)
    recognize_sections(text, source, data)
    recognize_axes(text, source, data)
    recognize_dimensions(text, source, data)


# ---------- 冲突检测 ----------
def detect_conflicts(data: ParsedEngineeringData) -> None:
    """检测同名参数的取值冲突，写入 data.conflicts。"""
    groups: dict[str, list[RecognizedParameter]] = {}
    for p in data.parameters:
        groups.setdefault(p.name, []).append(p)
    for name, params in groups.items():
        distinct: dict[str, list[RecognizedParameter]] = {}
        for p in params:
            key = str(p.value_si if p.value_si is not None else p.value)
            distinct.setdefault(key, []).append(p)
        if len(distinct) > 1:
            values = []
            for key, group in distinct.items():
                for p in group:
                    values.append({
                        "value": p.value,
                        "value_si": p.value_si,
                        "source": p.source.describe(),
                        "confidence": p.confidence,
                    })
            data.conflicts.append(Conflict(name=name, values=values))


# ---------- 待确认清单与人工确认门禁 ----------
def build_pending_items(data: ParsedEngineeringData) -> None:
    """生成待确认参数清单。"""
    conflict_names = {c.name for c in data.conflicts if c.resolution == "unresolved"}
    for name in conflict_names:
        data.pending_items.append(PendingItem(name=name, reason="conflict"))
    for p in data.parameters:
        if p.key and not p.confirmed:
            data.pending_items.append(PendingItem(
                name=p.name, reason="key_unconfirmed", suggestion=p.value, source=p.source,
            ))
        elif p.confidence < 0.6 and not p.confirmed:
            data.pending_items.append(PendingItem(
                name=p.name, reason="low_confidence", suggestion=p.value, source=p.source,
            ))


def confirm_parameter(data: ParsedEngineeringData, name: str, value: Any, confirm: bool = True) -> bool:
    """人工确认参数。确认后更新值并关闭相关冲突。"""
    found = False
    for p in data.parameters:
        if p.name == name:
            found = True
            if confirm:
                p.value = value
                p.confirmed = True
                p.confidence = 1.0
                p.confidence_level = "high"
    if found and confirm:
        for c in data.conflicts:
            if c.name == name:
                c.resolution = "manual"
        data.pending_items = [i for i in data.pending_items if i.name != name]
    return found


def require_confirmation(data: ParsedEngineeringData, name: str) -> RecognizedParameter:
    """正式计算模型取参门禁：关键参数未确认则拒绝。"""
    candidates = [p for p in data.parameters if p.name == name and p.confirmed]
    if not candidates:
        raise PermissionError(
            f"关键参数 {name} 未经人工确认，不得进入正式计算模型"
        )
    if any(c.name == name and c.resolution == "unresolved" for c in data.conflicts):
        raise PermissionError(f"参数 {name} 存在未解决冲突，不得进入正式计算模型")
    return candidates[-1]
