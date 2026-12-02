"""Multi-user creator planning app with isolated SQLite workspaces."""

from __future__ import annotations

import base64
import json
import os
import re
import secrets
import sqlite3
import urllib.error
import urllib.request
from functools import wraps
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from flask import Flask, flash, g, jsonify, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
load_dotenv(ROOT / ".env")

app = Flask(__name__)
app.secret_key = os.getenv("SECRET_KEY", "") or secrets.token_urlsafe(48)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("COOKIE_SECURE", "0") == "1",
    MAX_CONTENT_LENGTH=7 * 1024 * 1024,
)
DB_PATH = Path(os.getenv("DATABASE_PATH", str(DATA / "content_app.sqlite3")))
if not DB_PATH.is_absolute():
    DB_PATH = ROOT / DB_PATH


def db() -> sqlite3.Connection:
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(_error: BaseException | None = None) -> None:
    connection = g.pop("db", None)
    if connection is not None:
        connection.close()


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH)
    connection.execute("PRAGMA foreign_keys = ON")
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS creator_profiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            platform TEXT NOT NULL DEFAULT '',
            audience TEXT NOT NULL DEFAULT '',
            appearance TEXT NOT NULL DEFAULT '',
            personality TEXT NOT NULL DEFAULT '',
            camera_presence TEXT NOT NULL DEFAULT '',
            analysis TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS favorite_bloggers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            platform TEXT NOT NULL DEFAULT '',
            profile_url TEXT NOT NULL DEFAULT '',
            niche TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_creator_profiles_user ON creator_profiles(user_id);
        CREATE INDEX IF NOT EXISTS idx_favorite_bloggers_user ON favorite_bloggers(user_id);
        """
    )
    connection.commit()
    connection.close()


def csrf_token() -> str:
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]


def require_csrf() -> None:
    sent = request.headers.get("X-CSRF-Token") or request.form.get("csrf_token", "")
    if not sent or not secrets.compare_digest(sent, session.get("csrf_token", "")):
        raise ValueError("页面验证已过期，请刷新后重试。")


def login_required(fn: Any) -> Any:
    @wraps(fn)
    def wrapped(*args: Any, **kwargs: Any) -> Any:
        if "user_id" not in session:
            if request.path.startswith("/api/"):
                return jsonify(error="请先登录。"), 401
            return redirect(url_for("index"))
        return fn(*args, **kwargs)

    return wrapped


@app.after_request
def security_headers(response: Any) -> Any:
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; "
        "script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; "
        "base-uri 'self'; frame-ancestors 'none'"
    )
    return response


@app.get("/")
def index() -> Any:
    token = csrf_token()
    if "user_id" not in session:
        return render_template("index.html", user=None, csrf_token=token, profiles=[], favorites=[])
    user = db().execute("SELECT username FROM users WHERE id = ?", (session["user_id"],)).fetchone()
    if not user:
        session.clear()
        return redirect(url_for("index"))
    profiles = db().execute(
        "SELECT * FROM creator_profiles WHERE user_id = ? ORDER BY id DESC", (session["user_id"],)
    ).fetchall()
    favorites = db().execute(
        "SELECT * FROM favorite_bloggers WHERE user_id = ? ORDER BY id DESC", (session["user_id"],)
    ).fetchall()
    return render_template(
        "index.html", user=user, csrf_token=token, profiles=profiles, favorites=favorites
    )


@app.post("/register")
def register() -> Any:
    try:
        require_csrf()
    except ValueError as exc:
        flash(str(exc), "error")
        return redirect(url_for("index", mode="register"))
    username = request.form.get("username", "").strip()
    password = request.form.get("password", "")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,40}", username):
        flash("用户名需为 3–40 位字母、数字、下划线、点或短横线。", "error")
        return redirect(url_for("index", mode="register"))
    if len(password) < 10:
        flash("密码至少需要 10 个字符。", "error")
        return redirect(url_for("index", mode="register"))
    try:
        cur = db().execute(
            "INSERT INTO users(username, password_hash) VALUES (?, ?)",
            (username, generate_password_hash(password, method="pbkdf2:sha256:600000")),
        )
        db().commit()
    except sqlite3.IntegrityError:
        flash("这个用户名已被使用。", "error")
        return redirect(url_for("index", mode="register"))
    session.clear()
    session["user_id"] = cur.lastrowid
    csrf_token()
    return redirect(url_for("index"))


@app.post("/login")
def login() -> Any:
    try:
        require_csrf()
    except ValueError as exc:
        flash(str(exc), "error")
        return redirect(url_for("index"))
    username = request.form.get("username", "").strip()
    user = db().execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    if not user or not check_password_hash(user["password_hash"], request.form.get("password", "")):
        flash("用户名或密码不正确。", "error")
        return redirect(url_for("index"))
    session.clear()
    session["user_id"] = user["id"]
    csrf_token()
    return redirect(url_for("index"))


@app.post("/logout")
@login_required
def logout() -> Any:
    try:
        require_csrf()
    except ValueError as exc:
        flash(str(exc), "error")
    session.clear()
    return redirect(url_for("index"))


@app.get("/api/profiles")
@login_required
def list_profiles() -> Any:
    rows = db().execute(
        "SELECT * FROM creator_profiles WHERE user_id = ? ORDER BY id DESC", (session["user_id"],)
    ).fetchall()
    return jsonify([dict(row) for row in rows])


@app.post("/api/profiles")
@login_required
def create_profile() -> Any:
    try:
        require_csrf()
        payload = request.get_json(force=True)
        name = str(payload.get("name", "")).strip()
        if not name or len(name) > 100:
            raise ValueError("请填写博主名称（最多 100 个字符）。")
        fields = [
            str(payload.get(key, "")).strip()[:2000]
            for key in ("platform", "audience", "appearance", "personality", "camera_presence")
        ]
        cur = db().execute(
            """INSERT INTO creator_profiles
            (user_id, name, platform, audience, appearance, personality, camera_presence)
            VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (session["user_id"], name, *fields),
        )
        db().commit()
        return jsonify(id=cur.lastrowid), 201
    except (ValueError, TypeError) as exc:
        return jsonify(error=str(exc)), 400


