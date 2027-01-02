# dsh-model-color-icons

给 DeepSeek Harness（DSH）的模型选择器显示彩色品牌图标、支持按住模型拖动排序，并在选择器按钮上显示当前模型的品牌图标的独立插件。

## 功能

### 1. 彩色品牌图标

安装后无需设置。在 **dsh-claude-style** 自绘的模型选择器（一级列表与「更多模型」二级列表）中：

- 带独立彩色图层的品牌标记在浅色和深色主题下都显示官方品牌色：DeepSeek 蓝色鲸鱼、Kimi 蓝色点缀、MiniMax 粉橙渐变、Qwen 紫渐变、腾讯混元蓝青渐变等。
- 只有单色/合并图层的标志（OpenAI、GLM 等）保持其原始绘制方式。
- 模型名前的品牌图标右侧额外留出 `4px` 间距，图标与模型名之间不会贴得太紧。

### 2. 按住模型拖动排序

- 在模型行上按住左键约 **220ms** 进入拖拽状态；鼠标或触控笔按住后**移动超过 5px 也会立即进入拖动**，不必等满长按时间。触摸保持长按 220ms，方便手指直接滑动列表。
- 拖动时被按住的**原行本身**直接跟随指针移动（不创建脱离弹层的克隆副本），图标与模型名之间的间距、字体度量保持不变；其他行以 160ms 过渡平滑让出插入空位。位置按整数像素、每帧一次写入，拖动期间关闭滚动锚定，避免文字抖动或列表回跳。
- 拖到列表上下边缘附近会自动滚动，越靠近边缘滚动越快。
- 松手即落位并保存顺序。**轻点（短按）仍是选择模型**；按住后未拖动就松开不会误选模型，拖拽结束后的点击也会被忽略。
- 拖动过程中按 `Esc` 取消本次排序，恢复拖动前顺序，不会关闭选择器。
- 排序在**同一组同级模型行之间**生效：不会把模型拖过分组标题、分隔线或「更多模型」入口。一级列表与「更多模型」列表中可见的同级模型分块都支持同级换位。
- 自定义顺序保存在当前浏览器/桌面端的 `localStorage` 键 `dsh-model-color-icons:model-order:v1`（只包含排序用到的模型标识数组，不含会话或账号信息），皮肤重绘列表后会自动按此顺序排回；新出现的模型按皮肤默认顺序排在未指定位置。想恢复默认排序，清除该 `localStorage` 键后重新打开选择器即可。

### 3. 选择器按钮显示模型品牌图标

- 底部输入区的模型选择器按钮（`.dsh-claude-model-btn`）原本只有文字，没有图标。本插件从模型列表中取当前模型那一行的品牌图标（`.dsh-claude-model-combine`），插到按钮文字前面，与列表中的图标是同一个节点样式，彩色规则同样生效。
- 图标尺寸与列表内一致：`width: 1.05em; height: 1cap; margin-right: 4px`，高度约等于旁边文字的大写字高，不会显得比文字大。
- 切换模型、列表重建、皮肤重绘时自动同步；列表里还没有渲染出对应模型行时不显示图标，打开过一次选择器后会自动补上。

### 4. 上下文占用指示器悬停反馈

- 保留模型选择器右侧上下文占用圆环旁的百分比文字，不做隐藏。
- 阴影只跟随鼠标悬停：只要鼠标悬停在该圆环/占用按钮（`[data-dsh-claude-meter-ring] > button`）上，圆环图标外圈就显示**正圆形**的悬停底色光环和小半径阴影（模糊半径 `1.5px`）——点开详情面板后鼠标仍留在图标上时阴影保持不消失；鼠标一旦离开图标，即使面板仍展开，阴影也立即消失。面板单纯展开但鼠标未悬停时不显示常驻阴影。
- 直接锁定按钮本身（`[data-dsh-claude-meter-ring] > button`）为 `24px × 24px`、`padding: 0`、`border-radius: 50% !important` 并显式设置 `corner-shape: round !important`（抵消 DSH 主题默认的 `corner-shape: squircle` 超椭圆效果，保证几何上是真正的正圆而非方圆角），用 `justify-content: center` 让圆环图标居中。

