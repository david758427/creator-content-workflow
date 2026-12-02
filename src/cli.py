"""Command line for news collection and creator briefs."""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import feedparser
import yaml
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUTPUTS = ROOT / "outputs"


def load_config() -> dict[str, Any]:
    with (ROOT / "config.yaml").open(encoding="utf-8") as f:
        return yaml.safe_load(f)


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def fetch_news() -> int:
    config = load_config()
    path = DATA / "news.jsonl"
    articles = load_jsonl(path)
    seen = {item.get("url") for item in articles}
    terms = [str(term).casefold() for term in config.get("keywords", [])]
    fetched_at = datetime.now(timezone.utc).isoformat()
    added = 0
    failures: list[str] = []
    for feed in config.get("feeds", []):
        parsed = feedparser.parse(feed["url"])
        if parsed.bozo and not parsed.entries:
            failures.append(f"{feed['name']}: {parsed.bozo_exception}")
            continue
        for entry in parsed.entries[: int(config.get("max_articles_per_feed", 30))]:
            url = entry.get("link", "")
            title = re.sub(r"\s+", " ", entry.get("title", "")).strip()
            summary = re.sub(r"<[^>]+>", " ", entry.get("summary", ""))
            summary = re.sub(r"\s+", " ", summary).strip()
            if not url or url in seen or not title:
                continue
            searchable = f"{title} {summary}".casefold()
            if terms and not any(term in searchable for term in terms):
                continue
            item = {
                "title": title,
                "url": url,
                "source": feed["name"],
                "published": entry.get("published", entry.get("updated", "")),
                "fetched_at": fetched_at,
                "summary": summary[:1200],
            }
            articles.append(item)
            seen.add(url)
            added += 1
    with path.open("w", encoding="utf-8") as f:
        for item in articles:
            f.write(json.dumps(item, ensure_ascii=False) + "\n")
    print(f"新增 {added} 条新闻；累计 {len(articles)} 条，保存到 {path.relative_to(ROOT)}")
    for failure in failures:
        print(f"抓取失败：{failure}")
    return added


def read_csv(name: str) -> list[dict[str, str]]:
    with (DATA / name).open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def relevant_examples(topic: str) -> list[dict[str, str]]:
    examples = read_csv("examples.csv")
    terms = set(re.findall(r"[\w\u4e00-\u9fff]+", topic.casefold()))
    ranked = sorted(
        examples,
        key=lambda row: sum(
            term in " ".join(row.values()).casefold() for term in terms if len(term) > 1
        ),
        reverse=True,
    )
    return ranked[:5]


def choose_topic(requested: str | None) -> str:
    if requested and requested.strip():
        return requested.strip()
    articles = load_jsonl(DATA / "news.jsonl")
    articles.sort(key=lambda item: item.get("published", "") or item.get("fetched_at", ""), reverse=True)
    if not articles:
        raise SystemExit("主题未提供且新闻库为空。请先运行 `python -m src.cli fetch`，或传入 --topic。")
    return articles[0].get("title", "")


def create_prompt(
    persona: str,
    topic: str,
    appearance: str = "",
    camera_presence: str = "",
    audience: str = "",
) -> str:
    news = [x for x in load_jsonl(DATA / "news.jsonl") if any(
        word in (x.get("title", "") + x.get("summary", "")).casefold()
        for word in re.findall(r"[\w\u4e00-\u9fff]+", topic.casefold()) if len(word) > 1
    )]
    bloggers = read_csv("bloggers.csv")
    examples = relevant_examples(topic)
    selected_bloggers = bloggers[:8]
    profile = {
        "外貌与画面呈现": appearance or "待补充；不要自行推断",
        "性格关键词": persona,
        "镜头表现力": camera_presence or "待补充；不要自行推断",
        "目标受众": audience or "待补充",
    }
    return f"""# 内容创作任务

主题：{topic}

## 本次博主画像
{json.dumps(profile, ensure_ascii=False, indent=2)}

## 可核实的新闻线索
{json.dumps(news[:8], ensure_ascii=False, indent=2) if news else "暂无匹配新闻。请先核实可靠来源，不要编造事实。"}

## 博主库画像参考（若有，仅用于学习适配方式）
{json.dumps(selected_bloggers, ensure_ascii=False, indent=2)}

## 优质内容案例拆解
{json.dumps(examples, ensure_ascii=False, indent=2) if examples else "案例库暂无匹配案例。"}

## 输出要求
先判断画像信息是否充足。外貌只用于本人认可的视觉呈现与镜头形式匹配，不推断身份、能力或价值；缺失信息明确列为待补充。
第一部分为内容形式匹配：给出适合的形式及理由，说明如何发挥性格与镜头表现力，并列出不推荐或需试拍验证的形式。
第二部分为栏目策划，分别设计固定栏目、引流栏目、测试栏目。每个栏目写明栏目名、目标、目标受众、形式、更新节奏、固定模板和衡量指标；测试栏目还要写清假设与验证变量。
第三部分为栏目选题库：每个栏目提出 3 个候选选题，写明受众需求、核心观点、开头钩子、所需来源和优先级。新闻相关选题必须能回链到上方来源。
第四部分将指定主题（或最值得优先制作的选题）写成原创拍摄脚本：标题、时长、分段时间码、台词/旁白、动作与情绪提示、景别/机位、字幕或 B-roll、结尾互动或行动引导。
语言符合性格关键词。仅迁移案例中的结构、节奏或叙事技巧，不能复用其句子、独特比喻或未经核实的观点。
涉及新闻时注明来源链接与发布时间；区分事实、推断和观点。没有来源支持的具体事实标记“待核实”。默认面向中文社交平台，避免空泛夸张和虚构数据。最后附拍摄与发布前核查清单。
"""


