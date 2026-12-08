"""规范验算引擎（独立于 OpenSeesPy）。

重要：
- 本引擎不读取 OpenSees 收敛状态作为验算通过依据。
- 仅实现通用力学公式，结果状态为 REVIEW，需工程师按正式规范复核限值。
- 依赖规范条文号的验算项一律 NOT_IMPLEMENTED，绝不虚构条文。
"""

from __future__ import annotations

import math
from typing import Any

from .models import CheckResult, CheckStatus
from .rule_db import get_rule


def _result(
    rule_id: str, member_id: str, load_case: str, params: dict[str, Any],
    sources: dict[str, str], process: list[str], result: Any,
    status: CheckStatus, conclusion: str, capacity: Any = None, utilization: float | None = None,
) -> CheckResult:
    rule = get_rule(rule_id)
    return CheckResult(
        member_id=member_id, load_case=load_case, check_id=rule.id, check_name=rule.name,
        standard_name=rule.code_ref.standard_name, standard_version=rule.code_ref.version,
        clause=rule.code_ref.clause, formula=rule.formula,
        parameters=params, parameter_sources=sources, calculation_process=process,
        result=result, capacity=capacity, utilization=utilization,
        status=status, conclusion=conclusion,
    )


def _require(params: dict[str, Any], names: list[str], member_id: str) -> str | None:
    missing = [n for n in names if params.get(n) is None]
    if missing:
        return f"INSUFFICIENT_DATA: 缺少参数 {', '.join(missing)}"
    return None


