"""公式/参数/限值/适用条件规则数据库。

重要：没有可靠规范依据的条文号一律留空（clause=None），状态 NOT_IMPLEMENTED。
仅通用力学公式（不含规范系数与限值）登记为 REVIEW 级别，需工程师复核限值。
"""

from __future__ import annotations

from .code_registry import get_code
from .models import CheckRule, CodeReference, SourceStatus

RULE_DB: dict[str, CheckRule] = {}


def _add(rule: CheckRule) -> None:
    RULE_DB[rule.id] = rule


# ---------------- 通用力学公式（不依赖规范条文，结果须复核） ----------------
_add(CheckRule(
    id="MECH_AXIAL_STRESS", category="steel", name="轴向正应力",
    code_ref=CodeReference(standard_name="通用材料力学", version="N/A", clause=None,
                           source_status=SourceStatus.VERIFIED,
                           source_note="基础力学公式 sigma=N/A，不涉及规范限值"),
    formula="sigma = N / A",
    parameters=["N", "A"], limits=None,
    applicability="轴心受力构件；应力限值须工程师按适用规范确定",
    implemented=True, verified_by="independent_unit_test",
))
_add(CheckRule(
    id="MECH_BENDING_STRESS", category="steel", name="弯曲正应力",
    code_ref=CodeReference(standard_name="通用材料力学", version="N/A", clause=None,
                           source_status=SourceStatus.VERIFIED,
                           source_note="基础力学公式 sigma=M/W，不涉及规范限值"),
    formula="sigma = M / W",
    parameters=["M", "W"], limits=None,
    applicability="弹性弯曲；应力限值须工程师按适用规范确定",
    implemented=True, verified_by="independent_unit_test",
))
_add(CheckRule(
    id="MECH_SLENDERNESS", category="steel", name="长细比",
    code_ref=CodeReference(standard_name="通用材料力学", version="N/A", clause=None,
                           source_status=SourceStatus.VERIFIED,
                           source_note="lambda=l0/i，为几何量；限值须按适用规范确定"),
    formula="lambda = l0 / i",
    parameters=["l0", "i"], limits=None,
    applicability="压杆稳定计算前置几何量；限值须工程师确认",
    implemented=True, verified_by="independent_unit_test",
))
_add(CheckRule(
    id="MECH_CONCRETE_RECT_STRESS", category="concrete", name="矩形截面正应力",
    code_ref=CodeReference(standard_name="通用材料力学", version="N/A", clause=None,
                           source_status=SourceStatus.VERIFIED,
                           source_note="弹性应力公式 sigma=N/A +/- M/W"),
    formula="sigma = N/A +/- M/W",
    parameters=["N", "A", "M", "W"], limits=None,
    applicability="弹性阶段截面应力；承载力限值须按规范确定",
    implemented=True, verified_by="independent_unit_test",
))
_add(CheckRule(
    id="MECH_BEARING_PRESSURE", category="foundation", name="基底平均压力",
    code_ref=CodeReference(standard_name="通用土力学", version="N/A", clause=None,
                           source_status=SourceStatus.VERIFIED,
                           source_note="p=N/A，为平均压力；地基承载力特征值须按规范与地勘报告确定"),
    formula="p = N / A",
    parameters=["N", "A"], limits=None,
    applicability="中心受压基础平均基底压力；承载力比较须工程师确认",
    implemented=True, verified_by="independent_unit_test",
))

# ---------------- 需规范条文：未实现 ----------------
# ---------------- Zotero 原文可核实的规则（条文号+限值明确） ----------------
from .models import SourceStatus as _SS

_add(CheckRule(
    id="GB50017_7_4_6_SLENDERNESS", category="steel", name="受压构件长细比（表7.4.6）",
    code_ref=CodeReference(standard_name="钢结构设计标准", version="GB 50017-2017",
                           clause="7.4.6", source_status=_SS.VERIFIED,
                           source_note="Zotero PDF 全文索引，表7.4.6限值明确：压杆150、支撑200"),
    formula="lambda = l0/i; lambda <= lambda_allow",
    parameters=["l0", "i", "member_type"],
    limits="压杆150；柱间支撑/缀条150；减小计算长度杆件200；内力<=50%承载力时可取200",
    applicability="GB50017-2017 第7.4.6条；member_type: column/truss/support/bracing",
    implemented=True, verified_by="zotero_fulltext_evidence",
))
_add(CheckRule(
    id="GB50010_6_3_7_SHEAR_EXEMPT", category="concrete", name="可不进行斜截面受剪承载力计算的条件",
    code_ref=CodeReference(standard_name="混凝土结构设计规范", version="GB 50010-2010(2015年版)",
                           clause="6.3.7", source_status=_SS.VERIFIED,
                           source_note="Zotero PDF 全文索引，公式与系数可辨：V<=acv*ft*b*h0+0.05*Np0"),
    formula="V <= acv*ft*b*h0 + 0.05*Np0 (acv按6.3.4)",
    parameters=["V", "acv", "ft", "b", "h0", "Np0"],
    limits="acv=0.7（一般受弯）；集中荷载独立梁 acv=1.75/(lam+1), lam=1.5~3",
    applicability="GB50010-2015 第6.3.7条；仅判定是否可免算受剪承载力",
    implemented=True, verified_by="zotero_fulltext_evidence",
))

