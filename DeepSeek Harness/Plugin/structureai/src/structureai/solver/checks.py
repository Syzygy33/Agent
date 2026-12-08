"""求解前模型检查。

检查：重复节点、悬空节点、零长度构件、未约束自由度、单位一致性、质量/刚度可用性。
发现问题立即抛出明确异常，不自动修改模型。
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from ..errors import StructureAIError, ValidationError
from ..schema import StructuralModel


class ModelCheckError(StructureAIError):
    """模型检查失败。"""


@dataclass
class CheckReport:
    """检查报告。"""

    ok: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def raise_if_failed(self) -> None:
        if not self.ok:
            raise ModelCheckError("; ".join(self.errors))


def check_model(model: StructuralModel, ndof: int = 3) -> CheckReport:
    """执行全部求解前检查。

    Args:
        model: 统一数据模型。
        ndof: 每节点自由度数（2D=3: ux,uy,rz；3D=6）。
    """
    errors: list[str] = []
    warnings: list[str] = []

    # 单位体系
    if model.units != "SI":
        errors.append(f"单位体系必须为 SI，实际为 {model.units}")

    # 重复节点
    ids = [n.id for n in model.nodes]
    if len(ids) != len(set(ids)):
        errors.append("存在重复节点编号")

    # 悬空节点/零长度构件
    node_map = {n.id: n for n in model.nodes}
    for e in model.elements:
        if e.node_i not in node_map or e.node_j not in node_map:
            errors.append(f"单元 {e.id} 引用不存在节点")
            continue
        ni, nj = node_map[e.node_i], node_map[e.node_j]
        dist = math.sqrt((ni.x - nj.x) ** 2 + (ni.y - nj.y) ** 2 + (ni.z - nj.z) ** 2)
        if dist <= 1e-12:
            errors.append(f"单元 {e.id} 为零长度构件")

    # 节点坐标有限性
    for n in model.nodes:
        for coord in (n.x, n.y, n.z):
            if not math.isfinite(coord):
                errors.append(f"节点 {n.id} 坐标非有限")

    # 未约束自由度（整体刚度奇异检查的简化判据）
    fixed = set()
    for bc in model.boundary_conditions:
        for dof, is_fixed in bc.restraints.items():
            if is_fixed:
                fixed.add((bc.node_id, dof))
    if not fixed:
        errors.append("模型没有任何约束自由度，刚度矩阵奇异")
    else:
        for n in model.nodes:
            node_fixed = {d for nid, d in fixed if nid == n.id}
            if not node_fixed:
                warnings.append(f"节点 {n.id} 无任何约束")

    # 材料与截面参数
    for m in model.materials:
        if not math.isfinite(m.elastic_modulus) or m.elastic_modulus <= 0:
            errors.append(f"材料 {m.id} 弹性模量非法")
    for s in model.sections:
        if not math.isfinite(s.area) or s.area <= 0:
            errors.append(f"截面 {s.id} 面积非法")

    return CheckReport(ok=len(errors) == 0, errors=errors, warnings=warnings)
