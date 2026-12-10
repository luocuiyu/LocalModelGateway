# PrivateServe

0.7.0 起桌面控制台采用中文侧边导航与独立页面：总览展示运行摘要和快捷入口；“来源与账号”管理 WorkBuddy、多来源状态和扩展上游；“模型池”管理自定义分组；“模型目录”按来源和厂商以卡片展示模型、倍率、上下文与测试结果；“API 密钥”“操作指引”和“软件更新”各有专页。应用使用用户提供的图标与樱粉、深紫主题。现有本机 API 路径、模型 ID 和配置文件保持兼容。0.7.1 起可在“界面设置”中选择字体与界面字号，设置即时生效并保存在本机。

“来源与账号”页可在连接概况、WorkBuddy 账号和扩展上游三个面板间切换；“模型目录”筛选后每页显示 6 个模型，可用上一页、下一页浏览，一键测试全部仍覆盖完整目录。

本机运行的 Windows 模型 API 网关。CLI 使用本机 API Key 调用 Kilo、AMD Radeon 等免费模型，也可接入 WorkBuddy。运行、模型目录和 API 服务都不需要 DSH。

## 夸克 KBot

“来源与账号”的“连接概况”提供“连接夸克 KBot”按钮。已安装夸克的电脑会打开 KBot 登录页；在夸克浏览器里完成登录后点击“刷新目录”，即可使用 `kbot/` 开头的 7 个聊天模型。软件会显示当前账号的可用额度、5 小时及 7 天剩余额度。未安装夸克时，界面提供官方下载入口。KBot 的登录与请求签名依赖夸克浏览器内核，因此需要安装夸克；仅有普通浏览器 Cookie 不能完成调用。

