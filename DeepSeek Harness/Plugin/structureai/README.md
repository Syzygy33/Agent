# structureai（StructureAI 结构工程分析 MCP 服务）

把本地 StructureAI 结构分析平台以 stdio MCP server 形式接入 DeepSeek Harness：工程建模、OpenSeesPy 静力/模态/反应谱分析、钢结构/混凝土/地基规范验算、三维可视化与 Word/PDF/Excel 计算书生成。

基于 StructureAI 项目自身模块与官方 MCP SDK 构建。

---

## 它能做什么

| 能力 | 说明 |
|---|---|
| 工程管理 | 创建工程、快照、审计日志、参数审批门 |
| 资料解析 | DXF / PDF / Excel 工程资料识别，输出待确认参数清单 |
| 建模 | 二维/三维钢框架、混凝土框架模型，统一 SI 单位 |
| 分析 | OpenSeesPy 真实求解：静力、模态、反应谱、时程、非线性 |
| 规范验算 | 钢结构/混凝土/地基，条文号与系数可追溯；未核实项保持 REVIEW/NOT_IMPLEMENTED |
| 荷载组合 | YJK 风格标准/基本/准永久三类组合，细分工况循环 |
| 整体指标 | 位移角、位移比、周期比计算（限值标注待复核） |
| 成果 | 三维云图、Word/PDF/Excel 计算书，数据全部来自真实计算 |

工具总数 29 个（含 3 个 YJK 风格扩展）。

---

## 安装

### 前置条件

- Windows，DeepSeek Harness（桌面端 desktop profile）
- Python 3.12 独立虚拟环境：D:\Cache\StructureAI\.venv\Scripts\python.exe
- StructureAI 源码位于 D:\Cache\StructureAI
- 依赖见 requirements.txt

### 从 GitHub 直接安装（推荐）

仓库附带打包好的 structureai-mcp-0.1.0.tgz，用 raw 链接一步安装：

```bash
dsh plugin --profile desktop add https://raw.githubusercontent.com/Syzygy33/Agent/main/DeepSeek%20Harness/Plugin/structureai/releases/structureai-mcp-0.1.0.tgz
```

dsh 不在 PATH 时（Windows）用完整路径：

```bat
"D:\Software\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add https://raw.githubusercontent.com/Syzygy33/Agent/main/DeepSeek%20Harness/Plugin/structureai/releases/structureai-mcp-0.1.0.tgz
```

安装后重启 DSH 生效。插件通过 cordis.patch.yml 向 mcp-manager 合并注入 servers.structureai，不覆盖其他 server。

### 手动配置后备方案

若宿主未自动合并，可在当前 profile 的 cordis.patch.yml 的 mcp-manager.config.servers 下加入：

```yaml
structureai:
  transport: stdio
  command: 'D:\Cache\StructureAI\.venv\Scripts\python.exe'
  args:
    - 'D:\Cache\StructureAI\src\structureai\mcp_server\server.py'
  cwd: 'D:\Cache\StructureAI'
  enabled: true
  startupTimeoutMs: 60000
```

---

## 权限与数据边界

| 项目 | 情况 |
|---|---|
| 网络访问 | 无（分析全部本地完成） |
| 文件访问 | 仅 D:\Cache\StructureAI 下工程数据 |
| 遥测 | 无 |
| 安装期脚本 | 无 |
| 上传工程文件 | 不会 |

---

## 已知边界

- 未核实的规范条文保持 REVIEW / NOT_IMPLEMENTED，不给合格结论。
- GB 50007-2011 为扫描版无文本层，地基条文未能从原文核实，相关验算为假定参数。
- 求解收敛不等于结构安全；审图仍需工程师复核。
- 需本地保留 Python 环境，插件本身不含 Python 运行时。

