# 自媒体内容工作台

一个为自媒体内容策划准备的多用户本地 Web 应用原型，包含每日新闻、博主库、创作者画像、栏目策划和脚本生成。

## 能力

- 每日抓取 RSS/Atom 新闻源，按关键词过滤、去重并保存为 JSONL。
- 用 CSV 维护博主库与高表现内容案例，记录可借鉴的结构、钩子和表达手法。
- 根据外貌呈现、性格特点和镜头表现力匹配内容形式，并策划固定、引流、测试三类栏目。
- 在栏目下沉淀选题，选题确认后生成内容脚本；可结合新闻与案例给出创作简报。
- 工作台博主库只需添加主页链接，自动提取公开页面资料；配置 AI 后可继续总结内容领域与表达特点。
- 将每日内容保存在 `data/` 和 `outputs/`，可纳入 Git 版本管理。
- 所有网页用户只能通过 Beagle 身份注册和登录，首次验证后自动建立独立空间；用户名和密码登录已关闭。
- `/admin` 管理后台仅对 `ADMIN_USERNAMES` 或 `ADMIN_BEAGLE_USERIDS` 指定的账号开放，可查看各账号的身份与工作区资料；不显示密码或密码哈希。
- 每位创作者可建立固定、引流、测试三类栏目，在栏目下维护受众需求、核心角度、开场钩子和选题。
- 每个用户可连接自己的 AI API Key，用于 AI 对话、栏目建议、选题、博主识别、视频分析和脚本生产；未连接时仍可使用结构化脚本草稿。
- 脚本生成会读取当前账号博主库可用的公开摘要和本地新闻库中匹配的线索，并结合栏目类型、目标、测试假设及创作者视频分析建议；工作流定义见 `docs/内容生产工作流.md`。
- 短视频在浏览器端处理，仅把最多 4 帧画面与录音发送给已配置的 AI 服务；原始视频不上传、不保存。

## 快速开始

需要 Python 3.11+、Node.js 20+ 和 npm。

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
npm ci
npm run build:beagle-auth
cp .env.example .env
python app.py
```

打开 `http://127.0.0.1:5000`，点击“用 Beagle 注册 / 登录”并在 Beagle 窗口确认。本站以 Beagle 公共身份标识关联工作区，不接触身份私钥。设置 `.env` 中 `BEAGLE_AUTH_ORIGINS` 为地址栏中的完整来源；上线时使用 HTTPS 域名。登录后在“我的 AI”中填写用户自己的 AI API Key 、服务商和模型名称。内置 OpenAI、DeepSeek、Gemini、豆包、通义千问和智谱 GLM。切换服务商会填入默认模型，可改成账号已开通的模型 ID。火山方舟使用自定义推理接入点时，可填写其接入点 ID。千问预设使用中国内地接口，部署者可通过 `AI_COMPATIBLE_ENDPOINTS` 的 `qwen` 项配置北京工作空间专属地址。部署者可通过 `AI_COMPATIBLE_ENDPOINTS` 添加使用 Bearer 认证与 Chat Completions 协议的可信 HTTPS 服务商或模型网关。Key 会用稳定的 `SECRET_KEY` 加密后保存在用户记录中，页面和管理员接口不会返回 Key；更换 `SECRET_KEY` 前应先迁移并重新加密这些设置。每位用户承担所选服务商的 API 费用。视频画面需要视觉模型，只有 OpenAI 配置会调用语音转写。先保存创作者画像，再录制最多 15 秒短视频并明确勾选 AI 分析授权。摄像头只在本机浏览器页面中录制，服务端只收到抽取的 JPEG 帧和音频转写所需的录音。

回声 AI 陪伴应用可读取当前登录账号的「我喜欢的博主」。默认允许本机 4173 端口，通过其他地址运行回声时可配置 `ECHO_COMPANION_ORIGINS`。

配置模型服务后也可使用 CLI：

```bash
python -m src.cli fetch
python -m src.cli brief --persona "理性、犀利、真诚" --appearance "利落、亲和" --camera-presence "表达自然，节奏稳"
```

`brief` 会生成包含内容形式匹配、固定/引流/测试栏目策划、每栏候选选题和一个拍摄脚本的结构化提示词。不传 `--topic` 时，会自动选择新闻库里最新的一条作为脚本主题。性格关键词必填，外貌呈现、镜头表现力和受众可选；缺少的信息会标记待补充，不会凭空推断。需要自动生成成稿时，设置 `OPENAI_API_KEY` 和 `OPENAI_MODEL`，然后使用 `python -m src.cli generate --persona "理性、犀利、真诚" --camera-presence "表达自然，节奏稳"`。

