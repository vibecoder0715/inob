# Local speech-to-text for Dr. Bonez's mic when the browser's own speech service is unavailable
# (Brave, Electron/IDE previews, offline). OpenAI-compatible endpoint, stdlib HTTP server + faster-whisper.
#   python whisper_server.py [--port 8178] [--model small.en] [--device cpu|cuda]
# POST /v1/audio/transcriptions (multipart "file" = WAV)  ->  {"text": "..."}
# GET  /health                                             ->  {"ok": true, "model": "..."}
# Audio is transcribed in memory and never written to disk or logged.
import argparse, io, json, os, sys, threading
from email.parser import BytesParser
from email.policy import default as email_policy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
from faster_whisper import WhisperModel  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--host", default="127.0.0.1")
ap.add_argument("--port", type=int, default=8178)
ap.add_argument("--model", default="small.en")
ap.add_argument("--device", default="cpu")
args = ap.parse_args()

model = WhisperModel(args.model, device=args.device, compute_type="int8" if args.device == "cpu" else "float16")
lock = threading.Lock()                      # one transcription at a time keeps CPU use predictable
MAX_BYTES = 8 * 1024 * 1024                  # about 4 minutes of 16 kHz mono WAV


def wav_part(body: bytes, ctype: str) -> bytes | None:
    msg = BytesParser(policy=email_policy).parsebytes(b"Content-Type: " + ctype.encode() + b"\r\n\r\n" + body)
    for part in msg.iter_parts():
        if part.get_param("name", header="content-disposition") == "file":
            return part.get_payload(decode=True)
    return None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):              # never log request contents
        pass

    def reply(self, code: int, obj: dict) -> None:
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.rstrip("/") in ("/health", "/whisper/health"):
            self.reply(200, {"ok": True, "model": args.model})
        else:
            self.reply(404, {"error": "not found"})

    def do_POST(self):
        if not self.path.rstrip("/").endswith("/audio/transcriptions"):
            return self.reply(404, {"error": "not found"})
        n = int(self.headers.get("content-length") or 0)
        if n <= 0 or n > MAX_BYTES:
            return self.reply(413, {"error": "audio too large or empty"})
        wav = wav_part(self.rfile.read(n), self.headers.get("content-type", ""))
        if not wav:
            return self.reply(400, {"error": "missing file"})
        try:
            with lock:
                segs, _ = model.transcribe(io.BytesIO(wav), language="en", beam_size=1, vad_filter=False,
                                           condition_on_previous_text=False)
                text = " ".join(s.text.strip() for s in segs).strip()
        except Exception as e:  # bad audio: tell the browser, keep serving
            return self.reply(422, {"error": f"could not transcribe: {type(e).__name__}"})
        self.reply(200, {"text": text})


print(f"whisper ready on http://{args.host}:{args.port} ({args.model}, {args.device})", flush=True)
ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()
