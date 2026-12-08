"""StructureAI 统一异常定义。"""


class StructureAIError(Exception):
    """所有 StructureAI 业务异常的基类。"""


class ParameterMissingError(StructureAIError):
    """必需工程参数缺失。"""

    def __init__(self, parameter: str, context: str = ""):
        self.parameter = parameter
        self.context = context
        msg = f"缺失必需参数: {parameter}"
        if context:
            msg += f" ({context})"
        super().__init__(msg)


class UnitError(StructureAIError):
    """单位不匹配或非法单位。"""

    def __init__(self, message: str):
        super().__init__(f"单位错误: {message}")


class DuplicateNodeError(StructureAIError):
    """重复节点编号或坐标。"""

    def __init__(self, node_id: int | str, detail: str = ""):
        self.node_id = node_id
        msg = f"重复节点: {node_id}"
        if detail:
            msg += f" ({detail})"
        super().__init__(msg)


class ValidationError(StructureAIError):
    """通用数据校验失败。"""
