# dsh-ima（修复版）

[![Version](https://img.shields.io/badge/version-1.0.0-blue)](./package.json)
[![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE)
[![Based on](https://img.shields.io/badge/based%20on-ikevss%2Fdsh--ima-0891b2)](https://github.com/ikevss/dsh-ima)

<img src="assets/logo-256.png" alt="dsh-ima" width="120" align="right">

把腾讯 [ima](https://ima.qq.com) 知识库接进 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)：侧边栏浏览、跨库搜正文、上传文件，agent 可读可写。

本仓库基于 [ikevss/dsh-ima](https://github.com/ikevss/dsh-ima)（包名 `ik-dsh-ima`）修复，感谢原作者开源。功能继承自上游，**本版专注于修复上游 1.12.0 在本机环境下无法使用的一系列问题**。包名 `ik-dsh-ima-fixed`，可与原版区分安装。

---

## 这个修复版解决了什么

上游 `ik-dsh-ima@1.12.0` 在某些 DSH 环境里装上了却用不了，本版逐项修复：

| 问题 | 现象 | 修复 |
|---|---|---|
| **侧边栏不显示** | 面板从未注册，设置页报 `TypeError: "" is not a function` | `lib/client.js` 补分号，修掉 ASI 陷阱（[上游 issue #11](https://github.com/ikevss/dsh-ima/issues/11)） |
| **绑定报 `not found`** | 所有 `/api/ima/*` 返回纯文本 `not found` / `Unexpected token 'o'` | DSH 新版 `connection` 改用 `requestRejection`，原插件只认旧的 `isAuthenticated` 导致路由整段不注册；改为新旧 API 双兼容 |
| **错误文案误导** | 网络/TLS/404 故障一律显示"凭证没复制全" | 透传宿主真实错误；JSON 解析失败翻成人话（含服务返回片段），区分 `network` / `bad_response` / `auth` |
| **连不上 ima（国内网络）** | ima.qq.com 解析到证书不匹配的节点，代理 Env 在 Electron 内不生效 | 新增 CONNECT 隧道 `proxiedFetch`，读取 `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY`（[上游 issue #8](https://github.com/ikevss/dsh-ima/issues/8)） |
| **订阅知识库泄露** | 库虽然隐藏，搜索仍能翻出订阅库内容 | 库列表、按名搜库、全局正文搜索、单库访问四处统一过滤订阅库（ima 策略不开放读取，`220030`） |
| **点击卡顿** | 进文件夹、开文件每次都空白等待重排 | 目录列表/正文预览缓存、排序结果 `useMemo`、去掉逐项动画延迟；并修复由此引入的 React #310（hook 数量不一致）回归 |

> 全部修复均未改变原作者的功能设计，只处理运行与兼容性问题。

---

## 功能一览（继承自上游）

| 能力 | 说明 |
|---|---|
| 绑定 | 一键绑定（自动开浏览器登录 ima）；或「一键复制」后整段粘贴识别 |
| 浏览 | 个人 / 共享分组，多层文件夹 + 面包屑 |
| 预览 | PDF、Word、Excel、PPT、图片、音视频、Markdown、XMind 等在面板内直接看 |
| 写入 | 上传文件（拖拽或按钮）、收录网页/公众号文章；23 种格式；重名自动保护 |
| 面板内搜索 | 顶部搜索框（`Ctrl K`）跨库搜正文，结果按库分组，命中高亮并自动滚动 |
| Agent 工具 | 5 个：读文件/列库/搜库/搜正文/读全文（见下） |
| 上下文注入 | 每轮对话自动把知识库清单注入模型上下文，让 agent 主动去查 |
| 授权状态 | 右上角盾牌图标 + 状态点，点开看「多久前验证过」 |
| 快捷键 | `Ctrl K` 搜索，`Esc` 清搜索 / 退出预览 |

## Agent 工具

| 工具 | 用途 |
|---|---|
| `ima_search_files` | **按正文内容搜索**（最常用）——"我的资料里提到过 X 吗" |
| `ima_list_knowledge_bases` | 列出全部知识库 |
| `ima_search_knowledge_bases` | 按关键词搜库名/描述 |
| `ima_list_kb_files` | 列出某库的文件和文件夹 |
| `ima_read_file` | 读文件正文（文本直返，二进制返回下载直链） |

订阅类知识库 ima 不开放读取，已在本版全面隐藏，不出现在清单、也搜不到。

---

## 安装

### 前置条件

- DeepSeek Harness（桌面端用 `desktop` profile）
- Node.js ≥ 18

### 从 GitHub 直接安装（推荐）

仓库里附带了打包好的 `ik-dsh-ima-fixed-1.0.0.tgz`，用 raw 链接一步安装：

```bash
dsh plugin --profile desktop add https://raw.githubusercontent.com/Syzygy33/Agent/main/DeepSeek%20Harness/Plugin/dsh-ima/ik-dsh-ima-fixed-1.0.0.tgz
```

`dsh` 不在 PATH 时（Windows），用完整路径：

```bat
"D:\Software\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add https://raw.githubusercontent.com/Syzygy33/Agent/main/DeepSeek%20Harness/Plugin/dsh-ima/ik-dsh-ima-fixed-1.0.0.tgz
```

也可先把 tgz 下载到本地再装：

```bash
dsh plugin --profile desktop add /path/to/ik-dsh-ima-fixed-1.0.0.tgz
```

> 注：不要尝试 `#subdirectory=...` 指向本仓库子目录——仓库根没有 package.json，pnpm 无法那样解析。用上面的 tgz 链接即可。

> `dsh` 不在 PATH 时，用完整路径：`D:\Software\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd`（Windows）。

### 与原版共存 / 替换

包名不同（`ik-dsh-ima-fixed` vs `ik-dsh-ima`），但两者注册相同的工具名和 `/api/ima` 路由，**不要同时启用**。替换原版：

```bash
dsh plugin --profile desktop remove ik-dsh-ima
dsh plugin --profile desktop add <本插件>
```

装完**完全退出并重启 DSH**（宿主半代码需重启生效），再刷新页面。

---

## 绑定 ima 账号

1. 侧边栏「腾讯ima知识库」→「立即绑定」
2. 弹出浏览器打开 ima 授权页 → **登录**（唯一需要你做的事）
3. 自动完成绑定，面板刷出知识库

备用方式：没有 Chrome/Edge 时，点「一键复制」把整段文字粘回插件，会自动拆出 Client ID 与 API Key。API Key 不在页面上显示，藏在复制出来的文字里。

> 若绑定失败，弹窗现在会显示真实原因（网络/证书/接口错误，或 ima 原始返回码），不再笼统说"凭证没复制全"。

---

## 它访问什么（权限说明）

继承自上游，全部如实列出：

| 项 | 说明 |
|---|---|
| 访问域名 | 仅 `https://ima.qq.com`（ima 官方 OpenAPI）；预览用 ima 返回的 COS 签名直链。本版代理走你配置的 `HTTPS_PROXY`，凭证只发往 ima |
| 读取本地文件 | `~/.dsh/storages/dsh-ima/credentials.json`，取不到回退 `~/.config/ima/{client_id,api_key}` |
| 写入本地文件 | 仅 `~/.dsh/storages/dsh-ima/` 下 |
| 本机 HTTP 路由 | `/api/ima/*`，每个请求先过 DSH `connection` 浏览器准入（新版 `requestRejection` / 旧版 `isAuthenticated` 双兼容），未通过 401 |
| 安装期脚本 | 无 |
| 遥测 | 无 |

凭据（Client ID + API Key）归你自己的 ima 账号，只存本机，不上传、不写日志。解绑即删。详情见上游 README。

---

## 已知边界

- **订阅知识库**：ima 产品策略不开放读取（`220030`），本版已全面隐藏
- **文件更新时间**：ima OpenAPI 不返回时间字段，插件不做"按最近更新"排序
- **知识库列表**：单页上限 20 个
- **API Key**：有效期一年，到期需重新绑定；ima 不返回具体过期时间
- **上传上限**：约 30MB；视频链接仅 ima 桌面端支持
- **一键绑定**：需本机有 Chrome/Edge，否则降级为手动粘贴

---

## 致谢

基于 [ikevss/dsh-ima](https://github.com/ikevss/dsh-ima) 修复，感谢原作者开源。另致谢 [open-file-viewer](https://github.com/xushanpei/open-file-viewer)（前端预览）与 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（宿主）。

## License

MIT（沿用上游许可，见 [LICENSE](./LICENSE)）。完整变更记录见 [CHANGELOG.md](./CHANGELOG.md)。