KBot 支持 OpenAI Chat Completions 和 Anthropic Messages 的文本对话，流式与非流式均可用。KBot 接入基于 [magpie-quark-kbot](https://github.com/Johorion/magpie-quark-kbot) 的 MIT 许可代码，许可文件位于 `kbot-adapter/LICENSE`。KBot 的接口和签名方式是非公开协议，可能随夸克更新变化。

## 启动

安装版：从 [GitHub Releases](https://github.com/luocuiyu/PrivateServe/releases) 下载并运行安装包，之后从开始菜单打开。桌面窗口会启动本机 API 服务。点击窗口右上角的关闭按钮会隐藏到系统托盘，API 服务继续运行；双击托盘图标可重新打开，右键托盘图标选择“退出并停止服务”才会结束由桌面程序启动的服务。

源码运行：需要 Node.js 20 或更新版本，执行 `npm install` 和 `npm start`。双击 `start.cmd` 可单独启动网页版后台。

服务只监听 `127.0.0.1`。管理页可以生成、重新生成和撤销 API Key；完整 Key 会在弹窗中显示，用户复制后自行关闭。旧 Key 无法找回，可以重新生成，但重新生成后旧 Key 立即失效。Key 的 SHA-256 摘要保存在 `%USERPROFILE%\.local-model-gateway\api-keys.json`，原始 Key 不落盘。

## CLI 配置

支持 Anthropic Messages API：

```text
ANTHROPIC_BASE_URL=http://127.0.0.1:8780
ANTHROPIC_API_KEY=<在管理页生成的 Key>
```

客户端可使用 `GET /v1/models` 和 `POST /v1/messages`。模型 ID 来自已连接的上游目录，也支持 `config.json` 里的别名映射。

“上游模型”页先按 WorkBuddy、Kilo 免费模型、Free-LLM Router、本机 OpenCode 分类，再按模型厂商分组。WorkBuddy 还可切换国内版、国际版；厂商下拉框可进一步筛选，搜索范围随来源、区域和厂商联动。厂商明确时显示对应品牌图标；无法确认归属的模型放在“未标明厂商”并使用通用图标。模型以卡片展示，每个模型都可点击“测试”，软件会发送一条简短请求并显示可用状态、耗时或上游错误。
模型列表显示上游提供的积分倍率、最大输入与输出 token 数；上游未提供倍率时显示“未提供”，不会推断成免费。
显示名称后也会附上已知倍率，例如 `模型名称 · x1.00`；上游未提供倍率时不追加。
每个模型 ID 后的复制图标可一键复制完整 ID（包括 `cn/` 或 `global/` 前缀）。
“一键测试全部”会以最多两个并发请求测试当前目录中的全部模型，并实时显示进度与结果汇总。

大部分厂商图标选自 [Lobe Icons](https://github.com/lobehub/lobe-icons) `@lobehub/icons-static-svg` 1.106.0，按 MIT 许可证随安装包附带；许可证见 `vendor-icons/LOBEHUB-LICENSE.txt`。Particle AI 与 Recursive AI 的图标取自各自官网 [Particle](https://particle.ai/) 和 [Recursive](https://recursive.com/)；自动路由与未标明厂商使用本项目绘制的通用图标。

OpenAI Chat Completions 兼容入口为 `POST http://127.0.0.1:8780/v1/chat/completions`，Base URL 填 `http://127.0.0.1:8780/v1`，API Key 填管理页生成的 Key。该入口目前会先收集上游回复，再返回流式格式；长回复的首字延迟较高。

## Kilo 免费模型

借鉴 [dsh-our-free-model](https://github.com/Ebony-Vinyl/dsh-our-free-model) 使用的 Kilo 公开免费模型通道，网关直接连接 Kilo API，不通过 DSH、本机插件进程或插件 Key。可用模型从上游实时读取，仅显示 `isFree` 模型；数量和可用性以当前上游返回为准。

模型 ID 以 `kilo/` 为前缀，例如 `kilo/kilo-auto/free`。同一把本机 API Key 可通过 Anthropic Messages 或 OpenAI Chat Completions 调用。两种格式的流式输出均可使用；Anthropic 请求会转换成 Kilo 的 OpenAI Chat 格式。模型目录中的“测试”会发送一条短请求；限额或网络错误会显示在测试结果里。

Kilo 免费模型无需上游 Key，但需要联网。上游公开目录标注免费模型的提示词可能被记录或用于改进服务，请勿提交敏感信息。

## AMD Radeon 免费模型

借鉴 [dsh-amd-free-model](https://github.com/jiuge613/dsh-amd-free-model) 的公开免费模型识别方法，网关直接连接 AMD Radeon Token Factory，不运行 DSH 插件。模型 ID 以 `amd/` 开头。目录从 AMD 的 `public_free` 分区实时读取，并逐个核对模型详情的免费分区、免费端点和共享 API 属性；付费专用实例不进入模型列表。AMD 目录可在未配置 Key 时浏览。

使用前在“来源与账号”的“连接概况”打开“获取免费 Key”，登录 AMD 账号生成 Key，再粘贴到软件中保存。软件会先调用 AMD 模型接口验证 Key，成功后将其保存在 `%USERPROFILE%\.local-model-gateway\amd-api-key.json`，不会向本机 CLI 显示。CLI 继续使用软件生成的本机 API Key，可通过 OpenAI Chat Completions 或 Anthropic Messages 请求 AMD 模型；流式响应直接转发。模型测试会发送一条短请求。AMD 公开目录中的积分数值是相对用量，并非本软件展示的积分倍率，因此倍率列显示“未提供”。

## 本机 OpenCode 免费模型

需要本机安装并已配置 OpenCode CLI。网关会自动启动一个只监听随机本机端口的 OpenCode 服务，使用临时密码连接，退出网关时关闭该服务。模型列表从本机 OpenCode 获取，只显示其已连接的免费文本模型。模型 ID 以 `opencode/` 开头，例如 `opencode/mimo-v2.6-flash-free`。CLI 仍使用本软件生成的 API Key 和原有 Base URL。

OpenCode 免费模型通过本机 OpenCode 的会话 API 调用，避免直接从外部客户端访问免费推理接口而收到 `429 FreeUsageLimitError`。支持 OpenAI Chat Completions 和 Anthropic Messages 的纯文本请求；响应会在 OpenCode 完成生成后一次性返回，流式请求也会在完成后发送结果。目前不支持客户端工具调用、图片或文件，遇到这类请求会明确报错。每次请求使用独立临时会话并在结束后删除；OpenCode 在独立临时工作目录运行，禁用命令执行、文件写入和联网工具。上游自身的免费额度和限流仍然适用。

## Free-LLM Router

安装包内置 [Free-LLM Router](https://github.com/nejib1/Free-LLM) 1.3.0 的本地服务和模型目录。启动网关时会在随机本机端口启动 Router，不需要另外安装 Node、DSH 或单独运行 Router。管理页的“配置 Free-LLM 供应商 Key”会打开 Router 自带的本地管理页；可以添加 Groq、Gemini、OpenRouter 等供应商的免费 Key。Router 会将这些 Key 加密保存在 `%USERPROFILE%\.local-model-gateway\free-llm\`。没有供应商 Key 时，目录中仍可列出 Router 当前可用的访客模型和 `auto` 自动路由配置；具体可用性与额度由上游决定。

Free-LLM 模型使用 `free-llm/` 前缀，例如 `free-llm/auto`、`free-llm/auto:coding`。CLI 继续使用本软件生成的 API Key 和原有 Base URL，可调用 Anthropic Messages、OpenAI Chat Completions 和 OpenAI Responses (`POST /v1/responses`)；软件内部再转发到 Router。`free-llm/auto` 会按 Router 的策略选择模型，失败时尝试其他可用免费上游。模型测试结果显示当前一次实际请求的状态。供应商 Key 不写入本机网关的 Key 列表，也不会随模型列表返回。

## 多来源模型池

借鉴 [XDTrees/dsh-xdpool](https://github.com/XDTrees/dsh-xdpool) 的模型链路思路，软件在“模型池”页提供独立的多来源模型池。原有已选模型保留在“默认组”，最多 12 个；可另建最多 8 个自定义分组，每组最多 12 个模型。创建分组时自行指定调用 ID 后缀，例如填写 `coding` 就得到 `pool/coding`；分组卡片可一键复制。添加至少一个上游模型后，便可把这个 ID 直接填入 CLI 的模型栏。调用 ID 创建后固定，重命名仅改变显示名称。已接入的 WorkBuddy、Kilo、Free-LLM Router、OpenCode、夸克 KBot、AMD Radeon 和扩展上游模型都可加入。自定义组内每次请求轮换起始模型，失败时尝试组内下一个；可用 `pool/<分组 ID>` 单独调用。`pool/auto` 覆盖默认组及所有自定义组，可选“默认组优先”或“分组轮换”，并在组内轮询、失败时继续尝试其他模型。模型目录会在各分组下显示其成员。CLI 沿用本机 API Key；流式响应开始后不能中途换源。

此功能由本软件独立实现，不安装或运行 DSH 插件。XD Pool 仓库中的 77 家供应商目录并不表示这些模型都能免费调用；其中多数需要各自的 Key，有些还需要付费。当前模型池只使用本软件实际接入、且由用户加入的模型。配置保存在 `%USERPROFILE%\.local-model-gateway\source-pool.json`。

### 扩展上游来源

在“来源与账号”的“扩展上游”中可选择 OpenRouter、Groq、Cerebras、Mistral、DeepSeek、Together AI、Fireworks AI、Hugging Face、Ollama、LM Studio、llama.cpp 模板，或填写自定义 OpenAI 兼容接口。输入来源的 API Key 后，点击“保存并获取模型”，软件会请求该来源的 `GET /models`，把实际返回的模型列入“模型目录”的“扩展上游”分类。如果来源没有模型目录，可手动填写其模型 ID。模型使用 `ext/<来源 ID>/<上游模型 ID>`，例如 `ext/openrouter/某模型 ID`；可直接通过本机 API Key 调用，也可加入 `pool/auto`。模型测试会发送短请求以验证实际调用。部分来源需要账号、额度或付费，添加来源本身不代表其模型已经可用。

上游 Key 保存在 `%USERPROFILE%\.local-model-gateway\external-upstreams.json`，管理接口只返回是否已配置 Key，不回传明文。此功能参考 [XD Pool](https://github.com/XDTrees/dsh-xdpool) 的聚合来源思路，独立于 DSH 运行；当前支持 OpenAI 兼容上游，不包含 XD Pool 的全部登录渠道或供应商注册表。

## WorkBuddy 凭据

WorkBuddy 是可选来源。在“来源与账号”的“WorkBuddy 账号”页选择国内版或国际版，点击“添加账号”，在打开的网页完成登录。软件会自动等待授权、保存自己的访问令牌和刷新令牌，并在到期前尝试续期；无需读取桌面端的加密凭据文件，也无需运行或安装 DSH。登录链接 10 分钟后过期。

“WorkBuddy 账号”页的账号池显示国内版和国际版的账号列表、最近请求状态及故障切换次数。可开启“启用多账号”和“自动轮换”，并通过区域选择和“添加账号”继续登录；也可给账号命名或移除。关闭自动轮换后，用“指定”选择该区域的默认账号。关闭多账号时，已保存的其他账号不会删除，默认模型只走指定账号。

同一区域启用自动轮换时，请求按账号轮换；遇到 401、402、403、429 或连接失败，会在尚未向 CLI 返回内容前尝试下一个账号。模型目录也会在当前账号读取失败时尝试其他账号。已经开始返回流式内容的请求不会中途切换账号。WorkBuddy 模型名称以 `【自动轮换池】` 或 `【账号名称】` 开头；多账号模式下还列出每个账号的专属模型 ID（例如 `cn/<账号 ID>/<模型 ID>`），选择这种 ID 会固定使用该账号，不受自动轮换开关影响。旧的 `cn/<模型 ID>` 和 `global/<模型 ID>` 继续可用。

“WorkBuddy 账号”页同时显示国内版与国际版指定账号的剩余积分、总额和套餐明细；多账号积分不会相加。刷新目录时重新读取。未登录或上游积分接口不可用时，会分别显示该地区的错误，不影响其他来源。

仍可手动导入包含 `auth.accessToken` 和 `auth.refreshToken` 明文字符串的旧版凭据 JSON。凭据保存在 `%USERPROFILE%\.local-model-gateway\workbuddy-vault\`。桌面端新版 `.info` 文件含 `$wbEncrypted` 加密对象，不能直接导入。未登录时，其他模型来源及本机 API Key 功能照常工作。

API Key 是本地网关凭据，与 WorkBuddy 上游登录凭据分开。每个请求通过 `Authorization: Bearer <key>` 或 `x-api-key: <key>` 校验。

## 数据与配置

- `config.json`：监听端口、默认区域和模型别名。
- `%USERPROFILE%\.local-model-gateway\api-keys.json`：仅保存本地 API Key 的哈希和展示元数据。
- `%USERPROFILE%\.local-model-gateway\workbuddy-vault\`：可选的 WorkBuddy 凭据，按国内版和国际版分目录保存。
- `%USERPROFILE%\.local-model-gateway\workbuddy-pool.json`：账号池开关、指定账号和显示名称。
- `%USERPROFILE%\.local-model-gateway\amd-api-key.json`：AMD Radeon 上游 API Key。
- `%USERPROFILE%\.local-model-gateway\free-llm\`：Free-LLM Router 的加密供应商 Key、目录缓存与状态。
- `%USERPROFILE%\.local-model-gateway\source-pool.json`：多来源模型池的模型顺序与分配方式。

## 更新

桌面程序启动后会自动检查更新；发现新版本时在右上角显示提示，可立即下载、点“×”或“稍后”关闭，也会在 5 秒后自动收起。“软件更新”区域仍可手动检查、下载并重启安装更新。更新配置指向 GitHub 仓库 `luocuiyu/PrivateServe`；该仓库和带安装包的 Release 发布后，更新功能才能取得新版本。旧版软件仍使用旧仓库地址，GitHub 仓库更名的重定向将它指向新仓库。构建安装包使用 `npm run dist`。

应用 ID 与 `%USERPROFILE%\.local-model-gateway\` 数据目录沿用旧版，以便升级后继续使用已有的本机 Key、账号和模型池配置。

## 当前边界

- 目前接入 Kilo 公开免费模型、本机 OpenCode 免费模型、Free-LLM Router、AMD Radeon、夸克 KBot 和可选的 WorkBuddy；多来源模型池可以路由这些已接入的来源。
- WorkBuddy 的 OpenAI Chat Completions 流式响应仍会先收集完整上游回复；Kilo 的流式响应直接透传。
- 更新代码已接入，正式更新依赖新软件的 GitHub Releases 发布渠道。
