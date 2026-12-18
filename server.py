"""Local-only API bridge for RAFI's LISA desktop agent.

The browser talks to this server on 127.0.0.1. API credentials stay in the
local .env file and are never returned to the browser. Camera frames are
processed only when the user explicitly submits one; frames are not saved.
"""
from __future__ import annotations

import base64
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
MAX_BODY = 5 * 1024 * 1024
ALLOWED_ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173"}
SYSTEM_PROMPT = (
    "You are LISA, the personal AI assistant built for RAFI. "
    "Reply naturally in Bangla, Banglish, or English matching the user's language. "
    "Be clear, friendly, lightly humorous when appropriate, and honest about uncertainty. "
    "Do not claim to control the computer unless a permitted action actually ran."
)


def load_env() -> None:
    env_file = ROOT / ".env"
    if not env_file.exists():
        return
    for raw in env_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def json_bytes(value: object) -> bytes:
    return json.dumps(value, ensure_ascii=False).encode("utf-8")


def call_anthropic(messages: list[dict], *, image: dict | None = None) -> str:
    api_key = os.getenv("ANTHROPIC_API_KEY", "").strip()
    model = os.getenv("ANTHROPIC_MODEL", "claude-sonnet-4-5").strip()
    if not api_key:
        raise RuntimeError("ANTHROPIC_API_KEY is missing. Add it to the local .env file.")
    if not model:
        raise RuntimeError("ANTHROPIC_MODEL is missing from .env.")

    safe_messages = []
    for item in messages[-24:]:
        role = item.get("role")
        content = item.get("content")
        if role not in {"user", "assistant"} or not isinstance(content, str):
            continue
        if len(content) > 12000:
            raise ValueError("A chat message is too long (maximum 12,000 characters).")
        safe_messages.append({"role": role, "content": content})
    if image:
        if not safe_messages or safe_messages[-1]["role"] != "user":
            safe_messages.append({"role": "user", "content": "Describe what is visibly happening in this camera frame. Avoid guessing identity or sensitive traits."})
        text_part = safe_messages[-1]["content"]
        safe_messages[-1]["content"] = [
            {"type": "text", "text": text_part or "Describe the visible scene and what activity may be happening. State uncertainty; do not identify people."},
            {"type": "image", "source": {"type": "base64", "media_type": image["media_type"], "data": image["data"]}},
        ]

    payload = {
        "model": model,
        "max_tokens": 700,
        "system": SYSTEM_PROMPT,
        "messages": safe_messages,
    }
    request = Request(
        "https://api.anthropic.com/v1/messages",
        data=json_bytes(payload),
        headers={
            "content-type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=60) as response:
            result = json.loads(response.read(2_000_000).decode("utf-8"))
    except HTTPError as exc:
        detail = exc.read(4000).decode("utf-8", errors="replace")
        raise RuntimeError(f"AI provider returned HTTP {exc.code}: {detail}") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise RuntimeError(f"Could not reach the online AI service: {exc}") from exc

    parts = result.get("content", [])
    answer = "".join(p.get("text", "") for p in parts if p.get("type") == "text")
    if not answer:
        raise RuntimeError("The AI service returned an empty response.")
    return answer


class Handler(BaseHTTPRequestHandler):
    server_version = "LISA-Local/0.1"

    def log_message(self, fmt: str, *args: object) -> None:
        # Do not log chat text, camera data, or credentials.
        print(f"[LISA API] {self.address[0]} {self.command} {self.path}")

    def _send(self, status: int, value: object) -> None:
        body = json_bytes(value)
        self.send_response(status)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.send_header("cache-control", "no-store")
        self.send_header("x-content-type-options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self) -> dict:
        length = int(self.headers.get("content-length", "0"))
        if length < 1 or length > MAX_BODY:
            raise ValueError("Request body is empty or exceeds the 5 MB limit.")
        raw = self.rfile.read(length)
        value = json.loads(raw.decode("utf-8"))
        if not isinstance(value, dict):
            raise ValueError("Expected a JSON object.")
        return value

    def do_OPTIONS(self) -> None:
        origin = self.headers.get("origin", "")
        if origin not in ALLOWED_ORIGINS:
            self._send(403, {"error": "Origin not allowed."})
            return
        self.send_response(204)
        self.send_header("access-control-allow-origin", origin)
        self.send_header("access-control-allow-methods", "GET, POST, OPTIONS")
        self.send_header("access-control-allow-headers", "content-type")
        self.send_header("vary", "Origin")
        self.end_headers()

    def end_headers(self) -> None:
        origin = self.headers.get("origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("access-control-allow-origin", origin)
            self.send_header("vary", "Origin")
        super().end_headers()

    def do_GET(self) -> None:
        if self.path == "/api/health":
            self._send(200, {
                "ok": True,
                "service": "LISA local bridge",
                "provider_configured": bool(os.getenv("ANTHROPIC_API_KEY")),
            })
        else:
            self._send(404, {"error": "Not found."})

    def do_POST(self) -> None:
        try:
            body = self._read_body()
            if self.path == "/api/chat":
                messages = body.get("messages")
                if not isinstance(messages, list) or not messages:
                    raise ValueError("messages must be a non-empty array.")
                answer = call_anthropic(messages)
                self._send(200, {"reply": answer})
                return

            if self.path == "/api/vision":
                if body.get("consent") is not True:
                    self._send(400, {"error": "Camera analysis requires an explicit click/consent."})
                    return
                media_type = body.get("media_type")
                encoded = body.get("image")
                if media_type not in {"image/jpeg", "image/png", "image/webp"} or not isinstance(encoded, str):
                    raise ValueError("Provide a JPEG, PNG, or WebP image.")
                if len(encoded) > 4_500_000:
                    raise ValueError("Camera image is too large.")
                try:
                    raw_image = base64.b64decode(encoded, validate=True)
                except ValueError as exc:
                    raise ValueError("Camera image is not valid base64.") from exc
                if len(raw_image) > 3_500_000:
                    raise ValueError("Camera image is too large.")
                answer = call_anthropic(
                    [{"role": "user", "content": "Describe only what is visibly happening in this frame. What activity might the person be doing? Be cautious and ask a question if uncertain. Do not identify the person or infer sensitive traits."}],
                    image={"media_type": media_type, "data": encoded},
                )
                # The frame is processed in memory only; it is never written to disk.
                self._send(200, {"description": answer, "stored": False})
                return

            self._send(404, {"error": "Not found."})
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._send(400, {"error": str(exc)})
        except RuntimeError as exc:
            self._send(502, {"error": str(exc)})
        except Exception:
            self._send(500, {"error": "Unexpected local server error."})


if __name__ == "__main__":
    load_env()
    host = "127.0.0.1"
    port = int(os.getenv("LISA_API_PORT", "8765"))
    print(f"LISA local API running at http://{host}:{port}")
    print("Camera analysis is request-only; no frames are saved.")
    ThreadingHTTPServer((host, port), Handler).serve_forever()
