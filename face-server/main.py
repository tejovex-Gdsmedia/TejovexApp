import os
import io
import urllib.request
import zipfile
import numpy as np
from PIL import Image, ImageOps
import cv2
import onnxruntime as ort
from fastapi import FastAPI, File, UploadFile, Form, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

MODELS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models")
os.makedirs(MODELS_DIR, exist_ok=True)

SSD_PROTO_URL   = "https://raw.githubusercontent.com/opencv/opencv/master/samples/dnn/face_detector/deploy.prototxt"
SSD_WEIGHTS_URL = "https://github.com/opencv/opencv_3rdparty/raw/dnn_samples_face_detector_20170830/res10_300x300_ssd_iter_140000.caffemodel"
BUFFALO_L_URL   = "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip"

ANTI_SPOOF_URL  = "https://github.com/yakhyo/face-anti-spoofing/releases/download/weights/"

SSD_PROTO_PATH   = os.path.join(MODELS_DIR, "deploy.prototxt")
SSD_WEIGHTS_PATH = os.path.join(MODELS_DIR, "res10_300x300_ssd_iter_140000.caffemodel")
ARCFACE_PATH     = os.path.join(MODELS_DIR, "w600k_r50.onnx")

# Anti-spoofing models, and how much of the photo around the face each one looks at.
ANTI_SPOOF_MODELS = {"MiniFASNetV2.onnx": 2.7, "MiniFASNetV1SE.onnx": 4.0}

SIMILARITY_THRESHOLD = 0.40
# Average score for "real person". Raise it if photos get through, lower it if real people are refused.
LIVE_THRESHOLD = 0.50

face_detector: cv2.dnn.Net | None = None
arcface_session: ort.InferenceSession | None = None
anti_spoof: list[tuple[ort.InferenceSession, float]] = []


def _download(url: str, dest: str) -> None:
    print(f"  Downloading {os.path.basename(dest)} …")
    urllib.request.urlretrieve(url, dest)
    print(f"  Done: {os.path.basename(dest)}")


