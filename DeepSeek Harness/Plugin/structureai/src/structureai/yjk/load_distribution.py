"""蒙皮导荷简化：面荷载沿投影/法向导算到周边节点（YJK 风格）。

导荷结果属标准层数据，由调用方写回标准层的 nodal_loads。
"""

from __future__ import annotations

from typing import Any

from ..errors import ValidationError


def distribute_rectangular_skin(
    p_kN_m2: float,
    x0: float, y0: float, x1: float, y1: float,
    direction: str = "z",
    node_ids: tuple[int, int, int, int] | None = None,
) -> dict[int, dict[str, float]]:
    """把矩形蒙皮上的均布面荷载导算到四角节点（按面积分配，N 为单位）。

    节点顺序：(左下, 右下, 右上, 左上)。direction='z' 为竖向荷载，映射到 fy；
    'x'/'y' 为横向，映射到 fx。仅适用于矩形蒙皮的简化导荷，复杂形状须用有限元。
    """
    if x1 <= x0 or y1 <= y0:
        raise ValidationError("蒙皮几何无效：x1>x0 且 y1>y0")
    if node_ids is None:
        node_ids = (1, 2, 3, 4)
    area = (x1 - x0) * (y1 - y0)
    total_n = p_kN_m2 * 1000.0 * area
    comp = {"z": "fy", "x": "fx", "y": "fy"}.get(direction)
    if comp is None:
        raise ValidationError("direction 必须是 x/y/z")
    # 四角各分 1/4；非矩形或偏心须改用形心加权
    per = total_n / 4.0
    return {nid: {comp: -per if comp == "fy" else per} for nid in node_ids}


def tributary_node_loads(
    p_kN_m2: float,
    nodes: list[tuple[int, float, float]],
    direction: str = "z",
) -> dict[int, dict[str, float]]:
    """按 Voronoi 简化（矩形网格近似）把面荷载按节点从属面积导算。

    nodes: [(id, x, y), ...]；仅适用于规则网格，结果写回标准层。
    """
    if len(nodes) < 3:
        raise ValidationError("至少需要3个节点")
    xs = sorted({round(x, 6) for _, x, _ in nodes})
    ys = sorted({round(y, 6) for _, _, y in nodes})
    if len(xs) < 2 or len(ys) < 2:
        raise ValidationError("节点未形成网格")
    dx = [(xs[i+1] - xs[i]) for i in range(len(xs)-1)]
    dy = [(ys[j+1] - ys[j]) for j in range(len(ys)-1)]
    comp = "fy" if direction == "z" else "fx"
    out: dict[int, dict[str, float]] = {}
    for nid, x, y in nodes:
        i = min(range(len(xs)), key=lambda k: abs(xs[k] - x))
        j = min(range(len(ys)), key=lambda k: abs(ys[k] - y))
        tx = (dx[i-1] if i > 0 else 0) + (dx[i] if i < len(dx) else 0)
        ty = (dy[j-1] if j > 0 else 0) + (dy[j] if j < len(dy) else 0)
        A = tx * ty / 4.0
        val = p_kN_m2 * 1000.0 * A
        out[nid] = {comp: -val if comp == "fy" else val}
    return out