@app.delete("/api/profiles/<int:profile_id>")
@login_required
def delete_profile(profile_id: int) -> Any:
    try:
        require_csrf()
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    cur = db().execute(
        "DELETE FROM creator_profiles WHERE id = ? AND user_id = ?",
        (profile_id, session["user_id"]),
    )
    db().commit()
    if not cur.rowcount:
        return jsonify(error="找不到这位博主。"), 404
    return jsonify(ok=True)


@app.post("/api/favorites")
@login_required
def add_favorite() -> Any:
    try:
        require_csrf()
        payload = request.get_json(force=True)
        name = str(payload.get("name", "")).strip()
        if not name or len(name) > 100:
            raise ValueError("请填写博主名称。")
        values = [
            name,
            str(payload.get("platform", "")).strip()[:100],
            str(payload.get("profile_url", "")).strip()[:500],
            str(payload.get("niche", "")).strip()[:200],
            str(payload.get("notes", "")).strip()[:1000],
        ]
        cur = db().execute(
            """INSERT INTO favorite_bloggers
            (user_id, name, platform, profile_url, niche, notes) VALUES (?, ?, ?, ?, ?, ?)""",
            (session["user_id"], *values),
        )
        db().commit()
        return jsonify(id=cur.lastrowid), 201
    except (ValueError, TypeError) as exc:
        return jsonify(error=str(exc)), 400


@app.delete("/api/favorites/<int:favorite_id>")
@login_required
def delete_favorite(favorite_id: int) -> Any:
    try:
        require_csrf()
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    cur = db().execute(
        "DELETE FROM favorite_bloggers WHERE id = ? AND user_id = ?",
        (favorite_id, session["user_id"]),
    )
    db().commit()
    if not cur.rowcount:
        return jsonify(error="找不到这位博主。"), 404
    return jsonify(ok=True)


def post_json(url: str, payload: dict[str, Any], api_key: str) -> dict[str, Any]:
    request_body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=request_body,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as response:
        return json.loads(response.read().decode("utf-8"))


