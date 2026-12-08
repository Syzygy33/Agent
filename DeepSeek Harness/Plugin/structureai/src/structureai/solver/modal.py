"""模态分析接口：真实 OpenSees 特征值求解。"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import openseespy.opensees as ops

from ..schema import StructuralModel
from .builder import ModelBuilder
from .logger import OpenSeesLogger


class ModalFailure(Exception):
    """模态分析失败。"""


def run_modal(model: StructuralModel, work_dir: str | Path, num_modes: int = 3) -> dict[str, Any]:
    """执行模态分析，返回周期、频率与振型。"""
    work = Path(work_dir)
    work.mkdir(parents=True, exist_ok=True)
    logger = OpenSeesLogger(work)
    builder = ModelBuilder(model, logger)
    builder.build()

    # 检查质量矩阵：至少有一个集中质量
    if not any(n.mass for n in model.nodes):
        raise ModalFailure("模型无集中质量，无法进行模态分析")

    num_modes = min(num_modes, len(model.nodes) * builder.ndf)
    eigenvalues = ops.eigen("-fullGenLapack", num_modes)
    logger.log("eigen", ("-fullGenLapack", num_modes), eigenvalues)
    if not eigenvalues:
        raise ModalFailure("特征值求解失败，未返回特征值")

    periods = []
    frequencies = []
    for lam in eigenvalues:
        if lam <= 0:
            raise ModalFailure(f"非正特征值 {lam}，质量或刚度矩阵可能异常")
        omega = lam ** 0.5
        periods.append(2 * 3.141592653589793 / omega)
        frequencies.append(omega / (2 * 3.141592653589793))

    mode_shapes = {}
    for mode in range(1, num_modes + 1):
        phis = {}
        for n in model.nodes:
            phis[str(n.id)] = [float(v) for v in ops.nodeEigenvector(n.id, mode)][:builder.ndf]
        mode_shapes[str(mode)] = phis

    result = {
        "analysis_type": "modal",
        "num_modes": num_modes,
        "eigenvalues": [float(v) for v in eigenvalues],
        "periods": periods,
        "frequencies": frequencies,
        "mode_shapes": mode_shapes,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    (work / "modal_result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    (work / "input_snapshot.json").write_text(model.model_dump_json(indent=2), encoding="utf-8")
    return result
