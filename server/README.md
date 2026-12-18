# LISA local API bridge

This is the first online-AI backend layer for the LISA desktop/web studio.

## Setup (Windows PowerShell)

From the repository root:

```powershell
Copy-Item .env.example .env
notepad .env
```

Set these values in the local `.env` file:

```dotenv
ANTHROPIC_API_KEY=your_key_here
ANTHROPIC_MODEL=claude-sonnet-4-5
LISA_API_PORT=8765
```

Keep `.env` private. Never paste an API key into chat, source code, screenshots, or GitHub.

Start the local bridge:

```powershell
py -3.13 server.py
```

Health check: open http://127.0.0.1:8765/api/health

## Endpoints

- `GET /api/health`: local service status; never returns the API key.
- `POST /api/chat`: accepts a list of user/assistant messages and returns `{ "reply": "..." }`.
- `POST /api/vision`: accepts a single image only after an explicit `consent: true` request. The frame is sent to the configured online model for a description and is not saved.

The server binds to loopback only. It has a 5 MB request limit, a restricted local-origin allowlist, and does not log request bodies. It does not execute shell commands or control files. Those capabilities will be added only through a separate allowlisted, confirmation-based action layer.

## Privacy and cost

Chat text and camera frames are sent to the configured online AI provider. Do not submit private or sensitive material. Camera analysis is request-only, not continuous or background recording. Provider usage may incur charges under the API account's pricing.
