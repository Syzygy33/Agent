"""非线性分析接口：几何非线性（P-Delta）与材料非线性。

所有参数显式传入，分析失败明确报错。
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import openseespy.opensees as ops

from .logger import OpenSeesLogger


class NonlinearFailure(Exception):
    """非线性分析失败。"""


def run_nonlinear_static(use_pdelta: bool = True, num_steps: int = 20, work_dir: str | Path | None = None) -> dict[str, Any]:
    """对当前已构建的 OpenSees 模型执行增量静力分析。

    调用方须先构建模型并施加荷载；本函数只负责分析设置。
    """
    work = Path(work_dir) if work_dir else None
    logger = OpenSeesLogger(work) if work else None
    ops.constraints("Plain")
    ops.numberer("Plain")
    if use_pdelta:
        ops.geomTransf("PDelta", 1)
    ops.system("BandGeneral")
    ops.test("NormDispIncr", 1e-8, 100)
    ops.algorithm("Newton")
    ops.integrator("LoadControl", 1.0 / num_steps)
    ops.analysis("Static")
    if logger:
        logger.log("analysis", ("nonlinear_static", use_pdelta, num_steps))
    for step in range(num_steps):
        ok = ops.analyze(1)
        if ok != 0:
            raise NonlinearFailure(f"非线性分析在步 {step + 1} 失败，返回 {ok}")
    return {"converged": True, "steps": num_steps, "pdelta": use_pdelta}
