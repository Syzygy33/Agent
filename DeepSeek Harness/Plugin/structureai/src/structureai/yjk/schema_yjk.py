"""YJK 风格建模数据模型：标准层 + 楼层组装 + 荷载细分 + 组合规则。

所有数值沿用 SI 基准；仅描述数据，不含求解器调用。
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from ..errors import ParameterMissingError, ValidationError


class YjkBase(BaseModel):
    model_config = ConfigDict(extra="forbid")


class StandardFloor(YjkBase):
    """标准层：只存一次几何/荷载，由楼层组装引用多次。

    导荷结果必须记录在标准层，不能记录在自然层（YJK 手册要求）。
    """

    id: int = Field(gt=0, description="标准层编号，自下而上")
    name: str = Field(min_length=1)
    story_height_m: float = Field(gt=0, description="该标准层代表的层高 (m)")
    model_json: str = Field(min_length=1, description="该层 StructuralModel 的 JSON 快照")
    surface_loads: list[dict[str, Any]] = Field(default_factory=list,
        description="面荷载，导荷后写入节点荷载；格式见 load_distribution")


class FloorAssemblyItem(YjkBase):
    """楼层组装表的一行：自然层引用某标准层。"""

    natural_floor: int = Field(gt=0, description="自然层号，1=底层")
    standard_floor_id: int = Field(gt=0)
    elevation_m: float = Field(ge=0, description="该层楼面标高 (m)")
    copy_loads: bool = Field(default=True, description="是否继承标准层的导荷结果")


class FloorAssembly(YjkBase):
    """楼层组装表：按自然层自下而上排列。"""

    project_name: str = Field(min_length=1)
    floors: list[FloorAssemblyItem]

    @model_validator(mode="after")
    def _check_order(self) -> "FloorAssembly":
        if not self.floors:
            raise ParameterMissingError("floors", self.project_name)
        nos = [f.natural_floor for f in self.floors]
        if len(nos) != len(set(nos)):
            raise ValidationError("自然层号重复")
        if nos != sorted(nos):
            raise ValidationError("楼层组装表必须按自然层自下而上排序")
        return self


class LoadSubcase(YjkBase):
    """荷载细分工况（YJK：活1/活2、地震±偏心、多方向等）。"""

    name: str = Field(min_length=1)
    base_category: Literal["dead", "live", "wind", "seismic", "crane", "other"]
    sub_type: str = Field(min_length=1, description="如 'live_unfavorable_1', 'seismic+X_ecc+'")
    factor: float = Field(default=1.0, description="相对基本工况的缩放")
    description: str = ""


class CombinationRule(YjkBase):
    """组合规则：组合名 -> {工况名: 系数}。"""

    name: str = Field(min_length=1)
    combo_type: Literal["standard", "fundamental", "quasi_permanent"]
    coefficients: dict[str, float]

    @field_validator("coefficients")
    @classmethod
    def _nonempty(cls, v: dict[str, float]) -> dict[str, float]:
        if not v:
            raise ValueError("组合系数不能为空")
        return v


class CombinationSet(YjkBase):
    """三类组合集合（YJK：标准/基本/准永久）。"""

    project_name: str = Field(min_length=1)
    rules: list[CombinationRule]

    @model_validator(mode="after")
    def _types(self) -> "CombinationSet":
        types = {r.combo_type for r in self.rules}
        if not {"standard", "fundamental", "quasi_permanent"} <= types:
            raise ValidationError("必须包含 standard / fundamental / quasi_permanent 三类组合")
        return self


class PerformanceCheck(YjkBase):
    """整体性能指标计算结果；限值须按正式规范复核，故 limit_status 显式标注。"""

    story: int = Field(default=1, ge=0, description="层号；整体指标(周期比/刚重比)用0表示全楼")
    drift_ratio: float | None = Field(default=None, description="层间位移角 θ = Δu/h")
    drift_ratio_limit: float | None = None
    displacement_ratio: float | None = Field(default=None, description="位移比 = 最大位移/平均位移")
    displacement_ratio_limit: float | None = None
    period_ratio: float | None = Field(default=None, description="周期比 Tt/T1")
    period_ratio_limit: float | None = None
    gravity_stiffness_ratio: float | None = Field(default=None, description="刚重比")
    limit_status: Literal["VERIFIED", "REVIEW", "NOT_IMPLEMENTED"] = "REVIEW"
    note: str = ""
