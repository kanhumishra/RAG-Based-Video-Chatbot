"""FastAPI backend for the video transcriber + RAG chat.

Place next to your main.py. Run with:  uvicorn app:app --reload
"""
import shutil
import threading
import uuid
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from main import run_pipeline
from core.rag_engine import ask_question

UPLOADS = Path("uploads")
UPLOADS.mkdir(exist_ok=True)

# In-memory store: job_id -> {status, result, chain, error}.
# Swap for Redis/DB if you need persistence or multiple workers.
JOBS: dict[str, dict] = {}

app = FastAPI(title="Ask the video")


class Question(BaseModel):
    question: str


def _work(job_id: str, source: str, language: str) -> None:
    try:
        result = run_pipeline(source, language)
        chain = result.pop("rag_chain")  # not JSON-serialisable; keep server-side
        JOBS[job_id].update(status="done", result=result, chain=chain)
    except Exception as exc:  # surface the reason to the UI
        JOBS[job_id].update(status="error", error=str(exc))


@app.post("/api/process")
def process(
    source: str = Form(""),
    language: str = Form("english"),
    file: UploadFile | None = File(None),
):
    if file and file.filename:
        dest = UPLOADS / f"{uuid.uuid4().hex}_{Path(file.filename).name}"
        with dest.open("wb") as out:
            shutil.copyfileobj(file.file, out)
        source = str(dest)
    source = source.strip()
    if not source:
        raise HTTPException(400, "Paste a YouTube link or upload a file.")

    job_id = uuid.uuid4().hex
    JOBS[job_id] = {"status": "processing"}
    threading.Thread(target=_work, args=(job_id, source, language), daemon=True).start()
    return {"job_id": job_id}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Unknown job.")
    return {"status": job["status"], "result": job.get("result"), "error": job.get("error")}


@app.post("/api/jobs/{job_id}/chat")
def chat(job_id: str, body: Question):
    job = JOBS.get(job_id)
    if not job or job["status"] != "done":
        raise HTTPException(409, "This video isn't ready for questions yet.")
    question = body.question.strip()
    if not question:
        raise HTTPException(400, "Type a question first.")
    return {"answer": ask_question(job["chain"], question)}


# Serve the frontend last so /api routes win.
app.mount("/", StaticFiles(directory="frontend", html=True), name="frontend")
