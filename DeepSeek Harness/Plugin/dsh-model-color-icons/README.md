# dsh-model-color-icons

给 DeepSeek Harness（DSH）的模型选择器显示彩色品牌图标的独立插件。

## 做什么

安装后无需设置。在 **dsh-claude-style** 自绘的模型选择器（一级列表与「更多模型」二级列表）中：

- 带独立彩色图层的品牌标记在浅色和深色主题下都显示官方品牌色：DeepSeek 蓝色鲸鱼、Kimi 蓝色点缀、MiniMax 粉橙渐变、Qwen 紫渐变、腾讯混元蓝青渐变等。
- 只有单色/合并图层的标志（OpenAI、GLM 等）保持其原始绘制方式。

插件只向页面注入两条 `display` 样式规则（针对 `.dsh-claude-model-combine` 下的彩色/单色图层），不改动 `dsh-claude-style` 的任何文件、布局或交互。

## 为什么做成独立插件

`dsh-claude-style` 原本在深色主题下隐藏彩色图层、改显示单色图层。直接修改它的 `lib/client.js` 会在插件升级、重装或修复安装时被覆盖。本插件通过 DSH 正常的插件通道加载，主题插件升级不会影响它。

## 安装

线上安装（推荐）：

```bash
dsh plugin --profile desktop add https://raw.githubusercontent.com/Syzygy33/Agent/main/DeepSeek%20Harness/Plugin/dsh-model-color-icons/releases/dsh-model-color-icons-1.0.1.tgz
```

或在 DSH 桌面端：打开 **插件** 页面，点 **添加插件**，填入上面的 tgz 地址；也可以选择本地 `releases/dsh-model-color-icons-1.0.1.tgz` 安装包。安装后在插件列表中确认出现「模型彩色图标」并处于开启状态。

插件没有第三方依赖，不需要构建或 `pnpm install`；只注入前端样式，安装后立即生效。

## 生效范围与限制

- 需要配合 Claude 风格皮肤的模型选择器使用（`dsh-claude-style` 设置中 `modelPicker` 默认为开启）。若关闭 `modelPicker` 或换用其他主题，本插件不会改变原生下拉。
- 依赖 `dsh-claude-style 0.25.0` 的类名 `.dsh-claude-model-combine`、`.dsh-combine-mark-color`、`.dsh-combine-mark-mono`。如果主题插件未来改名这些结构，样式可能失效，需要更新选择器。
- 已在 `dsh 0.4.0-rc.2` 的桌面端、浅色主题（规则效果与皮肤原有浅色显示一致）和深色主题（实测截图）下验证；其他 DSH 版本未实测。
- 不声明 `engines.dsh` 宿主要求，可加载到任意 DSH 版本；仅已在 `dsh 0.4.0-rc.2` 实测。
- 不联网、不读写任何存储、不申请权限。

## 关闭与卸载

- 在插件页关闭「模型彩色图标」开关：注入的 `<style>` 被移除，模型图标恢复为各级主题原本的显示。
- 在插件页删除该插件：同时移除安装记录。

## 目录结构

| 文件 | 作用 |
|---|---|
| `package.json` | 插件清单：包名、版本、bundle 补丁、浏览器端声明、导出与文件列表 |
| `cordis.patch.yml` | 插入插件行 `dsh-model-color-icons` |
| `index.js` | Host 半体，无逻辑 |
| `client.js` | 浏览器半体：通过 `ctx.effect` 注入并在卸载时移除样式表 |
| `locale/zh.json`、`locale/en.json` | 插件页显示的标题与描述 |
| `icon.svg` | 插件图标 |
| `releases/dsh-model-color-icons-1.0.1.tgz` | `npm pack` 生成的安装包，与仓库线上安装地址对应 |

## 许可与致谢

MIT。模型选择器及品牌图层素材来自 [dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)（Nwflower）；本插件只注入显示规则，不分发其代码或素材。