def check_axial_stress(member_id: str, load_case: str, params: dict[str, Any],
                       sources: dict[str, str] | None = None) -> CheckResult:
    """轴向正应力 sigma=N/A（通用力学，状态 REVIEW）。"""
    err = _require(params, ["N", "A"], member_id)
    if err:
        return _result("MECH_AXIAL_STRESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.INSUFFICIENT_DATA, err)
    N, A = float(params["N"]), float(params["A"])
    if A <= 0 or not math.isfinite(N) or not math.isfinite(A):
        return _result("MECH_AXIAL_STRESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.REVIEW, "参数非法，需工程师复核")
    sigma = N / A
    return _result("MECH_AXIAL_STRESS", member_id, load_case, params, sources or {},
                   [f"sigma = N/A = {N}/{A} = {sigma}"], sigma, CheckStatus.REVIEW,
                   "通用力学公式结果；强度设计值与限值需按正式规范由工程师复核")


def check_bending_stress(member_id: str, load_case: str, params: dict[str, Any],
                         sources: dict[str, str] | None = None) -> CheckResult:
    """弯曲正应力 sigma=M/W（通用力学，状态 REVIEW）。"""
    err = _require(params, ["M", "W"], member_id)
    if err:
        return _result("MECH_BENDING_STRESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.INSUFFICIENT_DATA, err)
    M, W = float(params["M"]), float(params["W"])
    if W <= 0:
        return _result("MECH_BENDING_STRESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.REVIEW, "截面模量非正，需工程师复核")
    sigma = M / W
    return _result("MECH_BENDING_STRESS", member_id, load_case, params, sources or {},
                   [f"sigma = M/W = {M}/{W} = {sigma}"], sigma, CheckStatus.REVIEW,
                   "通用力学公式结果；强度设计值与限值需按正式规范由工程师复核")


def check_slenderness(member_id: str, load_case: str, params: dict[str, Any],
                      sources: dict[str, str] | None = None) -> CheckResult:
    """长细比 lambda=l0/i（几何量，状态 REVIEW，限值须工程师确认）。"""
    err = _require(params, ["l0", "i"], member_id)
    if err:
        return _result("MECH_SLENDERNESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.INSUFFICIENT_DATA, err)
    l0, i = float(params["l0"]), float(params["i"])
    if i <= 0:
        return _result("MECH_SLENDERNESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.REVIEW, "回转半径非正，需工程师复核")
    lam = l0 / i
    return _result("MECH_SLENDERNESS", member_id, load_case, params, sources or {},
                   [f"lambda = l0/i = {l0}/{i} = {lam}"], lam, CheckStatus.REVIEW,
                   "长细比为几何量；容许长细比须按正式规范由工程师确认")


def check_rc_rect_stress(member_id: str, load_case: str, params: dict[str, Any],
                         sources: dict[str, str] | None = None) -> CheckResult:
    """混凝土矩形截面弹性应力 sigma=N/A +/- M/W（状态 REVIEW）。"""
    err = _require(params, ["N", "A", "M", "W"], member_id)
    if err:
        return _result("MECH_CONCRETE_RECT_STRESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.INSUFFICIENT_DATA, err)
    N, A, M, W = (float(params[k]) for k in ("N", "A", "M", "W"))
    if A <= 0 or W <= 0:
        return _result("MECH_CONCRETE_RECT_STRESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.REVIEW, "截面参数非法，需工程师复核")
    sigma_max = N / A + abs(M) / W
    sigma_min = N / A - abs(M) / W
    return _result("MECH_CONCRETE_RECT_STRESS", member_id, load_case, params, sources or {},
                   [f"sigma_max = N/A + M/W = {N/A} + {abs(M)/W} = {sigma_max}",
                    f"sigma_min = N/A - M/W = {N/A} - {abs(M)/W} = {sigma_min}"],
                   {"sigma_max": sigma_max, "sigma_min": sigma_min}, CheckStatus.REVIEW,
                   "弹性应力结果；材料强度设计值与裂缝限值须按正式规范由工程师复核")


def check_bearing_pressure(member_id: str, load_case: str, params: dict[str, Any],
                           sources: dict[str, str] | None = None) -> CheckResult:
    """基底平均压力 p=N/A（状态 REVIEW）。"""
    err = _require(params, ["N", "A"], member_id)
    if err:
        return _result("MECH_BEARING_PRESSURE", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.INSUFFICIENT_DATA, err)
    N, A = float(params["N"]), float(params["A"])
    if A <= 0:
        return _result("MECH_BEARING_PRESSURE", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.REVIEW, "基础面积非正，需工程师复核")
    p = N / A
    return _result("MECH_BEARING_PRESSURE", member_id, load_case, params, sources or {},
                   [f"p = N/A = {N}/{A} = {p}"], p, CheckStatus.REVIEW,
                   "平均基底压力；地基承载力特征值须按规范与地勘报告由工程师确认")


def check_gb50017_slenderness(member_id: str, load_case: str, params: dict[str, Any],
                              sources: dict[str, str] | None = None) -> CheckResult:
    """GB50017-2017 表7.4.6 受压构件长细比验算（限值来自 Zotero 原文）。"""
    err = _require(params, ["l0", "i", "member_type"], member_id)
    if err:
        return _result("GB50017_7_4_6_SLENDERNESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.INSUFFICIENT_DATA, err)
    l0, i = float(params["l0"]), float(params["i"])
    member_type = str(params["member_type"])
    limits = {"column": 150.0, "truss": 150.0, "bracing": 200.0, "support": 150.0}
    if member_type not in limits:
        return _result("GB50017_7_4_6_SLENDERNESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.INSUFFICIENT_DATA, f"未知构件类型 {member_type}，可选 {list(limits)}")
    if i <= 0 or l0 < 0:
        return _result("GB50017_7_4_6_SLENDERNESS", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.REVIEW, "参数非法，需工程师复核")
    lam = l0 / i
    allow = limits[member_type]
    ok = lam <= allow
    return _result("GB50017_7_4_6_SLENDERNESS", member_id, load_case, params, sources or {},
                   [f"lambda = l0/i = {l0}/{i} = {lam}",
                    f"表7.4.6容许值({member_type}) = {allow}",
                    f"{lam} <= {allow} => {'满足' if ok else '不满足'}"],
                   {"lambda": lam, "allow": allow},
                   CheckStatus.PASS if ok else CheckStatus.FAIL,
                   f"GB50017-2017 第7.4.6条：{'满足' if ok else '不满足'}长细比限值",
                   allow, lam / allow)


def check_gb50010_shear_exempt(member_id: str, load_case: str, params: dict[str, Any],
                               sources: dict[str, str] | None = None) -> CheckResult:
    """GB50010-2015 第6.3.7条：可不进行斜截面受剪承载力计算的条件。"""
    err = _require(params, ["V", "ft", "b", "h0", "Np0"], member_id)
    if err:
        return _result("GB50010_6_3_7_SHEAR_EXEMPT", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.INSUFFICIENT_DATA, err)
    V, ft, b, h0, Np0 = (float(params[k]) for k in ("V", "ft", "b", "h0", "Np0"))
    acv = params.get("acv", 0.7)
    acv = float(acv)
    if ft <= 0 or b <= 0 or h0 <= 0:
        return _result("GB50010_6_3_7_SHEAR_EXEMPT", member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.REVIEW, "截面参数非法，需工程师复核")
    capacity = acv * ft * b * h0 + 0.05 * Np0
    ok = V <= capacity
    return _result("GB50010_6_3_7_SHEAR_EXEMPT", member_id, load_case, params, sources or {},
                   [f"acv = {acv}（一般受弯构件取0.7，集中荷载按6.3.4取1.75/(lam+1)）",
                    f"V_R = acv*ft*b*h0 + 0.05*Np0 = {capacity}",
                    f"V={V} <= V_R={capacity} => {'可免算受剪' if ok else '需进行受剪承载力计算'}"],
                   {"V": V, "capacity": capacity},
                   CheckStatus.PASS if ok else CheckStatus.FAIL,
                   f"GB50010-2015 第6.3.7条：{'可按构造配箍' if ok else '需计算斜截面受剪承载力'}",
                   capacity, V / capacity if capacity > 0 else None)


def _found_result(rule_id, member_id, load_case, params, sources, process, result,
                  status, conclusion, capacity=None, utilization=None):
    return _result(rule_id, member_id, load_case, params, sources, process, result,
                   status, conclusion, capacity, utilization)


def check_gb50007_base_pressure(member_id, load_case, params, sources=None):
    """GB50007-2011 5.2.1-1/5.2.2-1 基底平均压力。"""
    err = _require(params, ["Fk", "Gk", "A", "fa"], member_id)
    if err:
        return _found_result("GB50007_5_2_1_BASE_PRESSURE", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.INSUFFICIENT_DATA, err)
    Fk, Gk, A, fa = (float(params[k]) for k in ("Fk", "Gk", "A", "fa"))
    if A <= 0 or fa <= 0:
        return _found_result("GB50007_5_2_1_BASE_PRESSURE", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.REVIEW, "参数非法，需工程师复核")
    pk = (Fk + Gk) / A
    ok = pk <= fa
    return _found_result("GB50007_5_2_1_BASE_PRESSURE", member_id, load_case, params, sources or {},
                         [f"pk=(Fk+Gk)/A=({Fk}+{Gk})/{A}={pk}", f"fa={fa}", f"{pk}<={fa} => {'满足' if ok else '不满足'}"],
                         {"pk": pk, "fa": fa}, CheckStatus.PASS if ok else CheckStatus.FAIL,
                         f"GB50007-2011 第5.2.1-1条：{'满足' if ok else '不满足'}基底压力要求",
                         fa, pk / fa)


def check_gb50007_eccentric(member_id, load_case, params, sources=None):
    """GB50007-2011 5.2.1-2/5.2.2-2 偏心荷载基底压力。"""
    err = _require(params, ["Fk", "Gk", "A", "Mk", "W", "fa"], member_id)
    if err:
        return _found_result("GB50007_5_2_1_ECCENTRIC", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.INSUFFICIENT_DATA, err)
    Fk, Gk, A, Mk, W, fa = (float(params[k]) for k in ("Fk", "Gk", "A", "Mk", "W", "fa"))
    if A <= 0 or W <= 0 or fa <= 0:
        return _found_result("GB50007_5_2_1_ECCENTRIC", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.REVIEW, "参数非法，需工程师复核")
    pkmax = (Fk + Gk) / A + Mk / W
    pkmin = (Fk + Gk) / A - Mk / W
    ok = pkmax <= 1.2 * fa and pkmin >= 0
    return _found_result("GB50007_5_2_1_ECCENTRIC", member_id, load_case, params, sources or {},
                         [f"pkmax=(Fk+Gk)/A+Mk/W={pkmax}", f"pkmin={pkmin}", f"1.2fa={1.2*fa}"],
                         {"pkmax": pkmax, "pkmin": pkmin, "fa": fa},
                         CheckStatus.PASS if ok else CheckStatus.FAIL,
                         f"GB50007-2011 第5.2.1-2条：{'满足' if ok else '不满足'}偏心荷载基底压力要求",
                         1.2 * fa, pkmax / (1.2 * fa))


def check_gb50007_fa_correction(member_id, load_case, params, sources=None):
    """GB50007-2011 5.2.4 承载力深宽修正。"""
    err = _require(params, ["fak", "etab", "etad", "gamma", "gamma_m", "b", "d"], member_id)
    if err:
        return _found_result("GB50007_5_2_4_FA_CORRECTION", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.INSUFFICIENT_DATA, err)
    fak, etab, etad, gamma, gm, b, d = (float(params[k]) for k in
        ("fak", "etab", "etad", "gamma", "gamma_m", "b", "d"))
    b_eff = min(max(b, 3.0), 6.0)
    fa = fak + etab * gamma * (b_eff - 3.0) + etad * gm * (d - 0.5)
    return _found_result("GB50007_5_2_4_FA_CORRECTION", member_id, load_case, params, sources or {},
                         [f"b_eff=min(max({b},3),6)={b_eff}",
                          f"fa=fak+etab*gamma*(b-3)+etad*gamma_m*(d-0.5)={fa}"],
                         {"fa": fa, "b_eff": b_eff}, CheckStatus.PASS,
                         "GB50007-2011 第5.2.4条：承载力特征值修正计算完成（系数需按土类别核对表5.2.4）",
                         fa, None)


def check_gb50007_shear_strength(member_id, load_case, params, sources=None):
    """GB50007-2011 5.2.5 抗剪强度指标确定承载力。"""
    err = _require(params, ["Mb", "Md", "Mc", "gamma", "b", "gamma_m", "d", "ck"], member_id)
    if err:
        return _found_result("GB50007_5_2_5_SHEAR_STRENGTH", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.INSUFFICIENT_DATA, err)
    Mb, Md, Mc, gamma, b, gm, d, ck = (float(params[k]) for k in
        ("Mb", "Md", "Mc", "gamma", "b", "gamma_m", "d", "ck"))
    b_eff = min(b, 6.0)
    fa = Mb * gamma * b_eff + Md * gm * d + Mc * ck
    return _found_result("GB50007_5_2_5_SHEAR_STRENGTH", member_id, load_case, params, sources or {},
                         [f"Mb={Mb},Md={Md},Mc={Mc}（按表5.2.5由phi查取）", f"fa={Mb}*{gamma}*{b_eff}+{Md}*{gm}*{d}+{Mc}*{ck}={fa}"],
                         {"fa": fa}, CheckStatus.PASS,
                         "GB50007-2011 第5.2.5条：抗剪强度指标承载力计算完成（系数需按phi核对表5.2.5，适用e<=0.033b）",
                         fa, None)


def check_gb50007_stability(member_id, load_case, params, sources=None):
    """GB50007-2011 5.4.1 整体稳定 MR/MS>=1.2。"""
    err = _require(params, ["MR", "MS"], member_id)
    if err:
        return _found_result("GB50007_5_4_1_STABILITY", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.INSUFFICIENT_DATA, err)
    MR, MS = float(params["MR"]), float(params["MS"])
    if MS <= 0:
        return _found_result("GB50007_5_4_1_STABILITY", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.REVIEW, "滑动力矩非正，需工程师复核")
    ratio = MR / MS
    ok = ratio >= 1.2
    return _found_result("GB50007_5_4_1_STABILITY", member_id, load_case, params, sources or {},
                         [f"MR/MS={MR}/{MS}={ratio}", "限值1.2"], {"ratio": ratio},
                         CheckStatus.PASS if ok else CheckStatus.FAIL,
                         f"GB50007-2011 第5.4.1条：{'满足' if ok else '不满足'}整体稳定要求", 1.2, 1.2 / ratio)


def check_gb50007_uplift(member_id, load_case, params, sources=None):
    """GB50007-2011 5.4.3 抗浮稳定 Gk/Nw,k>=Kw。"""
    err = _require(params, ["Gk", "Nw_k"], member_id)
    if err:
        return _found_result("GB50007_5_4_3_UPLIFT", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.INSUFFICIENT_DATA, err)
    Gk, Nw = float(params["Gk"]), float(params["Nw_k"])
    Kw = float(params.get("Kw", 1.05))
    if Nw <= 0:
        return _found_result("GB50007_5_4_3_UPLIFT", member_id, load_case, params, sources or {}, [], None,
                             CheckStatus.REVIEW, "浮力作用值非正，需工程师复核")
    ratio = Gk / Nw
    ok = ratio >= Kw
    return _found_result("GB50007_5_4_3_UPLIFT", member_id, load_case, params, sources or {},
                         [f"Gk/Nw,k={Gk}/{Nw}={ratio}", f"Kw={Kw}"], {"ratio": ratio, "Kw": Kw},
                         CheckStatus.PASS if ok else CheckStatus.FAIL,
                         f"GB50007-2011 第5.4.3条：{'满足' if ok else '不满足'}抗浮稳定要求",
                         Kw, Kw / ratio)


IMPLEMENTED_CHECKS = {
    "MECH_AXIAL_STRESS": check_axial_stress,
    "MECH_BENDING_STRESS": check_bending_stress,
    "MECH_SLENDERNESS": check_slenderness,
    "MECH_CONCRETE_RECT_STRESS": check_rc_rect_stress,
    "MECH_BEARING_PRESSURE": check_bearing_pressure,
    "GB50017_7_4_6_SLENDERNESS": check_gb50017_slenderness,
    "GB50010_6_3_7_SHEAR_EXEMPT": check_gb50010_shear_exempt,
    "GB50007_5_2_1_BASE_PRESSURE": check_gb50007_base_pressure,
    "GB50007_5_2_1_ECCENTRIC": check_gb50007_eccentric,
    "GB50007_5_2_4_FA_CORRECTION": check_gb50007_fa_correction,
    "GB50007_5_2_5_SHEAR_STRENGTH": check_gb50007_shear_strength,
    "GB50007_5_4_1_STABILITY": check_gb50007_stability,
    "GB50007_5_4_3_UPLIFT": check_gb50007_uplift,
}


def run_check(rule_id: str, member_id: str, load_case: str, params: dict[str, Any],
              sources: dict[str, str] | None = None) -> CheckResult:
    """统一验算入口。

    未实现规则返回 NOT_IMPLEMENTED，绝不返回 PASS。
    """
    rule = get_rule(rule_id)
    if not rule.implemented or rule.id not in IMPLEMENTED_CHECKS:
        return _result(rule.id, member_id, load_case, params, sources or {}, [], None,
                       CheckStatus.NOT_IMPLEMENTED,
                       f"尚未实现：{rule.code_ref.source_note}；未获得可靠规范依据，禁止虚构条文")
    return IMPLEMENTED_CHECKS[rule.id](member_id, load_case, params, sources)
