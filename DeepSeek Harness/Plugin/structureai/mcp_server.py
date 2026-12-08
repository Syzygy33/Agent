"""StructureAI MCP Server 入口（stdio）。

运行：
  D:/Cache/StructureAI/.venv/Scripts/python.exe D:/Cache/StructureAI/mcp_server.py

MCP 协议数据只走 stdout；所有普通日志写 stderr / logs 目录。
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "src"))

from mcp.server.mcpserver import MCPServer

from structureai.mcp_server import tools as tool_impl
from structureai.mcp_server import infra
from structureai.mcp_server.schemas import ALL_TOOLS

server = MCPServer(
    name="structureai",
    instructions="建筑结构智能分析工具集。固定 Schema 工具，禁止任意代码执行。",
    version="1.0.0",
)


def _make_handler(fn):
    def _handler(arguments: dict | None = None) -> str:
        import json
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
    infra.audit("server_start", "", {"tools": len(ALL_TOOLS), "python": sys.version.split()[0]})
    print("StructureAI MCP Server starting (stdio)", file=sys.stderr, flush=True)
    server.run("stdio")


if __name__ == "__main__":
    main()