## Beagle 身份与视频分析

- Beagle 签名由 `@decentnetwork/peer` 在服务端验证；单次 nonce 有效期 120 秒并只能使用一次。本站只保存公共 userid 和可变的个人资料提示，不保存 Beagle 密钥。
- 用户会话使用 HTTP-only、SameSite=Lax Cookie 和 CSRF 校验。首次 Beagle 登录自动建号；同一身份后续登录回到原工作区。用户名/密码登录和旧版登录入口已关闭。
- `data/content_app.sqlite3` 为本地数据库，并被 Git 忽略。数据库中保存 Beagle userid 与本站自己的创作者画像、喜欢的博主和分析文本。
- 请在 `.env` 设置长期稳定的随机 `SECRET_KEY`。网页中的 AI 功能读取当前用户加密保存的 Key 和模型；服务器级 `OPENAI_API_KEY` 只供独立 CLI 命令 `python -m src.cli generate` 使用。
- 在 `.env` 的 `ADMIN_USERNAMES` 或 `ADMIN_BEAGLE_USERIDS` 中配置管理员。显示名称不授予管理员权限。不要把管理员配置或 `.env` 提交到公开仓库。
- 分析前需用户主动勾选授权并点击按钮；浏览器本地抽取 4 帧画面，录音仅用于转写与表达建议。视频文件本身不会发给服务器或写入磁盘。
- 只用本人或获得授权的创作者视频。分析只描述画面可观察的呈现和表达表现，不推断身份、健康等个人属性。API 分析会产生模型调用费用，按 OpenAI API 账户规则计费。
- Beagle 私钥保留在用户设备；丢失本地身份密钥后，Beagle 没有密码重置流程。不要把本站的 `SECRET_KEY`、数据库或 `node_modules` 提交到公开仓库。

## 每日运行

- macOS/Linux 可用 cron：每天 08:00 执行 `python -m src.cli daily`。
- Windows 可用任务计划程序，目标命令同上。
- RSS 源、主题关键词和输出时区在 `config.yaml` 设置。

## 工作流

1. 建立博主画像，记录外貌呈现、性格特点、镜头表现力和目标受众。
2. 结合画像匹配内容方向与表达形式，建立固定、引流、测试三类栏目，并记录目标和形式。
3. 在栏目下建立选题，补充受众需求、核心角度和开场钩子。
4. `fetch` 获取新闻并归档来源、发布时间和抓取时间，为选题提供线索。
5. 在工作台为选题生成拍摄脚本；配置模型密钥可生成完整成稿，否则生成可编辑脚本框架。
6. 复盘表现，调整栏目与选题，并把优质作品回填到案例库。

## 数据

- `data/news.jsonl`：历史新闻记录（按 URL 去重）。
- `data/bloggers.csv`：博主画像与可借鉴的内容特征。
- `data/columns.csv`：固定、引流、测试栏目规划表。
- `data/topics.csv`：栏目下的选题库。
- `data/examples.csv`：优质案例、链接、表现和拆解。
- `data/content_app.sqlite3`：本地多用户数据（由应用自动创建，不提交到 Git）。
- `outputs/`：每日简报和草稿。

## GitHub

本地仓库可以直接用 `git init` 初始化。连接 GitHub 后创建空仓库，再运行：

```bash
git remote add origin git@github.com:OWNER/REPO.git
git push -u origin main
```

不要把 `.env`、密钥或私人账号数据提交到仓库。
# Beagle 身份登录

所有网页用户必须使用 Beagle 身份登录；首次签名验证成功后自动创建本站创作者空间。本站保存 Beagle 公共 userid 和个人资料提示，不保存用户私钥。旧版用户名/密码登录入口已关闭。

启动 Flask 前安装并构建浏览器端登录 SDK：

```sh
npm ci
npm run build:beagle-auth
.venv/bin/python app.py
```

将 `BEAGLE_AUTH_ORIGINS` 设为地址栏中的完整来源，例如 `https://studio.example.com`；本地开发时需与 `HOST`、`PORT` 保持一致。给 Beagle 用户开放管理后台时，将其 Beagle `userid` 加入 `ADMIN_BEAGLE_USERIDS`；昵称不会授予任何权限。

## 服务访问与未来资产门槛

目前创作者工作台免费使用，不要求绑定钱包，也不查询链上资产。后续启用资产门槛前，需要先确定链、资产合约地址或 Mint、最低持有数量，以及链上查询不可用时如何处理。届时通过 Beagle 个人资料中已绑定的钱包及其签名证明来验证，不在本站连接钱包，也不接收钱包私钥；Beagle 官方服务指南建议分别验证钱包证明与当前资产余额。
