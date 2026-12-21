# dsh-webdav-sync

把当前 DSH profile 里**装了哪些插件、每个插件的配置、以及插件自己的设定文件**备份到你的 WebDAV 目录，换机器时一键还原。

这是 `dsh-gist-sync` 的衍生版本：传输从 GitHub Gist 换成标准 WebDAV（PROPFIND / GET / PUT），快照与还原也做了扩展，见下文。原插件作者：Syzygy33，MIT 许可。

## 安装

线上安装（推荐）：

```bash
dsh plugin --profile desktop add https://raw.githubusercontent.com/Syzygy33/Agent/main/DeepSeek%20Harness/Plugin/dsh-webdav/releases/dsh-webdav-sync-1.1.3.tgz
```

或在 DSH 桌面端：**设置 → 插件 → 添加插件**，填入上面的 tgz 地址（或选择本地 `.tgz` 安装包）。安装后需要重启 DSH（宿主半改动），之后刷新页面，在 **设置 → WebDAV 同步** 找到它。

## 备份什么

| 内容 | 来源 | 说明 |
| --- | --- | --- |
| 已安装依赖与版本 | profile 的 `package.json` → `dependencies` | 还原时可自动安装本机缺少的包 |
| 已选 bundle | `package.json` → `dsh.profile.bundles` | 决定插件层是否启用 |
| **每一行插件配置** | `configEditor` + `cordis.patch.yml` | 显式覆盖的配置行、本机未安装插件的配置行、`insert` 插入行（如 MCP 客户端）、只改 `disabled` 的行；不记录继承来的默认值 |
| 插件启用状态 | `pluginManager.listPlugins()` | 逐条带 `entryId`，同名模块多条也能分别还原 |
| **插件设定文件** | `DSH_HOME` 下的固定白名单 | 见下表 |
| `cordis.patch.yml` 原文 | profile 目录 | 可选；用于人工比对或整体覆盖 |

### 插件设定文件（不在 patch 里的那些设定）

| 路径（相对 `DSH_HOME`） | 是什么 |
| --- | --- |
| `dsh-claude-style/appearance-overlays.json` | Claude Style 外观覆盖：隐藏的面板、调色板、品牌覆盖 |
| `dsh-claude-style/branding/**` | 自定义品牌素材（图片等，base64 保存） |
| `skills-manager/state.json` | 技能管理设定：启用的技能、分类、备注 |
| `skills-manager/repositories.json` | 技能管理已安装记录 |
| `skills/**` | 已安装的技能文件 |
| `dsh-chat-import/ignores.json` | 会话导入忽略规则 |

白名单是写死的：只读这些路径、只写这些路径。还原时备份里的其他路径一律拒绝，`..` 之类的越界路径也拒绝。

**不备份凭据。** WebDAV 密码存在 DSH 凭据存储里；各插件的 API key、OAuth 令牌、`.env`、市场插件的密码字段都不进备份。运行时缓存和用量统计（`usage.json`、scan-cache、成本账本等）也不备份。

## 远端目录里有什么

插件只写自己的四个文件，不改动目录里的其他内容：

- `dsh-profile-sync.json`：机器可读的清单（依赖、bundle、全部配置行、启用状态、设定文件索引），还原时读取它。
- `dsh-plugin-settings.json`：插件设定文件的内容（JSON 内嵌 base64）；没有这类文件时不生成。
- `cordis.patch.yml`：profile 原始备份，可选。
- `README.md`：给人看的说明。

## 使用

1. 打开 **设置 → WebDAV 同步**，填服务器地址、远端目录、用户名、密码（或应用专用密码）。目录需要已在 WebDAV 服务里存在（插件不会创建目录）。
2. 可先点 **测试连通性**：分别报告服务器、认证、目录、是否已有备份。
3. 点 **查看这次会备份什么** 核对行数、设定文件列表，再点 **上传到 WebDAV**。
4. 换机器：装好本插件，填同样的地址、账号和远端目录，点 **读取远端备份并比对**，确认差异后 **执行还原**。

支持的 WebDAV 服务：坚果云（服务器 `https://dav.jianguoyun.com/dav/`，用户名是注册邮箱，密码用账户安全里生成的**应用密码**）、Nextcloud/ownCloud（`https://your-host/remote.php/dav/files/<用户名>/`）、群晖、Alist 等。需要支持 `PROPFIND`、`GET`、`PUT`。

## 还原时做什么

还原默认四件事全开（可在页面取消勾选，保存为默认值）：