def transcribe_audio(audio_b64: str, api_key: str) -> str:
    audio = base64.b64decode(audio_b64, validate=True)
    if not audio or len(audio) > 2 * 1024 * 1024:
        raise ValueError("录音大小超出限制（最多 2 MB）。")
    boundary = "----CodexClip" + secrets.token_hex(12)
    parts = []
    for name, value in (("model", os.getenv("OPENAI_TRANSCRIPTION_MODEL", "gpt-transcribe")),):
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode())
    parts.append(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"sample.webm\"\r\nContent-Type: audio/webm\r\n\r\n".encode()
        + audio
        + b"\r\n"
    )
    body = b"".join(parts) + f"--{boundary}--\r\n".encode()
    req = urllib.request.Request(
        "https://api.openai.com/v1/audio/transcriptions",
        data=body,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as response:
        result = json.loads(response.read().decode("utf-8"))
    return str(result.get("text", "")).strip()


@app.post("/api/analyze")
@login_required
def analyze_profile() -> Any:
    try:
        require_csrf()
        payload = request.get_json(force=True)
        if not payload.get("consent"):
            raise ValueError("请先确认授权将短视频抽取的画面帧和录音发送给 AI 服务分析。")
        profile_id = int(payload.get("profile_id", 0))
        profile = db().execute(
            "SELECT * FROM creator_profiles WHERE id = ? AND user_id = ?",
            (profile_id, session["user_id"]),
        ).fetchone()
        if not profile:
            return jsonify(error="找不到这位博主。"), 404
        api_key = os.getenv("OPENAI_API_KEY", "")
        if not api_key:
            return jsonify(error="尚未配置 OPENAI_API_KEY。管理员需在服务器 .env 中配置后才能进行 AI 分析。"), 503
        frames = payload.get("frames", [])
        if not isinstance(frames, list) or not 1 <= len(frames) <= 4:
            raise ValueError("请录制短视频后重试；最多分析 4 帧画面。")
        image_content = []
        for frame in frames:
            if not isinstance(frame, str) or not frame.startswith("data:image/jpeg;base64,"):
                raise ValueError("收到的画面格式不正确。")
            encoded = frame.split(",", 1)[1]
            decoded = base64.b64decode(encoded, validate=True)
            if len(decoded) > 500_000:
                raise ValueError("单张画面过大，请降低录制画质后重试。")
            image_content.append({"type": "input_image", "image_url": frame, "detail": "low"})
        audio_b64 = str(payload.get("audio_base64", ""))
        transcript = transcribe_audio(audio_b64, api_key) if audio_b64 else "未提供清晰录音，仅根据画面分析。"
        prompt = f"""你是短视频创作者定位顾问。请用友好、尊重、可执行的中文给建议。

博主提供的资料：
- 名称：{profile['name']}
- 平台：{profile['platform'] or '未说明'}
- 受众：{profile['audience'] or '待进一步了解'}
- 本人描述的外貌/视觉呈现：{profile['appearance'] or '未提供'}
- 性格关键词：{profile['personality'] or '未提供'}
- 镜头表现力自述：{profile['camera_presence'] or '未提供'}
- 短视频转写文本：{transcript or '无清晰语音内容'}

根据短视频画面中可观察的穿搭/风格呈现、镜头交流、姿态、动作和表情节奏，判断哪些内容表达形式更容易发挥其优势。
只描述画面可观察特征和表达表现；不要推断或评价年龄、种族、健康状况、性取向、身份、性格真实性或颜值高低。画面不能证明的性格特点请以“待本人确认”标记。不要把画面身份与账号身份匹配起来。

输出：1) 观察到的表达优势和可改善项；2) 推荐的 3 种内容形式及理由；3) 固定栏目、引流栏目、测试栏目各 1 个，并说明测试假设；4) 每个栏目 2 个适配选题；5) 一段 30–60 秒示例脚本；6) 拍摄建议。避免把建议描述为客观的成功保证。
"""
        model_input = [{"type": "input_text", "text": prompt}, *image_content]
        result = post_json(
            "https://api.openai.com/v1/responses",
            {"model": os.getenv("OPENAI_MODEL", "gpt-6.2-astra"), "input": [{"role": "user", "content": model_input}]},
            api_key,
        )
        output = "\n".join(
            block.get("text", "")
            for item in result.get("output", [])
            if item.get("type") == "message"
            for block in item.get("content", [])
            if block.get("type") == "output_text"
        ).strip()
        if not output:
            raise ValueError("AI 服务没有返回分析结果，请稍后重试。")
        db().execute(
            "UPDATE creator_profiles SET analysis = ? WHERE id = ? AND user_id = ?",
            (output[:20000], profile_id, session["user_id"]),
        )
        db().commit()
        return jsonify(analysis=output, transcript=transcript)
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:1000]
        return jsonify(error=f"AI 服务请求失败（HTTP {exc.code}）。请检查服务器密钥和模型配置。", detail=detail), 502
    except (urllib.error.URLError, TimeoutError):
        return jsonify(error="连接 AI 服务超时，请稍后重试。"), 502
    except (json.JSONDecodeError, TypeError, KeyError) as exc:
        return jsonify(error="分析结果格式异常，请稍后重试。"), 502


@app.errorhandler(413)
def request_too_large(_error: Any) -> Any:
    return jsonify(error="请求内容过大，请录制更短的视频后重试。"), 413


init_db()


if __name__ == "__main__":
    app.run(host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "5000")), debug=False)