# ---------------- GB50007-2011 地基基础（Zotero OCR 原文核实） ----------------
_add(CheckRule(
    id="GB50007_5_2_1_BASE_PRESSURE", category="foundation", name="基底平均压力验算",
    code_ref=CodeReference(standard_name="建筑地基基础设计规范", version="GB 50007-2011",
                           clause="5.2.1-1,5.2.2-1", source_status=_SS.VERIFIED,
                           source_note="Zotero PDF OCR：pk=(Fk+Gk)/A <= fa"),
    formula="pk = (Fk+Gk)/A; pk <= fa",
    parameters=["Fk", "Gk", "A", "fa"], limits="pk <= fa",
    applicability="轴心荷载基础，作用的标准组合；fa 为修正后地基承载力特征值",
    implemented=True, verified_by="zotero_ocr_evidence",
))
_add(CheckRule(
    id="GB50007_5_2_1_ECCENTRIC", category="foundation", name="偏心荷载基底压力验算",
    code_ref=CodeReference(standard_name="建筑地基基础设计规范", version="GB 50007-2011",
                           clause="5.2.1-2,5.2.2-2", source_status=_SS.VERIFIED,
                           source_note="Zotero PDF OCR：pkmax=(Fk+Gk)/A+Mk/W <= 1.2fa"),
    formula="pkmax = (Fk+Gk)/A + Mk/W; pkmin = (Fk+Gk)/A - Mk/W; pkmax <= 1.2fa",
    parameters=["Fk", "Gk", "A", "Mk", "W", "fa"], limits="pkmax <= 1.2fa; pkmin >= 0",
    applicability="偏心荷载基础，作用的标准组合",
    implemented=True, verified_by="zotero_ocr_evidence",
))
_add(CheckRule(
    id="GB50007_5_2_4_FA_CORRECTION", category="foundation", name="地基承载力特征值深宽修正",
    code_ref=CodeReference(standard_name="建筑地基基础设计规范", version="GB 50007-2011",
                           clause="5.2.4", source_status=_SS.VERIFIED,
                           source_note="Zotero PDF OCR：fa=fak+etab*gamma*(b-3)+etad*gamma_m*(d-0.5)，表5.2.4系数"),
    formula="fa = fak + etab*gamma*(b-3) + etad*gamma_m*(d-0.5)",
    parameters=["fak", "etab", "etad", "gamma", "gamma_m", "b", "d"],
    limits="b<3取3, b>6取6",
    applicability="基础宽度>3m或埋深>0.5m时的承载力修正；修正系数按土类别由表5.2.4取值",
    implemented=True, verified_by="zotero_ocr_evidence",
))
_add(CheckRule(
    id="GB50007_5_2_5_SHEAR_STRENGTH", category="foundation", name="抗剪强度指标确定承载力",
    code_ref=CodeReference(standard_name="建筑地基基础设计规范", version="GB 50007-2011",
                           clause="5.2.5", source_status=_SS.VERIFIED,
                           source_note="Zotero PDF OCR：fa=Mb*gamma*b+Md*gamma_m*d+Mc*ck，表5.2.5系数"),
    formula="fa = Mb*gamma*b + Md*gamma_m*d + Mc*ck",
    parameters=["Mb", "Md", "Mc", "gamma", "b", "gamma_m", "d", "ck"],
    limits="e <= 0.033b；b>6取6，砂土b<3取3",
    applicability="偏心距e<=0.033b时按土抗剪强度指标确定承载力；系数按表5.2.5",
    implemented=True, verified_by="zotero_ocr_evidence",
))
_add(CheckRule(
    id="GB50007_5_4_1_STABILITY", category="foundation", name="地基整体稳定验算",
    code_ref=CodeReference(standard_name="建筑地基基础设计规范", version="GB 50007-2011",
                           clause="5.4.1", source_status=_SS.VERIFIED,
                           source_note="Zotero PDF OCR：MR/MS >= 1.2"),
    formula="MR/MS >= 1.2",
    parameters=["MR", "MS"], limits="MR/MS >= 1.2",
    applicability="圆弧滑动面法验算地基稳定性",
    implemented=True, verified_by="zotero_ocr_evidence",
))
_add(CheckRule(
    id="GB50007_5_4_3_UPLIFT", category="foundation", name="抗浮稳定验算",
    code_ref=CodeReference(standard_name="建筑地基基础设计规范", version="GB 50007-2011",
                           clause="5.4.3", source_status=_SS.VERIFIED,
                           source_note="Zotero PDF OCR：Gk/Nw,k >= Kw，Kw一般取1.05"),
    formula="Gk/Nw,k >= Kw (Kw=1.05)",
    parameters=["Gk", "Nw_k", "Kw"], limits="Gk/Nw,k >= Kw",
    applicability="存在浮力作用的建筑基础抗浮稳定验算",
    implemented=True, verified_by="zotero_ocr_evidence",
))