def ensure_models() -> None:
    global face_detector, arcface_session, anti_spoof

    if not os.path.exists(SSD_PROTO_PATH):
        _download(SSD_PROTO_URL, SSD_PROTO_PATH)
    if not os.path.exists(SSD_WEIGHTS_PATH):
        _download(SSD_WEIGHTS_URL, SSD_WEIGHTS_PATH)

    if not os.path.exists(ARCFACE_PATH):
        zip_path = os.path.join(MODELS_DIR, "buffalo_l.zip")
        print("  Downloading ArcFace model (~170 MB) …")
        _download(BUFFALO_L_URL, zip_path)
        with zipfile.ZipFile(zip_path, "r") as z:
            z.extract("w600k_r50.onnx", MODELS_DIR)
        os.remove(zip_path)

    for name in ANTI_SPOOF_MODELS:
        if not os.path.exists(os.path.join(MODELS_DIR, name)):
            _download(ANTI_SPOOF_URL + name, os.path.join(MODELS_DIR, name))

    face_detector = cv2.dnn.readNetFromCaffe(SSD_PROTO_PATH, SSD_WEIGHTS_PATH)
    arcface_session = ort.InferenceSession(ARCFACE_PATH, providers=["CPUExecutionProvider"])
    anti_spoof = [
        (ort.InferenceSession(os.path.join(MODELS_DIR, name), providers=["CPUExecutionProvider"]), scale)
        for name, scale in ANTI_SPOOF_MODELS.items()
    ]
    print("Models ready.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("Loading face recognition models …")
    ensure_models()
    yield


app = FastAPI(title="Tejovex Face Recognition API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def get_supabase() -> Client:
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env")
    return create_client(url, key)


def verify_caller(authorization: str | None) -> str:
    """Validate the bearer token against Supabase Auth and return the
    caller's own user id. A user_id in the request body is never trusted
    on its own — it must match (or be authorized relative to) this id."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing or invalid Authorization header.")
    token = authorization.split(" ", 1)[1]
    try:
        result = get_supabase().auth.get_user(token)
    except Exception:
        raise HTTPException(401, "Invalid or expired session.")
    if not result or not result.user:
        raise HTTPException(401, "Invalid or expired session.")
    return result.user.id


def is_hr_for(caller_id: str, user_id: str) -> bool:
    """True if the caller is HR in the same company as user_id."""
    result = (
        get_supabase().table("profiles").select("id, role, company_id").in_("id", [caller_id, user_id]).execute()
    )
    people = {row["id"]: row for row in result.data}
    caller, target = people.get(caller_id), people.get(user_id)
    return bool(
        caller and target and caller["role"] == "hr"
        and caller["company_id"] and caller["company_id"] == target["company_id"]
    )


def cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b)))


def detect_face(img_bgr: np.ndarray) -> tuple[int, int, int, int] | None:
    h, w = img_bgr.shape[:2]
    blob = cv2.dnn.blobFromImage(img_bgr, 1.0, (300, 300), (104.0, 177.0, 123.0))
    face_detector.setInput(blob)
    dets = face_detector.forward()

    best_conf, best_box = 0.5, None
    for i in range(dets.shape[2]):
        conf = float(dets[0, 0, i, 2])
        if conf > best_conf:
            best_conf = conf
            x1 = int(dets[0, 0, i, 3] * w)
            y1 = int(dets[0, 0, i, 4] * h)
            x2 = int(dets[0, 0, i, 5] * w)
            y2 = int(dets[0, 0, i, 6] * h)
            best_box = (x1, y1, x2, y2)
    return best_box


def crop_face(img_bgr: np.ndarray, box: tuple[int, int, int, int]) -> np.ndarray:
    h, w = img_bgr.shape[:2]
    x1, y1, x2, y2 = box
    pad = int((x2 - x1) * 0.1)
    return cv2.resize(img_bgr[max(0, y1 - pad):min(h, y2 + pad), max(0, x1 - pad):min(w, x2 + pad)], (112, 112))


def live_score(img_bgr: np.ndarray, box: tuple[int, int, int, int]) -> float:
    """How likely this is a real person, not a printed photo or a screen (0 to 1)."""
    h, w = img_bgr.shape[:2]
    x1, y1, x2, y2 = box
    face_w, face_h = x2 - x1, y2 - y1
    scores = []
    for session, scale in anti_spoof:
        scale = min((h - 1) / face_h, (w - 1) / face_w, scale)
        crop_w, crop_h = int(face_w * scale), int(face_h * scale)
        # Centred on the face, moved back inside the photo where it would stick out.
        left = min(max(0, (x1 + x2 - crop_w) // 2), w - crop_w)
        top = min(max(0, (y1 + y2 - crop_h) // 2), h - crop_h)
        crop = cv2.resize(img_bgr[top:top + crop_h, left:left + crop_w], (80, 80), interpolation=cv2.INTER_AREA)
        model_input = np.transpose(crop.astype(np.float32), (2, 0, 1))[np.newaxis, ...]
        out = session.run(None, {session.get_inputs()[0].name: model_input})[0][0]
        odds = np.exp(out - out.max())
        scores.append(float(odds[1] / odds.sum()))
    return sum(scores) / len(scores)


def read_live_face(data: bytes) -> np.ndarray:
    """The cropped face from a photo, refused if it isn't a real person."""
    img_bgr = bytes_to_bgr(data)
    box = detect_face(img_bgr)
    if box is None:
        raise HTTPException(400, "No face detected. Use a clear, well-lit photo, looking straight at the camera.")
    score = live_score(img_bgr, box)
    print(f"Live score: {score:.2f}")
    if score < LIVE_THRESHOLD:
        raise HTTPException(400, "This looks like a photo or a screen. Try again in good light, with your whole face in view.")
    return crop_face(img_bgr, box)


def get_embedding(face_112_bgr: np.ndarray) -> list[float]:
    face_rgb = cv2.cvtColor(face_112_bgr, cv2.COLOR_BGR2RGB)
    face_norm = (face_rgb.astype(np.float32) - 127.5) / 128.0
    face_input = np.transpose(face_norm, (2, 0, 1))[np.newaxis, ...]
    out = arcface_session.run(None, {arcface_session.get_inputs()[0].name: face_input})[0][0]
    out /= np.linalg.norm(out)
    return out.tolist()


def bytes_to_bgr(data: bytes) -> np.ndarray:
    # Phones may save the photo sideways with a "rotate me" tag.
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)


@app.get("/health")
def health():
    return {"status": "ok", "model": "ArcFace w600k_r50", "detector": "OpenCV SSD"}


@app.post("/enroll")
async def enroll_face(
    user_id: str = Form(...),
    file: UploadFile = File(...),
    authorization: str | None = Header(None),
):
    caller_id = verify_caller(authorization)
    if caller_id != user_id:
        raise HTTPException(403, "You may only enroll your own face.")

    # Mirror the app's client-side HR re-enrollment lock server-side too —
    # otherwise anyone who can reach this server directly could bypass it.
    access = (
        get_supabase().table("face_enroll_access")
        .select("unlocked, enrolled_at").eq("user_id", user_id).execute()
    )
    row = access.data[0] if access.data else None
    already_enrolled = bool(row and row.get("enrolled_at"))
    unlocked = bool(row and row.get("unlocked"))
    if already_enrolled and not unlocked:
        raise HTTPException(403, "Face already enrolled. Contact HR to re-enroll.")

    embedding = get_embedding(read_live_face(await file.read()))
    get_supabase().table("face_embeddings").upsert(
        {"user_id": user_id, "embedding": embedding}, on_conflict="user_id"
    ).execute()
    return {"enrolled": True, "user_id": user_id}


@app.post("/verify")
async def verify_face(
    user_id: str = Form(...),
    file: UploadFile = File(...),
    authorization: str | None = Header(None),
):
    caller_id = verify_caller(authorization)
    if caller_id != user_id:
        raise HTTPException(403, "You may only verify your own face.")

    query_emb = np.array(get_embedding(read_live_face(await file.read())))

    result = (
        get_supabase().table("face_embeddings")
        .select("embedding").eq("user_id", user_id).execute()
    )
    if not result.data:
        raise HTTPException(404, "No enrolled face for this user. Enroll first.")

    stored_emb = np.array(result.data[0]["embedding"])
    similarity = cosine_similarity(query_emb, stored_emb)
    matched = similarity >= SIMILARITY_THRESHOLD
    if matched:
        # record_punch() only accepts a face punch that has one of these.
        get_supabase().table("face_verifications").upsert(
            {"user_id": user_id, "verified_at": datetime.now(timezone.utc).isoformat()}, on_conflict="user_id"
        ).execute()
    return {"matched": matched, "similarity": round(similarity, 4), "threshold": SIMILARITY_THRESHOLD}


@app.delete("/unenroll/{user_id}")
def unenroll_face(user_id: str, authorization: str | None = Header(None)):
    caller_id = verify_caller(authorization)
    if caller_id != user_id and not is_hr_for(caller_id, user_id):
        raise HTTPException(403, "Not authorized to unenroll this user.")
    get_supabase().table("face_embeddings").delete().eq("user_id", user_id).execute()
    return {"unenrolled": True, "user_id": user_id}