def save_brief(
    persona: str,
    topic: str,
    appearance: str = "",
    camera_presence: str = "",
    audience: str = "",
) -> Path:
    topic = choose_topic(topic)
    OUTPUTS.mkdir(exist_ok=True)
    date = datetime.now().astimezone().strftime("%Y-%m-%d")
    slug = re.sub(r"[^\w\u4e00-\u9fff-]+", "-", topic).strip("-")[:36] or "content"
    path = OUTPUTS / f"{date}-{slug}.md"
    prompt = create_prompt(persona, topic, appearance, camera_presence, audience)
    path.write_text(prompt, encoding="utf-8")
    print(f"创作简报已保存：{path.relative_to(ROOT)}")
    return path


def generate(
    persona: str,
    topic: str,
    appearance: str = "",
    camera_presence: str = "",
    audience: str = "",
) -> Path:
    load_dotenv(ROOT / ".env")
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise SystemExit("缺少 OPENAI_API_KEY。请在 .env 中配置，或改用 brief 生成提示词。")
    from openai import OpenAI

    client = OpenAI(api_key=api_key)
    model = os.getenv("OPENAI_MODEL", "gpt-4.1-mini")
    topic = choose_topic(topic)
    response = client.responses.create(
        model=model,
        input=create_prompt(persona, topic, appearance, camera_presence, audience),
    )
    path = save_brief(persona, topic, appearance, camera_presence, audience)
    path.write_text(response.output_text + "\n", encoding="utf-8")
    print(f"成稿已生成：{path.relative_to(ROOT)}")
    return path


def main() -> None:
    parser = argparse.ArgumentParser(description="自媒体内容工作流")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("fetch", help="抓取 RSS 新闻")
    commands.add_parser("daily", help="抓新闻并输出今日选题速览")
    for command in ("brief", "generate"):
        sub = commands.add_parser(command, help="按人设和主题生成提示词/成稿")
        sub.add_argument("--persona", required=True, help="性格关键词，例如：理性、犀利、真诚")
        sub.add_argument("--topic", help="可选；不填时自动从最新新闻选择")
        sub.add_argument("--appearance", default="", help="博主本人认可的外貌/视觉呈现特征")
        sub.add_argument("--camera-presence", default="", help="镜头表现力：自然度、节奏、情绪感染力等")
        sub.add_argument("--audience", default="", help="目标受众；可选")
    args = parser.parse_args()
    if args.command == "fetch":
        fetch_news()
    elif args.command == "daily":
        fetch_news()
        today = datetime.now().astimezone().date().isoformat()
        latest = [a for a in load_jsonl(DATA / "news.jsonl") if a.get("fetched_at", "").startswith(today)]
        path = OUTPUTS / f"{today}-news.md"
        OUTPUTS.mkdir(exist_ok=True)
        lines = [f"# 新闻选题速览 · {today}", "", f"共 {len(latest)} 条新线索。", ""]
        for item in latest:
            lines += [f"## {item['title']}", f"- 来源：{item['source']} · {item['published'] or '时间未提供'}", f"- 链接：{item['url']}", f"- 摘要：{item['summary']}", ""]
        path.write_text("\n".join(lines), encoding="utf-8")
        print(f"今日速览已保存：{path.relative_to(ROOT)}")
    elif args.command == "brief":
        save_brief(args.persona, args.topic, args.appearance, args.camera_presence, args.audience)
    elif args.command == "generate":
        generate(args.persona, args.topic, args.appearance, args.camera_presence, args.audience)


if __name__ == "__main__":
    main()
