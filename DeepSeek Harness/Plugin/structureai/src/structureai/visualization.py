"""StructureAI 三维可视化（PyVista）。

只可视化真实模型与真实结果数据；数据缺失时不绘制对应图层。
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

try:
    import pyvista as pv
except ImportError:  # 允许无 GUI 环境导入模块
    pv = None


class StructureVisualizer:
    """结构模型与结果可视化器。"""

    def __init__(self, output_dir: str | Path):
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def available() -> bool:
        return pv is not None

    def _plotter(self, off_screen: bool = True):
        return pv.Plotter(off_screen=off_screen)

    def _node_coords(self, model: dict[str, Any]) -> dict[int, np.ndarray]:
        out: dict[int, np.ndarray] = {}
        for n in model.get("nodes", []):
            out[int(n["id"])] = np.array([float(n.get("x", 0)), float(n.get("y", 0)), float(n.get("z", 0))])
        return out

    def plot_model(self, model: dict[str, Any], filename: str = "model.png") -> Path:
        """绘制节点、梁柱、支撑与基础。"""
        plotter = self._plotter()
        coords = self._node_coords(model)
        for nid, c in coords.items():
            plotter.add_mesh(pv.Sphere(radius=0.06, center=c), color="cyan", show_edges=False)
        for e in model.get("elements", []):
            i, j = int(e["node_i"]), int(e["node_j"])
            if i in coords and j in coords:
                line = pv.Line(coords[i], coords[j])
                etype = e.get("type", "")
                color = "orange" if etype == "truss" else "steelblue"
                plotter.add_mesh(line, color=color, line_width=4)
        for bc in model.get("boundary_conditions", []):
            nid = int(bc.get("node_id", -1))
            if nid in coords and any(bc.get("restraints", {}).values()):
                plotter.add_mesh(pv.Cube(center=coords[nid], x_length=0.2, y_length=0.2, z_length=0.2), color="red")
        plotter.add_axes()
        plotter.view_isometric()
        out = self.output_dir / filename
        plotter.screenshot(str(out))
        plotter.close()
        return out

    def plot_loads(self, model: dict[str, Any], filename: str = "loads.png") -> Path:
        """绘制荷载箭头（仅当模型含荷载工况）。"""
        plotter = self._plotter()
        coords = self._node_coords(model)
        for lc in model.get("load_cases", []):
            for nid, comps in lc.get("nodal_loads", {}).items():
                nid = int(nid)
                if nid not in coords:
                    continue
                vec = np.array([float(comps.get("fx", 0)), float(comps.get("fy", 0)), float(comps.get("fz", 0))])
                if np.linalg.norm(vec) < 1e-12:
                    continue
                plotter.add_arrows(coords[nid].reshape(1, 3), vec.reshape(1, 3), mag=0.5, color="yellow")
        plotter.add_axes()
        plotter.view_isometric()
        out = self.output_dir / filename
        plotter.screenshot(str(out))
        plotter.close()
        return out

    def plot_displacements(self, model: dict[str, Any], result: dict[str, Any], filename: str = "displacement.png") -> Path | None:
        """绘制变形图；无位移结果返回 None。"""
        disp = result.get("displacements")
        if not disp:
            return None
        plotter = self._plotter()
        coords = self._node_coords(model)
        scale = 1.0
        vals = [abs(float(v[1])) for v in disp.values() if len(v) > 1]
        if vals and max(vals) > 0:
            scale = 0.1 / max(vals)
        for nid, c in coords.items():
            d = disp.get(str(nid)) or disp.get(nid)
            if d:
                warped = c + scale * np.array([float(d[0]), float(d[1]), float(d[2]) if len(d) > 2 else 0.0])
                plotter.add_mesh(pv.Sphere(radius=0.05, center=c), color="gray")
                plotter.add_mesh(pv.Sphere(radius=0.05, center=warped), color="magenta")
                plotter.add_mesh(pv.Line(c, warped), color="magenta", line_width=2)
        plotter.add_axes()
        plotter.view_isometric()
        out = self.output_dir / filename
        plotter.screenshot(str(out))
        plotter.close()
        return out

    def plot_element_forces(self, model: dict[str, Any], result: dict[str, Any], kind: str = "axial", filename: str = "forces.png") -> Path | None:
        """绘制轴力/剪力/弯矩图；无内力结果返回 None。"""
        ef = result.get("element_forces")
        if not ef:
            return None
        idx = {"axial": 0, "shear": 1, "moment": 3}.get(kind, 0)
        plotter = self._plotter()
        coords = self._node_coords(model)
        vals = []
        for e in model.get("elements", []):
            fs = ef.get(str(e["id"])) or ef.get(e["id"]) or []
            if len(fs) > idx:
                vals.append(abs(float(fs[idx])))
        vmax = max(vals) if vals else 1.0
        for e in model.get("elements", []):
            i, j = int(e["node_i"]), int(e["node_j"])
            if i not in coords or j not in coords:
                continue
            fs = ef.get(str(e["id"])) or ef.get(e["id"]) or []
            val = abs(float(fs[idx])) if len(fs) > idx else 0.0
            ratio = val / vmax if vmax else 0.0
            color = plt_color(ratio)
            plotter.add_mesh(pv.Line(coords[i], coords[j]), color=color, line_width=6)
        plotter.add_axes()
        plotter.view_isometric()
        out = self.output_dir / filename
        plotter.screenshot(str(out))
        plotter.close()
        return out

    def plot_mode_shape(self, model: dict[str, Any], result: dict[str, Any], mode: int = 1, filename: str = "mode.png") -> Path | None:
        """绘制模态振型；无振型数据返回 None。"""
        shapes = result.get("mode_shapes")
        if not shapes:
            return None
        shape = shapes.get(str(mode)) or shapes.get(mode)
        if not shape:
            return None
        plotter = self._plotter()
        coords = self._node_coords(model)
        phis = []
        for nid, c in coords.items():
            phi = shape.get(str(nid)) or shape.get(nid)
            if phi:
                phis.append(abs(float(phi[1])) if len(phi) > 1 else 0.0)
        pmax = max(phis) if phis else 1.0
        for nid, c in coords.items():
            phi = shape.get(str(nid)) or shape.get(nid)
            if not phi:
                continue
            val = abs(float(phi[1])) if len(phi) > 1 else 0.0
            warped = c + 0.3 / pmax * val * np.array([0.0, 1.0, 0.0]) * np.sign(float(phi[1]) if len(phi) > 1 else 1)
            plotter.add_mesh(pv.Sphere(radius=0.05, center=c), color="gray")
            plotter.add_mesh(pv.Sphere(radius=0.07, center=warped), color=plt_color(val / pmax if pmax else 0))
            plotter.add_mesh(pv.Line(c, warped), color="cyan", line_width=2)
        plotter.add_axes()
        plotter.view_isometric()
        out = self.output_dir / filename
        plotter.screenshot(str(out))
        plotter.close()
        return out


def plt_color(ratio: float) -> str:
    """把 0-1 比值映射为蓝->红色。"""
    return "red" if ratio > 0.66 else ("orange" if ratio > 0.33 else "blue")
