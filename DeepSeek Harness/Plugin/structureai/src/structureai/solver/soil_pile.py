"""桩土弹簧模型：桩侧土弹簧、桩端弹簧与土体参数管理。

弹簧刚度由调用方显式传入（N/m），求解器内不硬编码土参数。
"""

from __future__ import annotations

import openseespy.opensees as ops

from .logger import OpenSeesLogger


class SoilSpringBuilder:
    """桩土相互作用弹簧构建器。"""

    def __init__(self, logger: OpenSeesLogger):
        self.logger = logger

    def lateral_spring(self, tag: int, k: float, soil_node: int, pile_node: int, dof: int = 1) -> None:
        """桩侧水平土弹簧（zeroLength，连接土节点与桩节点）。"""
        ops.uniaxialMaterial("Elastic", tag, k)
        ops.element("zeroLength", tag, soil_node, pile_node, "-mat", tag, "-dir", dof)
        self.logger.log("soil_spring", ("lateral", tag, k, soil_node, pile_node, dof))

    def toe_spring(self, tag: int, k: float, soil_node: int, pile_node: int, dof: int = 2) -> None:
        """桩端竖向土弹簧。"""
        ops.uniaxialMaterial("Elastic", tag, k)
        ops.element("zeroLength", tag, soil_node, pile_node, "-mat", tag, "-dir", dof)
        self.logger.log("soil_spring", ("toe", tag, k, soil_node, pile_node, dof))
