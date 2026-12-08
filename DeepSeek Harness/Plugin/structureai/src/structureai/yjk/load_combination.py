"""三类荷载组合生成器（YJK 风格）。

标准组合：地基承载力；基本组合：构件截面设计；准永久组合：沉降。
对细分工况（活载不利布置、地震多方向/偏心）循环参与组合。
"""

from __future__ import annotations

from itertools import product
from typing import Any

from ..errors import ValidationError
from .schema_yjk import CombinationRule, CombinationSet, LoadSubcase


def generate_combinations(
    subcases: list[LoadSubcase],
    rules: CombinationSet | None = None,
) -> dict[str, dict[str, float]]:
    """生成组合字典：组合名 -> {工况名: 系数}。

    若未给定 rules，则使用 YJK 默认三类组合骨架；活载细分与地震细分
    通过 subcases 循环进入每个组合。
    """
    if not subcases:
        raise ValidationError("缺少荷载细分工况，无法生成组合")
    names = [s.name for s in subcases]
    if len(names) != len(set(names)):
        raise ValidationError("荷载细分工况名称重复")

    if rules is None:
        rules = CombinationSet(project_name="default", rules=[
            CombinationRule(name="STD_DEFAULT", combo_type="standard",
                            coefficients={"dead": 1.0, "live": 1.0, "wind": 1.0, "seismic": 1.0}),
            CombinationRule(name="FUND_DEFAULT", combo_type="fundamental",
                            coefficients={"dead": 1.2, "live": 1.4, "wind": 1.4, "seismic": 1.3}),
            CombinationRule(name="QUASI_DEFAULT", combo_type="quasi_permanent",
                            coefficients={"dead": 1.0, "live": 0.5}),
        ])
    out: dict[str, dict[str, float]] = {}
    for rule in rules.rules:
        # 对每类细分，凡 base_category 在规则系数表中，都参与组合
        for sub in subcases:
            coef = rule.coefficients.get(sub.base_category)
            if coef is None:
                continue
            key = f"{rule.name}::{sub.name}"
            out[key] = {sub.name: round(coef * sub.factor, 6)}
        # 同时输出该规则下所有细分同时出现的组合（YJK 对每种细分循环组合）
        combined: dict[str, float] = {}
        for sub in subcases:
            coef = rule.coefficients.get(sub.base_category)
            if coef is not None:
                combined[sub.name] = round(coef * sub.factor, 6)
        if combined:
            out[f"{rule.name}::ALL"] = combined
    return out


def scale_results(results: dict[str, dict[str, Any]], combos: dict[str, dict[str, float]]) -> dict[str, dict[str, float]]:
    """把已有单工况结果按组合系数线性叠加。

    results: {工况名: {分量名: 数值}}，如 {'DL': {'M': 45.0, 'N': 120.0}}
    返回: {组合名: {分量名: 叠加值}}
    """
    out: dict[str, dict[str, float]] = {}
    for cname, coefs in combos.items():
        acc: dict[str, float] = {}
        for case, coef in coefs.items():
            if case not in results:
                continue
            for comp, val in results[case].items():
                acc[comp] = acc.get(comp, 0.0) + coef * float(val)
        if acc:
            out[cname] = {k: round(v, 6) for k, v in acc.items()}
    return out


def foundation_combination_use() -> dict[str, str]:
    """返回三类组合在基础设计中的用途（YJK-F 手册）。"""
    return {
        "standard": "地基承载力验算（含基础自重与覆土重）",
        "fundamental": "基础构件截面设计",
        "quasi_permanent": "沉降计算",
    }
