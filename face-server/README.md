# Tejovex Face Recognition Server

FastAPI server used by the app's face-recognition attendance flow
(`src/attendance/faceApi.ts`). Detects faces with OpenCV's SSD detector and
computes embeddings with ArcFace (w600k_r50) via onnxruntime.

## Setup

```bash
cd face-server
python -m venv venv
venv\Scripts\activate        # Windows; use `source venv/bin/activate` on macOS/Linux
pip install -r requirements.txt
copy .env.example .env       # then fill in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
```

`SUPABASE_SERVICE_ROLE_KEY` must be the **legacy JWT-format** service role
key (three dot-separated segments) — `supabase-py` 2.4.6 doesn't accept the
newer `sb_secret_...` format.

## Run

```bash
python -m uvicorn main:app --reload --port 8000
```

On first request, `~180 MB` of models (OpenCV SSD face detector + ArcFace
ONNX) are downloaded automatically into `models/` (gitignored).

Point the app at this server via `EXPO_PUBLIC_FACE_SERVER_URL` in the
project's `.env` (defaults to `http://10.0.2.2:8000`, the Android emulator's
alias for the host machine's `localhost`).

## Host

`docker-compose.yml` runs the server at `https://face.tejovexai.in` on the
Hostinger VPS, beside n8n. It builds from `master` on GitHub, so push first.

1. Point `face.tejovexai.in` at the VPS with an A record.
2. In hPanel, open the VPS's Docker Manager and create a project from
   `docker-compose.yml`, with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
   in its environment.
3. Set `EXPO_PUBLIC_FACE_SERVER_URL=https://face.tejovexai.in` for the app
   build and make a new build.

## Endpoints

| Method | Path | Auth |
|---|---|---|
| `POST` | `/enroll` | caller's own `user_id` only; blocked if already enrolled and not HR-unlocked |
| `POST` | `/verify` | caller's own `user_id` only |
| `DELETE` | `/unenroll/{user_id}` | self or HR |
| `GET` | `/health` | none |

All of the above except `/health` require `Authorization: Bearer <supabase access token>`, verified against Supabase Auth on every request.
