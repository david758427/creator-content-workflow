# 自媒体内容工作台

一个为自媒体内容策划准备的多用户本地 Web 应用原型，包含每日新闻、博主库、创作者画像、栏目策划和脚本生成。

## 能力

- 每日抓取 RSS/Atom 新闻源，按关键词过滤、去重并保存为 JSONL。
- 用 CSV 维护博主库与高表现内容案例，记录可借鉴的结构、钩子和表达手法。
- 根据外貌呈现、性格特点和镜头表现力匹配内容形式，并策划固定、引流、测试三类栏目。
- 在栏目下沉淀选题，选题确认后生成内容脚本；可结合新闻与案例给出创作简报。
- 工作台博主库只需添加主页链接，自动提取公开页面资料；配置 AI 后可继续总结内容领域与表达特点。
- 将每日内容保存在 `data/` 和 `outputs/`，可纳入 Git 版本管理。
- 用户注册后拥有独立空间；创作者画像、喜欢的博主和分析建议按账号隔离保存。
- `/admin` 管理后台仅对 `ADMIN_USERNAMES` 指定的账号开放，可查看各账号创建的画像、收藏博主、栏目、选题与脚本；不显示密码或密码哈希。
- 每位创作者可建立固定、引流、测试三类栏目，在栏目下维护受众需求、核心角度、开场钩子和选题。
- 选题可生成并保存拍摄脚本；配置 `OPENAI_API_KEY` 时调用模型结合创作者画像生成，未配置时提供待核实项清晰标注的结构化脚本草稿。
- 短视频在浏览器端处理，仅把最多 4 帧画面与录音发送给已配置的 AI 服务；原始视频不上传、不保存。

## 快速开始

需要 Python 3.11+。

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
cp .env.example .env
python app.py
```

打开 `http://127.0.0.1:5000` 注册账号。先保存创作者画像，再录制最多 15 秒短视频并明确勾选 AI 分析授权。摄像头只在本机浏览器页面中录制，服务端只收到抽取的 JPEG 帧和音频转写所需的录音。

配置模型服务后也可使用 CLI：

```bash
python -m src.cli fetch
python -m src.cli brief --persona "理性、犀利、真诚" --appearance "利落、亲和" --camera-presence "表达自然，节奏稳"
```

`brief` 会生成包含内容形式匹配、固定/引流/测试栏目策划、每栏候选选题和一个拍摄脚本的结构化提示词。不传 `--topic` 时，会自动选择新闻库里最新的一条作为脚本主题。性格关键词必填，外貌呈现、镜头表现力和受众可选；缺少的信息会标记待补充，不会凭空推断。需要自动生成成稿时，设置 `OPENAI_API_KEY` 和 `OPENAI_MODEL`，然后使用 `python -m src.cli generate --persona "理性、犀利、真诚" --camera-presence "表达自然，节奏稳"`。

## 本地账号与视频分析

- 账号密码使用 Werkzeug 的密码哈希保存；会话使用 HTTP-only、SameSite=Lax Cookie 和 CSRF 校验。
- `data/content_app.sqlite3` 为本地数据库，并被 Git 忽略。数据库中保存账号、用户自己的创作者画像、喜欢的博主和分析文本。
- 请在 `.env` 设置随机的 `SECRET_KEY`、`OPENAI_API_KEY` 和账户可用的 `OPENAI_MODEL`。默认分析模型为 `gpt-6.2-astra`，转写模型为 `gpt-transcribe`。
- 在 `.env` 的 `ADMIN_USERNAMES` 中填入以逗号分隔的管理员用户名，以开放管理后台。不要把管理员配置或 `.env` 提交到公开仓库。
- 分析前需用户主动勾选授权并点击按钮；浏览器本地抽取 4 帧画面，录音仅用于转写与表达建议。视频文件本身不会发给服务器或写入磁盘。
- 只用本人或获得授权的创作者视频。分析只描述画面可观察的呈现和表达表现，不推断身份、健康等个人属性。API 分析会产生模型调用费用，按 OpenAI API 账户规则计费。
- 这是本地原型。公开部署前还需 HTTPS、稳定随机密钥、数据库备份与账户管理策略；生产场景建议使用受管理的数据库和邮件验证/密码重置机制。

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
