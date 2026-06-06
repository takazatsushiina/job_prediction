"""
AI Model Server — JobPredict
FastAPI server yang menjalankan prediksi pekerjaan menggunakan TensorFlow SavedModel.
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import numpy as np
import json
import os
import tensorflow as tf

app = FastAPI(title="JobPredict AI Model Server")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Direktori base (folder models)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# === Load label mapping ===
label_path = os.path.join(BASE_DIR, "label_mapping.json")
with open(label_path, "r") as f:
    LABEL_MAP = json.load(f)

print(f"[ModelServer] Labels loaded: {list(LABEL_MAP.values())}")

# === Load TensorFlow SavedModel ===
MODEL_PATH = os.path.join(BASE_DIR, "savedmodel", "1")
print(f"[ModelServer] Loading model from: {MODEL_PATH}")

try:
    model = tf.saved_model.load(MODEL_PATH)
    print("[ModelServer] Model loaded successfully!")
except Exception as e:
    print(f"[ModelServer] ERROR loading model: {e}")
    model = None

# Cari signature yang tersedia
infer = None
if model is not None and hasattr(model, "signatures"):
    sig_keys = list(model.signatures.keys())
    print(f"[ModelServer] Available signatures: {sig_keys}")
    if sig_keys:
        infer = model.signatures[sig_keys[0]]
        print(f"[ModelServer] Input keys: {list(infer.structured_input_signature[1].keys())}")
        print(f"[ModelServer] Output keys: {list(infer.structured_outputs.keys())}")
    else:
        print("[ModelServer] No signature keys found.")
else:
    print("[ModelServer] No signatures found, will call model directly.")


# === Request schema ===
class PredictRequest(BaseModel):
    # Fields sent by the backend (predictionService.js)
    summary: str = ""
    experience_desc: str = ""
    years_experience: float = 0.0
    # Legacy / direct-call fields (kept for backward compatibility)
    text: str = ""
    num: float = 0.0


# === Endpoints ===

@app.get("/")
def home():
    return {
        "status": "ok",
        "message": "AI Model Server is running",
        "labels": list(LABEL_MAP.values()),
        "model_loaded": model is not None,
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_loaded": model is not None,
        "labels": list(LABEL_MAP.values()),
    }


@app.post("/predict")
def predict(payload: PredictRequest):
    if model is None:
        raise HTTPException(
            status_code=503,
            detail="Model belum berhasil dimuat. Periksa path model dan coba restart server.",
        )

    # Build combined text: prefer summary+experience_desc (from backend), fallback to legacy text field
    if payload.summary.strip() or payload.experience_desc.strip():
        text = f"{payload.summary.strip()} {payload.experience_desc.strip()}".strip()
        num = payload.years_experience
    else:
        text = payload.text
        num = payload.num

    if not text.strip():
        raise HTTPException(
            status_code=400,
            detail="Text input tidak boleh kosong. Isi summary atau experience_desc.",
        )

    try:
        text_input = tf.constant([[text]], dtype=tf.string)
        num_input = tf.constant([[num]], dtype=tf.float32)

        if infer is not None:
            # Gunakan signature yang tersedia
            input_keys = list(infer.structured_input_signature[1].keys())
            feed_dict = {}
            for key in input_keys:
                if "text" in key.lower():
                    feed_dict[key] = text_input
                elif "num" in key.lower():
                    feed_dict[key] = num_input

            print(f"[ModelServer] Feed dict keys: {list(feed_dict.keys())}")
            result = infer(**feed_dict)

            output_key = list(result.keys())[0]
            probs = result[output_key].numpy()[0]
        else:
            # Fallback: panggil model secara langsung
            probs = model(text_input, num_input).numpy()[0]

    except Exception as e:
        print(f"[ModelServer] Prediction error: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Prediction error: {str(e)}",
        )

    # Ambil indeks dengan probabilitas tertinggi
    idx = str(int(np.argmax(probs)))
    label = LABEL_MAP.get(idx, "unknown")

    # Susun distribusi probabilitas semua kelas
    prob_dict = {
        LABEL_MAP.get(str(i), f"class_{i}"): float(p)
        for i, p in enumerate(probs)
    }

    print(f"[ModelServer] Prediction: {label} (confidence: {float(np.max(probs)):.4f})")

    # Output dikembalikan sesuai format yang diharapkan backend (predictionService.js)
    return {
        "predicted_job": label,
        "prediction": label,          # kept for backward compatibility
        "confidence": float(np.max(probs)),
        "probabilities": prob_dict,
    }


# Serve static files (opsional, untuk HTML UI bawaan)
static_path = os.path.join(BASE_DIR, "static")
if os.path.exists(static_path):
    app.mount("/static", StaticFiles(directory=static_path, html=True), name="static")
