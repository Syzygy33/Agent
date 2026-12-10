# dsh-gist-sync

把当前 DSH profile 的插件清单和每个插件的配置备份到一个**私有 GitHub Gist**，换机器时一键还原。

## 安装

```bash
dsh plugin --profile desktop add https://raw.githubusercontent.com/Syzygy33/Agent/main/DeepSeek%20Harness/Plugin/dsh-gist/releases/dsh-gist-sync-1.0.1.tgz
```

装完需要重启 DSH（宿主半改动）。之后刷新页面，在 **设置 → Gist 同步** 找到它。

## 它备份什么

| 内容 | 来源 | 说明 |
| --- | --- | --- |
| 已安装依赖与版本 | profile 的 `package.json` 的 `dependencies` | 还原时可选择安装本机缺少的包 |
| 已选 bundle | `package.json` 的 `dsh.profile.bundles` | 决定还原后插件层是否启用 |
| 每个插件行的配置 | Host 的 `configEditor`（权威） | 只记录显式覆盖过的行，不记录继承来的默认值 |
| 插件启用状态 | Host 的 `pluginManager` | 可选同步 |
| `cordis.patch.yml` 原文 | profile 目录 | 可选，仅用于人工比对或最后手段的整体覆盖 |

**不备份凭据。** GitHub token 存在 DSH 凭据存储里；各插件的 API key 本来就各留本机，不进备份。

## 使用

1. 打开 **设置 → Gist 同步**。
2. 填 GitHub token（classic 勾 `gist`，或 fine-grained 勾 Gists 读写）。
3. **不用先保存就能测**：把 token 粘进输入框，直接点 **测试连通性**。Host 用这个草稿跑一次检查，用完就丢，不写进任何文件——所以可以先用错的试、确认它能报错，再换正确的保存。
4. gist id 留空，点 **上传到 gist**：插件会新建一个私有 gist 并记住 id；之后再上传就是更新同一个 gist。
5. 换机器：装好本插件、填同一个 token 和 gist id，点 **读取 gist 内容并比对**，确认差异后 **执行还原**。

上传前可以先点 **查看这次会备份什么**（再点一次收起），确认要备份的插件行数量与配置来源。

### 测试连通性

依次检查三件事，每件单独报告，因为它们的修法不同：

| 检查 | 失败时说明什么 |
| --- | --- |
| 网络 | 连不上 `api.github.com`（代理、DNS、断网） |
| token | 401：token 无效或已过期 |
| gist | 404：gist id 不存在，或 token 没有 gist 权限 |

gist id 留空时显示「跳过」而不是失败——第一次上传本来就会新建。结果里会标明这次测的是**草稿**还是**已保存**的 token，因为草稿通过不代表已保存的那个也对。

已保存的 token 直接显示在输入框里，用实心圆掩码（`ghp_YV●●●●●●●●●●●●DFWU`）：只露前 6 位和后 4 位，中间是固定的圆点而不是排版省略号。掩码放在 placeholder 而不是 value 里，所以输入框的值始终为空——一打字就替换掉掩码而不是拼接，保存时也不会把掩码当成 token 提交。

## 还原的三条路径

- **写回插件配置**（默认开）：通过 Host 的 `configEditor.edit()` 逐行写回。它会校验、保持文件里其他行与注释不动，比手改 YAML 安全。
- **同步插件启用状态**（默认开）：通过 `pluginManager.setPluginEnabled()`。只改状态确实不同的插件。
- **安装本机缺少的包**（默认关）：通过 `pluginManager.installBundle()` 调用 pnpm，慢且会改动依赖，所以默认关。

**整体覆盖 patch 文件** 是单独的按钮，属于最后手段：它用远端原文替换本机 `cordis.patch.yml`，会丢掉本机独有的行，只在确认要完全对齐另一台机器时使用，执行前会留 `.bak-<时间戳>`。

## 自动上传

开启后每 N 小时检查一次（默认 24），到期在后台备份一次。关闭时插件不做任何自动操作，也不会定时发请求。

## 权限与边界

- 只请求两个域名：`api.github.com`（gist 读写）和 gist 的 `raw_url`（文件被截断时）。
- 网络走 Node 的 `fetch`；检测到 `HTTPS_PROXY` / `HTTP_PROXY` 时会用 undici 的 `ProxyAgent`。
- 所有路由只接受同源 loopback 请求（`/dsh-gist-sync/*`），与 Host 自身的路由策略一致。
- 备份文件是明文 JSON，写进**私有** gist；不要把 gist 改成 public。
- 自动上传失败只记在状态里，不会弹窗打断你。

## 已知限制

- 只能还原到**已存在**的插件行：本机没装的插件，其配置会列在「本机没有的插件行」里并跳过，需先安装对应插件。
- 值里含 `!!js` 表达式或自定义 YAML tag 时，`cordis.patch.yml` 原文可以正常备份，但配置行以 `configEditor` 读到的求值结果为准。
- 两个 profile 同名行结构不同（例如上游改了 schema）时，写回会被 `configEditor` 的校验拒绝，失败原因逐行显示。
- 一个 gist 可以被多处共用：本插件只写自己的三个文件（`dsh-profile-sync.json`、`cordis.patch.yml`、`README.md`），不删除别的内容。

## 开发

代码分两半：`index.js` 是 Host 半（路由、Gist 传输、快照、还原），`client.js` 是浏览器半（`settings.section` 里的一页）。

```bash
# 全部测试（需要 Chrome 做布局与像素测量）
pwsh test/run-all.ps1

# 或逐个跑；解析回退路径要用真实 profile 的 yaml
GSYNC_TEST_MODULES="$DSH_HOME/profiles/desktop/node_modules" node test/smoke.mjs
```

| 套件 | 覆盖 |
| --- | --- |
| `smoke` | 路由围栏、设置读写、快照计数 |
| `transport` | GitHub 请求形状、截断回退、错误映射（fetch 打桩） |
| `restore` | 还原语义：写回、跳过、逐行失败、启用状态 |
| `connectivity` | 连通性四种失败 + token 掩码 |
| `client` | 浏览器半的 loader 注册与本地化标签 |
| `feedback` | 每个操作区的成功/失败反馈落在哪 |
| `layout-stability` | 点按钮不能让页面跳 |
| `no-flash` | 点按钮不能让别的按钮一起变暗 |
| `pixel-stability` | 按钮上方区域三态逐像素一致 |

## 许可

MIT。