1. **写回插件配置**：通过 Host 的 `configEditor.edit()` 逐行写回；会校验、保持文件里其他行与注释不动。
2. **合并编辑器够不到的行**：本机未安装插件的覆盖行、内置插件的 `insert` 行（`@deepseek-ai/*`，如 MCP 客户端）、只带 `disabled` 开关的行，由插件直接合并进 `cordis.patch.yml`。合并基于 YAML 文档节点，保留注释与 `!!js` 等自定义 tag；写前把原文件留为 `.bak-<时间戳>`。未安装插件的覆盖行会留在 patch 里等对应 bundle 安装后生效；第三方插入行不会凭空写入，会在结果里列为失败并说明原因。
3. **同步插件启用状态**：通过 `pluginManager.setPluginEnabled(entryId)`，按 `entryId` 精确匹配，只改状态不同的插件。
4. **恢复插件设定文件**：按白名单写回 `DSH_HOME`；与本机相同的文件不重写，不同的先留 `.bak-<时间戳>` 再替换。

**安装本机缺少的包** 也默认开启：通过 `pluginManager.installBundle()` 调用 pnpm，较慢，而且依赖里若含本机路径或内网地址会失败并逐条报告。失败不会影响其他还原步骤。

**整体覆盖 patch 文件** 是单独的按钮，属于最后手段：用远端原文替换本机 `cordis.patch.yml`，会丢掉本机独有的行，执行前留 `.bak-<时间戳>`。

还原完成后部分改动要重启 DSH 才生效（合并进 patch 的行一定需要）。

## 自动上传

开启后每 N 小时检查一次（默认 24，可设 1–720），到期在后台备份一次。关闭时插件不做任何自动操作。

## 权限与边界

- 只访问你填写的 WebDAV 服务器地址及其远端目录下的四个文件；不会请求 GitHub 或其他第三方。
- 网络走 Node `fetch`；直连失败且检测到 `HTTPS_PROXY`/`HTTP_PROXY` 时，尝试用 `undici` 的 `ProxyAgent`。
- 所有路由只接受同源 loopback 请求（`/dsh-webdav-sync/*`）。
- WebDAV 密码保存在 DSH 凭据存储（键 `dsh-webdav-sync/password`），也可用环境变量 `DSH_WEBDAV_SYNC_PASSWORD`；界面只显示掩码，浏览器端拿不到明文。
- 备份文件是明文 JSON（设定文件以 base64 内嵌，不是加密），请使用私有的 WebDAV 目录。
- 自动上传失败只记在状态里，不弹窗打断。

## 已知限制

- 远端目录必须已存在。
- 只覆盖白名单里的插件设定文件；其他第三方插件放在 `DSH_HOME` 的私有文件不会被备份，需要时把路径加进 `SETTINGS_ENTRIES`。
- 凭据、API key、登录状态不在备份范围。
- 第三方插入行（`name` 不是 `@deepseek-ai/*` 的 `insert` 行）需要先装好对应插件包再还原，否则跳过并报告。
- 活插件拒绝的配置（如上游改了 schema）不会被绕过写入原始 patch，失败原因逐行显示。
- `!!js` 值在 JSON 清单里是求值后的文本；需要原样表达式时用 `cordis.patch.yml` 原文或整体覆盖。

## 开发

仓库布局：`dsh-webdav/` 下直接是包文件与 `tests/`。

```bash
node tests/run.mjs           # WebDAV 传输、设置、上传、还原、路由围栏（20 项）
node tests/run-complete.mjs  # 完整配置：缺插件行、插入行、禁用开关、设定文件、YAML 合并、旧版兼容（11 项）
```

测试使用本地模拟 WebDAV 服务器（`tests/mock_dav.py`，需要 Python 3 与 PyYAML）与临时 profile，不需要真实账号。`TEST_PYTHON` 可指定 Python 解释器；`run-complete.mjs` 需要从本机 DSH profile 借用 `yaml` 包做 YAML 文档合并，按 `DSH_PROFILE_DIR` → `DSH_HOME/profiles/desktop` → `~/.dsh/profiles/desktop` 的顺序查找。`index.js` 是 Host 半（路由、WebDAV 传输、快照、还原），`client.js` 是浏览器半（`settings.section` 里的一项）。

### 发布

```bash
cd dsh-webdav-sync
npm pack --pack-destination ..   # 生成 dsh-webdav-sync-<version>.tgz
```

把 tgz 放到仓库的 `DeepSeek Harness/Plugin/dsh-webdav/releases/`，同步包文件与 `tests/`，并更新本 README 里的安装命令版本号。

## 许可

MIT。