插件只注入样式规则与前端交互脚本，不修改 `dsh-claude-style` 的任何文件。

## 为什么做成独立插件

`dsh-claude-style` 原本在深色主题下隐藏彩色图层、改显示单色图层。直接修改它的 `lib/client.js` 会在插件升级、重装或修复安装时被覆盖。本插件通过 DSH 正常的插件通道加载，主题插件升级不会影响它。

## 安装

线上安装（推荐）：

```bash
dsh plugin --profile desktop add https://raw.githubusercontent.com/Syzygy33/Agent/main/DeepSeek%20Harness/Plugin/dsh-model-color-icons/releases/dsh-model-color-icons-1.3.10.tgz
```

或在 DSH 桌面端：打开 **插件** 页面，点 **添加插件**，填入上面的 tgz 地址；也可以选择本地 `releases/dsh-model-color-icons-1.3.10.tgz` 安装包。安装后在插件列表中确认出现「模型彩色图标」并处于开启状态。

插件没有第三方依赖，不需要构建或 `pnpm install`；前端代码随 DSH 加载立即生效。

## 生效范围与限制

- 需要配合 Claude 风格皮肤的模型选择器使用（`dsh-claude-style` 设置中 `modelPicker` 默认为开启）。若关闭 `modelPicker` 或换用其他主题，本插件不会改变原生下拉。
- 依赖 `dsh-claude-style 0.25.0` 的类名与模型目录服务：彩色图标依赖 `.dsh-claude-model-combine`、`.dsh-combine-mark-color`、`.dsh-combine-mark-mono`；排序依赖 `.dsh-claude-model-option`、`.dsh-claude-model-popover` 等结构以及 `modelDirectories` 目录快照；按钮图标依赖 `.dsh-claude-model-btn`、`.dsh-claude-model-btn-label`、`.dsh-claude-model-option`、`.dsh-claude-model-combine`。如果主题插件未来改动这些结构，对应功能可能需要更新。
- 刷新页面后如果模型列表尚未渲染进 DOM，选择器按钮上的图标要等第一次打开选择器、列表行出现后才会显示。
- 「更多模型」是虚拟滚动列表：拖拽在可见同级行/分块内调整显示顺序；键盘方向键导航仍可能按皮肤内部索引顺序移动。
- 已在 `dsh 0.4.0-rc.2` 的桌面端、浅色主题（规则效果与皮肤原有浅色显示一致）和深色主题（实测截图）下验证；其他 DSH 版本未实测。
- 不声明 `engines.dsh` 宿主要求，可加载到任意 DSH 版本；仅已在 `dsh 0.4.0-rc.2` 实测。
- 插件自身不发起网络请求、不申请额外权限；唯一读写存储的是上述排序 `localStorage` 键。

## 关闭与卸载

- 在插件页关闭「模型彩色图标」开关：注入的 `<style>`、事件监听和观察器被移除，选择器按钮上由本插件插入的图标被移除；已经移动过的当前 DOM 顺序会在皮肤下一次重绘时回到皮肤默认顺序（如需彻底清空已保存顺序，请同时清除上述 `localStorage` 键）。
- 在插件页删除该插件：同时移除安装记录。

## 目录结构

| 文件 | 作用 |
|---|---|
| `package.json` | 插件清单：包名、版本、bundle 补丁、浏览器端声明、导出与文件列表 |
| `cordis.patch.yml` | 插入插件行 `dsh-model-color-icons` |
| `index.js` | Host 半体，无逻辑 |
| `client.js` | 浏览器半体：通过 `ctx.effect` 注入彩色样式，挂载/清理按住拖动排序，并把列表中的品牌图标同步到选择器按钮 |
| `locale/zh.json`、`locale/en.json` | 插件页显示的标题与描述 |
| `icon.svg` | 插件图标 |
| `releases/dsh-model-color-icons-1.3.10.tgz` | `npm pack` 生成的安装包，与仓库线上安装地址对应 |

## 许可与致谢

MIT。模型选择器及品牌图层素材来自 [dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)（Nwflower）；本插件不修改或分发其代码与素材，只在运行时注入显示规则，并读取、克隆页面已渲染的品牌图标节点用于按钮显示。
