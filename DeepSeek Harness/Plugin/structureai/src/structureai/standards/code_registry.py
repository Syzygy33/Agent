"""规范版本管理。

版本、状态、替代关系来自联网核实的权威来源（中国标准在线服务网 spc.org.cn、
国标电子书库 ebook.chinabuilding.com.cn、国家数字标准馆 ndls.org.cn）。
条文内容/公式系数仍需可靠原文与人工复核，不因版本核实而改变 rule_db 的 NOT_IMPLEMENTED 状态。
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict

from .models import SourceStatus


class CodeEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str
    name: str
    version: str
    status: str
    effective_date: str | None = None
    replaces: str | None = None
    replaced_by: str | None = None
    source_url: str = ""
    source_status: SourceStatus = SourceStatus.PENDING
    note: str = ""


KNOWN_CODES: dict[str, CodeEntry] = {
    "GB50017": CodeEntry(
        code="GB50017", name="钢结构设计标准", version="GB 50017-2017",
        status="现行", effective_date="2018-07-01", replaces="GB 50017-2003",
        source_url="https://www.spc.org.cn/online/491ac52faa40a5721abbd8a3acc794ae.html",
        source_status=SourceStatus.VERIFIED,
        note="版本与状态已核实；条文/公式系数待人工复核；Zotero 有 PDF 全文索引(前100/534页)",
    ),
    "GB50010": CodeEntry(
        code="GB50010", name="混凝土结构设计标准", version="GB/T 50010-2010 (2024年版)",
        status="现行", effective_date="2024-08-01", replaces="GB 50010-2010(2015年版)",
        source_url="https://www.spc.org.cn/basicsearch?text=GB+50010",
        source_status=SourceStatus.VERIFIED,
        note="2024版为现行推荐性标准(GB/T)；旧版GB50010-2010(2015年版)在中国标准在线服务网仍标注现行，适用版本需工程师确认",
    ),
    "GB50010_2015": CodeEntry(
        code="GB50010_2015", name="混凝土结构设计规范", version="GB 50010-2010 (2015年版)",
        status="并存/待确认", effective_date="2015-09-22",
        source_url="https://www.spc.org.cn/basicsearch?text=GB+50010",
        source_status=SourceStatus.VERIFIED,
        note="与2024版并存状态需工程师按项目时间确认；Zotero 有 PDF 全文索引(前100/441页)",
    ),
    "GB50007": CodeEntry(
        code="GB50007", name="建筑地基基础设计规范", version="GB 50007-2011",
        status="现行", effective_date="2011-07-26",
        source_url="https://www.ndls.org.cn/standard/index?draftman=%e6%ad%a6%e5%a8%81",
        source_status=SourceStatus.VERIFIED,
        note="另有强制性通用规范 GB 55003-2021 需同时满足；Zotero PDF 全文无索引，条文待获取",
    ),
    "GB55003": CodeEntry(
        code="GB55003", name="建筑与市政地基基础通用规范", version="GB 55003-2021",
        status="现行（强制性）",
        source_url="http://ebook.chinabuilding.com.cn/zbooklib/conciseCatalogueList?SiteID=1&sublibID=2259&currentSublibInnerCode=00300001000100010010",
        source_status=SourceStatus.VERIFIED,
        note="强制性通用规范，条文必须严格执行；条文内容待获取",
    ),
    "GB50011": CodeEntry(
        code="GB50011", name="建筑抗震设计规范", version="GB 50011-2010 (2016年版)",
        status="现行", source_url="https://www.spc.org.cn/",
        source_status=SourceStatus.PENDING,
        note="另有强制性通用规范 GB 55002-2021 需同时满足；Zotero 有 PDF 全文索引(前100/526页)",
    ),
    "GB55002": CodeEntry(
        code="GB55002", name="建筑与市政工程抗震通用规范", version="GB 55002-2021",
        status="现行（强制性）", source_status=SourceStatus.PENDING,
        note="强制性通用规范，条文必须严格执行；条文内容待获取",
    ),
}


def get_code(code: str) -> CodeEntry:
    if code not in KNOWN_CODES:
        raise KeyError(f"未知规范代码: {code}")
    return KNOWN_CODES[code]


def list_codes() -> list[CodeEntry]:
    return list(KNOWN_CODES.values())
