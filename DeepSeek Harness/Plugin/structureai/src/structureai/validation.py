"""结构数据校验模块。

所有校验在求解前完成，避免把不完整模型交给 OpenSees。
"""

from __future__ import annotations

from collections import Counter

from .errors import DuplicateNodeError, ParameterMissingError, ValidationError
from .schema import LoadCase, StructuralModel


def validate_model(model: StructuralModel) -> list[str]:
    """完整校验结构模型，返回警告列表；发现错误时抛异常。

    Args:
        model: 待校验模型。

    Returns:
        警告信息列表（不阻断计算的问题）。

    Raises:
        DuplicateNodeError: 节点编号或坐标重复。
        ParameterMissingError: 缺少模型、材料、截面或荷载。
        ValidationError: 其他一致性错误。
    """
    warnings: list[str] = []
    if not model.nodes:
        raise ParameterMissingError("nodes", model.name)
    if not model.elements:
        raise ParameterMissingError("elements", model.name)
    if not model.materials:
        raise ParameterMissingError("materials", model.name)
    if not model.sections:
        raise ParameterMissingError("sections", model.name)

    node_ids = [n.id for n in model.nodes]
    id_counts = Counter(node_ids)
    dup_ids = [i for i, count in id_counts.items() if count > 1]
    if dup_ids:
        raise DuplicateNodeError(dup_ids[0], "节点编号重复")

    coords = [(round(n.x, 9), round(n.y, 9), round(n.z, 9)) for n in model.nodes]
    dupes = [c for c, count in Counter(coords).items() if count > 1]
    if dupes:
        raise DuplicateNodeError(str(dupes[0]), "节点坐标重复")

    if not model.load_cases:
        warnings.append("模型未定义任何荷载工况")
    for lc in model.load_cases:
        _validate_load_case(lc, {n.id for n in model.nodes})

    for e in model.elements:
        mat = next((m for m in model.materials if m.id == e.material_id), None)
        sec = next((s for s in model.sections if s.id == e.section_id), None)
        if mat is None or sec is None:
            raise ValidationError(f"单元 {e.id} 引用了不存在的材料或截面")
        if mat.elastic_modulus <= 0 or sec.area <= 0:
            raise ValidationError(f"单元 {e.id} 的材料或截面参数非正")

    return warnings


def _validate_load_case(load_case: LoadCase, node_ids: set[int]) -> None:
    """校验单个荷载工况的引用完整性。"""
    for nid in load_case.nodal_loads:
        if nid not in node_ids:
            raise ValidationError(f"荷载工况 {load_case.name} 引用了不存在的节点 {nid}")