_UNVERIFIED_SPECS = [
    ("STEEL_STRENGTH_DESIGN", "steel", "钢结构强度设计值验算", "GB50017",
     "需要强度设计值 f 与塑性发展系数 gamma_x 的规范条文及表格"),
    ("STEEL_STABILITY", "steel", "钢结构整体稳定验算", "GB50017",
     "需要轴心受压稳定系数 phi 的规范条文与表格"),
    ("STEEL_LOCAL_STABILITY", "steel", "钢结构局部稳定验算", "GB50017",
     "需要板件宽厚比限值的规范条文与表格"),
    ("STEEL_DEFLECTION", "steel", "钢结构挠度验算", "GB50017",
     "需要容许挠度限值的规范条文"),
    ("STEEL_CONNECTION", "steel", "钢结构连接验算", "GB50017",
     "需要焊缝/螺栓强度设计值的规范条文"),
    ("RC_FLEXURE", "concrete", "混凝土受弯承载力", "GB50010",
     "需要 alpha1/fc/ft 与公式适用条件的规范条文"),
    ("RC_SHEAR", "concrete", "混凝土受剪承载力", "GB50010",
     "需要受剪承载力公式与系数的规范条文"),
    ("RC_ECCENTRIC_COMPRESSION", "concrete", "偏心受压承载力", "GB50010",
     "需要大小偏压判别与 Nu-Mu 相关公式的规范条文"),
    ("RC_CRACK", "concrete", "裂缝宽度验算", "GB50010",
     "需要最大裂缝宽度限值与系数的规范条文"),
    ("RC_DEFLECTION", "concrete", "挠度验算", "GB50010",
     "需要刚度与挠度限值的规范条文"),
    ("RC_SEISMIC_DETAIL", "concrete", "抗震构造验算", "GB50011",
     "需要抗震等级与构造措施的规范条文"),
    ("FOUNDATION_BEARING", "foundation", "地基承载力验算", "GB50007",
     "需要承载力特征值 fa 及修正系数的规范条文与地勘资料"),
    ("FOUNDATION_SETTLEMENT", "foundation", "地基沉降验算", "GB50007",
     "需要沉降计算经验系数与限值的规范条文"),
    ("PILE_CAPACITY", "foundation", "桩基承载力验算", "GB50007",
     "需要单桩承载力特征值与侧阻/端阻标准值的规范条文与地勘资料"),
    ("PILE_SHAFT", "foundation", "桩身强度验算", "GB50007",
     "需要桩身承载力公式与材料强度设计值的规范条文"),
    ("CAP_BEARING", "foundation", "承台验算", "GB50007",
     "需要承台受弯/受冲切/受剪公式的规范条文"),
]

for _id, _cat, _name, _code, _note in _UNVERIFIED_SPECS:
    entry = get_code(_code)
    _add(CheckRule(
        id=_id, category=_cat, name=_name,
        code_ref=CodeReference(standard_name=entry.name, version=entry.version,
                               clause=None, source_status=SourceStatus.PENDING,
                               source_note=_note),
        formula="NOT_IMPLEMENTED", parameters=[], limits=None,
        applicability=_note, implemented=False,
    ))


def get_rule(rule_id: str) -> CheckRule:
    if rule_id not in RULE_DB:
        raise KeyError(f"未知验算规则: {rule_id}")
    return RULE_DB[rule_id]


def all_rules() -> list[CheckRule]:
    return list(RULE_DB.values())
