"""静力分析接口。

所有结果来自 OpenSees 实际求解；失败返回明确错误，绝不解释为结构安全。
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import openseespy.opensees as ops

from ..schema import StructuralModel
from .builder import ModelBuilder
from .logger import OpenSeesLogger


class AnalysisFailure(Exception):
    """求解失败。"""


def run_static(model: StructuralModel, work_dir: str | Path, load_case_name: str | None = None) -> dict[str, Any]:
    """执行线性静力分析。

    返回包含位移、单元力、反力、收敛状态的字典，并保存完整记录到 work_dir。
    """
    work = Path(work_dir)
    work.mkdir(parents=True, exist_ok=True)
    logger = OpenSeesLogger(work)
    builder = ModelBuilder(model, logger)
    builder.build()

    # 施加荷载（来自统一模型）
    lc = None
    if load_case_name:
        lc = next((c for c in model.load_cases if c.name == load_case_name), None)
    else:
        lc = model.load_cases[0] if model.load_cases else None
    if lc is None:
        raise AnalysisFailure("未找到荷载工况，无法进行静力分析")

    ops.timeSeries("Linear", 1)
    logger.log("timeSeries", ("Linear", 1))
    ops.pattern("Plain", 1, 1)
    logger.log("pattern", ("Plain", 1, 1))
    for nid, comps in lc.nodal_loads.items():
        dof_map = {"ux": 0, "uy": 1, "rz": 2, "uz": 2,
                   "fx": 0, "fy": 1, "fz": 2, "mx": 3, "my": 4, "mz": 2}
        for dof, value in comps.items():
            dof_index = dof_map[dof]
            ops.load(nid, *[value if i == dof_index else 0.0 for i in range(builder.ndf)])
            logger.log("load", (nid, dof, value))

    ops.system("BandGeneral")
    ops.numberer("Plain")
    ops.constraints("Plain")
    ops.test("NormDispIncr", 1.0e-8, 50)
    ops.algorithm("Newton")
    ops.integrator("LoadControl", 1.0)
    ops.analysis("Static")
    for cmd, args in [
        ("system", ("BandGeneral",)), ("numberer", ("Plain",)),
        ("constraints", ("Plain",)), ("test", ("NormDispIncr", 1e-8, 50)),
        ("algorithm", ("Newton",)), ("integrator", ("LoadControl", 1.0)), ("analysis", ("Static",)),
    ]:
        logger.log(cmd, args)

    ok = ops.analyze(1)
    logger.log("analyze", (1,), ok)
    if ok != 0:
        raise AnalysisFailure(f"静力分析未收敛，analyze 返回 {ok}")

    displacements = {}
    for n in model.nodes:
        disp = [float(v) for v in ops.nodeDisp(n.id)]
        displacements[str(n.id)] = disp[:builder.ndf]

    ops.reactions()
    logger.log("reactions")
    reactions = {}
    for bc in model.boundary_conditions:
        if any(bc.restraints.values()):
            reactions[str(bc.node_id)] = [float(v) for v in ops.nodeReaction(bc.node_id)][:builder.ndf]

    element_forces = {}
    for e in model.elements:
        try:
            forces = [float(v) for v in ops.eleResponse(e.id, "localForce")]
        except Exception:
            forces = []
        element_forces[str(e.id)] = forces

    result = {
        "analysis_type": "static",
        "load_case": lc.name,
        "converged": True,
        "displacements": displacements,
        "reactions": reactions,
        "element_forces": element_forces,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    (work / "static_result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    (work / "input_snapshot.json").write_text(model.model_dump_json(indent=2), encoding="utf-8")
    return result
