# 自媒体内容工作台

一个以 RSS 新闻源 + 博主资料库 + 人设关键词生成流程为核心的本地内容工作流。

## 能力

- 每日抓取 RSS/Atom 新闻源，按关键词过滤、去重并保存为 JSONL。
- 用 CSV 维护博主库与高表现内容案例，记录可借鉴的结构、钩子和表达手法。
- 根据外貌呈现、性格特点和镜头表现力匹配内容形式，并策划固定、引流、测试三类栏目。
- 在栏目下沉淀选题，选题确认后生成内容脚本；可结合新闻与案例给出创作简报。
- 将每日内容保存在 `data/` 和 `outputs/`，可纳入 Git 版本管理。

## 快速开始

需要 Python 3.11+。

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
cp .env.example .env
python -m src.cli fetch
python -m src.cli brief --persona "理性、犀利、真诚" --appearance "利落、亲和" --camera-presence "表达自然，节奏稳"
```

`brief` 会生成包含内容形式匹配、固定/引流/测试栏目策划、每栏候选选题和一个拍摄脚本的结构化提示词。不传 `--topic` 时，会自动选择新闻库里最新的一条作为脚本主题。性格关键词必填，外貌呈现、镜头表现力和受众可选；缺少的信息会标记待补充，不会凭空推断。需要自动生成成稿时，设置 `OPENAI_API_KEY` 和 `OPENAI_MODEL`，然后使用 `python -m src.cli generate --persona "理性、犀利、真诚" --camera-presence "表达自然，节奏稳"`。

## 每日运行

- macOS/Linux 可用 cron：每天 08:00 执行 `python -m src.cli daily`。
- Windows 可用任务计划程序，目标命令同上。
- RSS 源、主题关键词和输出时区在 `config.yaml` 设置。

## 工作流

1. 建立博主画像，记录外貌呈现、性格特点、镜头表现力和目标受众。
2. 结合画像匹配内容方向与表达形式，策划固定栏目、引流栏目、测试栏目。
3. 为每个栏目持续积累选题，补充受众需求、切入角度与验证状态。
4. `fetch` 获取新闻并归档来源、发布时间和抓取时间，为选题提供线索。
5. 选定选题后生成拍摄脚本，检查事实、来源、版权和平台格式再发布。
6. 复盘表现，调整栏目与选题，并把优质作品回填到案例库。

## 数据

- `data/news.jsonl`：历史新闻记录（按 URL 去重）。
- `data/bloggers.csv`：博主画像与可借鉴的内容特征。
- `data/columns.csv`：固定、引流、测试栏目规划表。
- `data/topics.csv`：栏目下的选题库。
- `data/examples.csv`：优质案例、链接、表现和拆解。
- `outputs/`：每日简报和草稿。

## GitHub

本地仓库可以直接用 `git init` 初始化。连接 GitHub 后创建空仓库，再运行：

```bash
git remote add origin git@github.com:OWNER/REPO.git
git push -u origin main
```

不要把 `.env`、密钥或私人账号数据提交到仓库。
