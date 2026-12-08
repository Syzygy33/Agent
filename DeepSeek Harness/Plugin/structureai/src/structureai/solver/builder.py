"""统一数据模型 -> OpenSees 模型构建器。

所有参数来自 StructuralModel，求解器内不硬编码工程参数。
"""

from __future__ import annotations

import openseespy.opensees as ops

from ..schema import StructuralModel
from .checks import check_model
from .logger import OpenSeesLogger


class ModelBuilder:
    """把统一数据模型转换为 OpenSees 模型。"""

    def __init__(self, model: StructuralModel, logger: OpenSeesLogger, ndm: int | None = None, ndf: int | None = None):
        # 根据模型坐标自动判定维度：存在非零 z 坐标则为 3D。
        if ndm is None:
            ndm = 3 if any(abs(n.z) > 1e-12 for n in model.nodes) else 2
        if ndf is None:
            ndf = 6 if ndm == 3 else 3
        self.model = model
        self.logger = logger
        self.ndm = ndm
        self.ndf = ndf
        self.check_report = check_model(model, ndof=ndf)
        self.check_report.raise_if_failed()

    def build(self) -> None:
        """构建 OpenSees 模型（wipe + model + node + element + 边界 + 质量）。"""
        ops.wipe()
        self.logger.log("wipe")
        ops.model("basic", "-ndm", self.ndm, "-ndf", self.ndf)
        self.logger.log("model", ("basic", "-ndm", self.ndm, "-ndf", self.ndf))

        for n in self.model.nodes:
            coords = (n.x, n.y, n.z)[:self.ndm]
            ops.node(n.id, *coords)
            self.logger.log("node", (n.id,) + coords)

        for bc in self.model.boundary_conditions:
            dof_map = {"ux": 0, "uy": 1, "rz": 2, "uz": 2, "rx": 3, "ry": 4}
            flags = [0] * self.ndf
            for d, fixed in bc.restraints.items():
                if fixed and d in dof_map and dof_map[d] < self.ndf:
                    flags[dof_map[d]] = 1
            ops.fix(bc.node_id, *flags)
            self.logger.log("fix", (bc.node_id, tuple(flags)))

        for m in self.model.materials:
            # 弹性材料：E 来自统一模型；泊松比不参与单轴弹性本构
            ops.uniaxialMaterial("Elastic", m.id, m.elastic_modulus)
            self.logger.log("uniaxialMaterial", ("Elastic", m.id, m.elastic_modulus))

        for s in self.model.sections:
            # 3D elasticBeamColumn 直接接收 A/E/Iz/J 参数，无需 section 对象。
            # 2D 保留 section 定义以兼容旧流程。
            if self.ndm == 2:
                ops.section("Elastic", s.id, m.elastic_modulus, s.area, s.moment_of_inertia_z)
            self.logger.log("section", ("Elastic", s.id, "E=", m.elastic_modulus, "A=", s.area))

        # 几何变换：3D 时 vecx 不能与单元轴线平行，因此按单元方向逐个创建。
        trans_names = {"Linear": 1, "PDelta": 2, "Corotational": 3}
        if self.ndm == 2:
            for name, tag in trans_names.items():
                ops.geomTransf(name, tag)
                self.logger.log("geomTransf", (name, tag))

        node_map = {n.id: n for n in self.model.nodes}
        mat_map = {m.id: m for m in self.model.materials}
        sec_map = {s.id: s for s in self.model.sections}
        for e in self.model.elements:
            mat = mat_map[e.material_id]
            s = sec_map[e.section_id]
            if e.type == "truss":
                ops.element("truss", e.id, e.node_i, e.node_j, s.area, mat.id)
                self.logger.log("element", ("truss", e.id, e.node_i, e.node_j, s.area, mat.id))
                continue
            if self.ndm == 3:
                ni, nj = node_map[e.node_i], node_map[e.node_j]
                axis = [nj.x - ni.x, nj.y - ni.y, nj.z - ni.z]
                # 选择首先不平行（叉积非零）的候选向量
                candidates = ([0.0, 1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0])
                vecx = None
                for c in candidates:
                    cross = [axis[1]*c[2]-axis[2]*c[1], axis[2]*c[0]-axis[0]*c[2], axis[0]*c[1]-axis[1]*c[0]]
                    if sum(v*v for v in cross) > 1e-12:
                        vecx = c
                        break
                if vecx is None:
                    raise ValueError(f"单元 {e.id} 轴线为零或无法确定转换向量")
                tag = trans_names[e.transformation] * 1000 + e.id
                ops.geomTransf(e.transformation, tag, *vecx)
                self.logger.log("geomTransf", (e.transformation, tag, vecx))
                G = mat.elastic_modulus / (2 * (1 + mat.poisson_ratio))
                ops.element("elasticBeamColumn", e.id, e.node_i, e.node_j, s.area,
                            mat.elastic_modulus, G, s.torsional_constant,
                            s.moment_of_inertia_y, s.moment_of_inertia_z, tag)
                self.logger.log("element", ("elasticBeamColumn", e.id, e.node_i, e.node_j, s.area,
                                             mat.elastic_modulus, G, s.torsional_constant,
                                             s.moment_of_inertia_y, s.moment_of_inertia_z, tag))
            else:
                ops.element("elasticBeamColumn", e.id, e.node_i, e.node_j, s.area,
                            mat.elastic_modulus, s.moment_of_inertia_z, trans_names[e.transformation])
                self.logger.log("element", ("elasticBeamColumn", e.id, e.node_i, e.node_j, s.area,
                                             mat.elastic_modulus, s.moment_of_inertia_z, e.transformation))

        for n in self.model.nodes:
            if n.mass:
                masses = [n.mass.get("mass", 0.0)] + [0.0] * (self.ndf - 1)
                ops.mass(n.id, *masses[:self.ndf])
                self.logger.log("mass", (n.id, tuple(masses[:self.ndf])))
