"""包内 MCP Server 对象（供 -m 方式与测试使用）。

与项目根目录 mcp_server.py 共享同一套工具注册逻辑。
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

# 支持直接以文件路径启动（DSH MCP stdio 入口）与 -m 模块方式启动。
if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    __package__ = "structureai.mcp_server"

from mcp.server.mcpserver import MCPServer

from . import infra, tools as tool_impl
from .schemas import ALL_TOOLS

server = MCPServer(name="structureai", version="1.0.0",
                   instructions="建筑结构智能分析工具集。固定 Schema，禁止任意代码执行。")


def _make_handler(fn):
    def _handler(arguments: dict | None = None) -> str:
        try:
            result = fn(arguments or {})
        except Exception as exc:
            infra.audit("handler_error", "", {"error": str(exc)})
            result = {"success": False, "error_code": "INTERNAL_ERROR", "task_id": "",
                      "status": "FAILED", "message": str(exc), "data": {}}
        return json.dumps(result, ensure_ascii=False, default=str)
    _handler.__name__ = fn.__name__ + "_handler"
    return _handler


for _name in ALL_TOOLS:
    server.tool(name=_name, description=f"StructureAI: {_name}")(_make_handler(tool_impl.TOOL_FUNCTIONS[_name]))


def main() -> None:
    infra.audit("server_start", "", {"tools": len(ALL_TOOLS), "entry": "module"})
    print("StructureAI MCP Server starting (stdio)", file=sys.stderr, flush=True)
    server.run("stdio")


if __name__ == "__main__":
    main()
