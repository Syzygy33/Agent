"""混凝土 Fiber 截面与钢筋/混凝土本构。

参数全部由调用方显式传入，求解器内不硬编码工程参数。
"""

from __future__ import annotations

import openseespy.opensees as ops

from .logger import OpenSeesLogger


class FiberSectionBuilder:
    """构建 Fiber 截面与材料本构。"""

    def __init__(self, logger: OpenSeesLogger):
        self.logger = logger

    def concrete01(self, tag: int, fc: float, eps0: float, fcU: float, epsU: float) -> None:
        """Concrete01 本构（fc 为负值，SI: Pa）。"""
        ops.uniaxialMaterial("Concrete01", tag, fc, eps0, fcU, epsU)
        self.logger.log("uniaxialMaterial", ("Concrete01", tag, fc, eps0, fcU, epsU))

    def steel01(self, tag: int, fy: float, E: float, b: float = 0.01) -> None:
        """Steel01 本构（SI: fy Pa, E Pa）。"""
        ops.uniaxialMaterial("Steel01", tag, fy, E, b)
        self.logger.log("uniaxialMaterial", ("Steel01", tag, fy, E, b))

    def rect_fiber_section(
        self, sec_tag: int, core_tag: int, cover_tag: int, steel_tag: int,
        width: float, height: float, cover: float, n_core: int = 4, n_fiber: int = 6,
        asym: float = 0.0,
    ) -> None:
        """矩形 RC Fiber 截面（单位 m）。

        core/cover 用 Concrete01，钢筋用 Steel01；钢筋面积由 asym 显式传入。
        """
        ops.section("Fiber", sec_tag)
        self.logger.log("section", ("Fiber", sec_tag))
        # 保护层纤维（四边）
        h_core = height - 2 * cover
        b_core = width - 2 * cover
        for i in range(n_fiber):
            y = -height / 2 + cover / 2 + i * (height - cover) / max(n_fiber - 1, 1)
            ops.fiber(0.0, y, width * cover / n_fiber, cover_tag)
            ops.fiber(0.0, -y, width * cover / n_fiber, cover_tag)
        for i in range(n_core):
            z = -width / 2 + cover / 2 + i * (width - cover) / max(n_core - 1, 1)
            ops.fiber(z, 0.0, cover * h_core / n_core, cover_tag)
            ops.fiber(-z, 0.0, cover * h_core / n_core, cover_tag)
        # 核心混凝土
        for i in range(n_fiber):
            y = -h_core / 2 + (i + 0.5) * h_core / n_fiber
            ops.patch("rect", core_tag, 1, n_fiber, -b_core / 2, -h_core / 2, b_core / 2, h_core / 2)
            break
        # 钢筋（对称布置在上下边）
        if asym > 0:
            for z in (-width / 2 + cover, width / 2 - cover):
                ops.fiber(z, height / 2 - cover, asym / 2, steel_tag)
                ops.fiber(z, -height / 2 + cover, asym / 2, steel_tag)
