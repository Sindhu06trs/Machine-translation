# ═══════════════════════════════════════════════════════════════════
#  LinguaAI – app.py  (ALL UPGRADES + BACK-TRANSLATION TAB)
#
#  UPGRADE 1  : Helsinki-NLP offline translation
#  UPGRADE 2  : BLEU score evaluation
#  UPGRADE 3  : PDF + DOCX document support
#  UPGRADE 4  : Progress feedback
#  UPGRADE 5  : Language auto-detection
#  UPGRADE 6  : Copy to clipboard (frontend)
#  UPGRADE 7  : Export history as CSV
#  UPGRADE 8  : Back-translation (A → B → A roundtrip)
# ═══════════════════════════════════════════════════════════════════

from flask import Flask, request, jsonify, Response
from flask_cors import CORS
import requests as http_req
import sqlite3
import datetime
import os
import io
import csv

# ── Helsinki-NLP ──────────────────────────────────────────────────
HELSINKI_AVAILABLE = False
translator_cache   = {}
try:
    from transformers import pipeline as hf_pipeline
    HELSINKI_AVAILABLE = True
    print("✅ HuggingFace transformers loaded — Helsinki-NLP available")
except ImportError:
    print("⚠️  transformers not installed — falling back to MyMemory API")

# ── BLEU ──────────────────────────────────────────────────────────
NLTK_AVAILABLE = False
try:
    import nltk
    from nltk.translate.bleu_score import sentence_bleu, SmoothingFunction
    try:
        nltk.data.find("tokenizers/punkt")
    except LookupError:
        nltk.download("punkt", quiet=True)
    try:
        nltk.data.find("tokenizers/punkt_tab")
    except LookupError:
        nltk.download("punkt_tab", quiet=True)
    NLTK_AVAILABLE = True
    print("✅ NLTK loaded — BLEU score available")
except ImportError:
    print("⚠️  nltk not installed")

# ── PDF + DOCX ────────────────────────────────────────────────────
FITZ_AVAILABLE = False
DOCX_AVAILABLE = False
try:
    import fitz
    FITZ_AVAILABLE = True
    print("✅ PyMuPDF loaded")
except ImportError:
    print("⚠️  PyMuPDF not installed")
try:
    from docx import Document as DocxDocument
    DOCX_AVAILABLE = True
    print("✅ python-docx loaded")
except ImportError:
    print("⚠️  python-docx not installed")

# ── Tesseract ─────────────────────────────────────────────────────
TESSERACT_AVAILABLE = False
try:
    import pytesseract
    from PIL import Image
    pytesseract.pytesseract.tesseract_cmd = r'C:\Program Files\Tesseract-OCR\tesseract.exe'
    TESSERACT_AVAILABLE = True
    print("✅ Tesseract loaded")
except Exception:
    print("⚠️  Tesseract not available")

# ── Whisper ───────────────────────────────────────────────────────
WHISPER_AVAILABLE = False
try:
    import whisper
    whisper_model     = whisper.load_model("base")
    WHISPER_AVAILABLE = True
    print("✅ Whisper loaded")
except Exception:
    print("⚠️  Whisper not available")

# ─────────────────────────────────────────────────────────────────
app     = Flask(__name__)
CORS(app)
DB_PATH = "history.db"

# ══════════════════════════════════════════════════════════════════
#  DATABASE
# ══════════════════════════════════════════════════════════════════
def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS translations (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            type          TEXT,
            src_lang      TEXT,
            tgt_lang      TEXT,
            source        TEXT,
            result        TEXT,
            detected_lang TEXT,
            engine        TEXT,
            timestamp     TEXT
        )
    """)
    # Add columns if upgrading from older DB
    existing = [r[1] for r in conn.execute("PRAGMA table_info(translations)").fetchall()]
    for col in [("detected_lang","TEXT"), ("engine","TEXT")]:
        if col[0] not in existing:
            conn.execute(f"ALTER TABLE translations ADD COLUMN {col[0]} {col[1]} DEFAULT ''")
    conn.commit()
    conn.close()

def log_translation(trans_type, src_lang, tgt_lang, source_text,
                    result_text, detected_lang="", engine=""):
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.execute(
            """INSERT INTO translations
               (type,src_lang,tgt_lang,source,result,detected_lang,engine,timestamp)
               VALUES (?,?,?,?,?,?,?,?)""",
            (trans_type, src_lang, tgt_lang,
             source_text[:500], result_text[:500],
             detected_lang, engine,
             datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
        )
        conn.commit()
        conn.close()
    except Exception as e:
        print(f"DB log error: {e}")

# ══════════════════════════════════════════════════════════════════
#  TRANSLATION CORE
# ══════════════════════════════════════════════════════════════════
HELSINKI_LANG_MAP = {
    "fr":"fr","de":"de","es":"es","it":"it","pt":"pt","nl":"nl",
    "ru":"ru","zh":"zh","ja":"ja","ko":"ko","ar":"ar","hi":"hi",
    "ta":"ta","te":"te","bn":"bn","tr":"tr","pl":"pl","sv":"sv",
    "da":"da","fi":"fi","no":"no","cs":"cs","ro":"ro","hu":"hu",
    "uk":"uk","vi":"vi","id":"id","ms":"ms","th":"th","el":"el",
}

def get_helsinki_pipeline(src, tgt):
    key = f"{src}-{tgt}"
    if key in translator_cache:
        return translator_cache[key]
    try:
        pipe = hf_pipeline("translation",
                           model=f"Helsinki-NLP/opus-mt-{src}-{tgt}")
        translator_cache[key] = pipe
        print(f"✅ Loaded Helsinki model: opus-mt-{src}-{tgt}")
        return pipe
    except Exception:
        return None

def translate_with_helsinki(text, src_lang, tgt_lang):
    src  = HELSINKI_LANG_MAP.get(src_lang, src_lang)
    tgt  = HELSINKI_LANG_MAP.get(tgt_lang, tgt_lang)
    pipe = get_helsinki_pipeline(src, tgt)
    if pipe is None:
        try:
            p1 = get_helsinki_pipeline(src, "en")
            p2 = get_helsinki_pipeline("en", tgt)
            if p1 and p2:
                en  = p1(text, max_length=512)[0]["translation_text"]
                out = p2(en,   max_length=512)[0]["translation_text"]
                return out, "Helsinki (en pivot)"
        except Exception:
            pass
        return None, None
    result = pipe(text, max_length=512)[0]["translation_text"]
    return result, f"Helsinki-NLP opus-mt-{src}-{tgt}"

def translate_with_mymemory(text, src_lang, tgt_lang):
    if not text.strip():
        return "", ""
    try:
        lang_pair = f"{src_lang}|{tgt_lang}" if src_lang != "auto" else f"en|{tgt_lang}"
        resp = http_req.get(
            "https://api.mymemory.translated.net/get",
            params={"q": text.strip(), "langpair": lang_pair},
            timeout=10
        )
        data       = resp.json()
        translated = data.get("responseData", {}).get("translatedText", "")
        detected   = data.get("responseData", {}).get("detectedLanguage", "")
        if "INVALID" in translated.upper() or "QUERY LENGTH" in translated.upper():
            return text, ""
        return translated, detected
    except Exception as e:
        print(f"MyMemory error: {e}")
        return text, ""

def split_into_chunks(text, max_len=450):
    sentences = text.replace('\n', '. ').split('. ')
    chunks, current = [], ''
    for s in sentences:
        if len(current) + len(s) + 2 > max_len:
            if current.strip():
                chunks.append(current.strip())
            current = s
        else:
            current = (current + '. ' + s).strip('. ')
    if current.strip():
        chunks.append(current.strip())
    final = []
    for chunk in (chunks if chunks else [text]):
        while len(chunk) > max_len:
            final.append(chunk[:max_len])
            chunk = chunk[max_len:]
        if chunk:
            final.append(chunk)
    return final

def translate_long_text(text, src_lang, tgt_lang):
    """Returns (translated_text, engine_used, detected_lang)"""
    if not text.strip():
        return "", "none", ""
    if HELSINKI_AVAILABLE and src_lang != "auto":
        try:
            result, model = translate_with_helsinki(text, src_lang, tgt_lang)
            if result:
                return result, model, ""
        except Exception as e:
            print(f"Helsinki error: {e}")
    chunks   = split_into_chunks(text, 450)
    parts    = []
    detected = ""
    for chunk in chunks:
        t, d = translate_with_mymemory(chunk, src_lang, tgt_lang)
        parts.append(t)
        if d:
            detected = d
    return " ".join(parts), "MyMemory API", detected

# ══════════════════════════════════════════════════════════════════
#  SIMILARITY SCORE (for back-translation)
# ══════════════════════════════════════════════════════════════════
def similarity_score(original, back_translated):
    """
    Simple word-overlap similarity between original and back-translated text.
    Returns 0-100 score.
    """
    orig_words = set(original.lower().split())
    back_words = set(back_translated.lower().split())
    if not orig_words:
        return 0
    intersection = orig_words & back_words
    union        = orig_words | back_words
    # Jaccard similarity
    score = len(intersection) / len(union) * 100
    return round(score, 2)

# ══════════════════════════════════════════════════════════════════
#  ROUTES
# ══════════════════════════════════════════════════════════════════

@app.route("/")
def index():
    return jsonify({"status": "running"})

@app.route("/capabilities", methods=["GET"])
def capabilities():
    return jsonify({
        "helsinki":  HELSINKI_AVAILABLE,
        "whisper":   WHISPER_AVAILABLE,
        "tesseract": TESSERACT_AVAILABLE,
        "pdf":       FITZ_AVAILABLE,
        "docx":      DOCX_AVAILABLE,
        "bleu":      NLTK_AVAILABLE,
    })

# ── Text Translation ──────────────────────────────────────────────
@app.route("/translate/text", methods=["POST"])
def translate_text_route():
    data     = request.get_json()
    text     = data.get("text", "").strip()
    src_lang = data.get("src_lang", "auto")
    tgt_lang = data.get("tgt_lang", "fr")
    if not text:
        return jsonify({"error": "No text provided"}), 400
    translated, engine, detected = translate_long_text(text, src_lang, tgt_lang)
    log_translation("text", src_lang, tgt_lang, text, translated, detected, engine)
    return jsonify({
        "translated":    translated,
        "source":        text,
        "engine":        engine,
        "detected_lang": detected,
    })

# ── Speech ────────────────────────────────────────────────────────
@app.route("/translate/speech", methods=["POST"])
def translate_speech():
    if not WHISPER_AVAILABLE:
        return jsonify({"error": "Whisper is not installed."}), 503
    if "audio" not in request.files:
        return jsonify({"error": "No audio file provided"}), 400
    tgt_lang   = request.form.get("tgt_lang", "fr")
    audio_file = request.files["audio"]
    tmp_path   = "temp_audio.wav"
    audio_file.save(tmp_path)
    try:
        result        = whisper_model.transcribe(tmp_path)
        original_text = result.get("text", "").strip()
        detected_lang = result.get("language", "")
        translated, engine, _ = translate_long_text(
            original_text, detected_lang or "auto", tgt_lang)
        log_translation("speech", detected_lang or "auto", tgt_lang,
                        original_text, translated, detected_lang, engine)
        return jsonify({
            "original":      original_text,
            "translated":    translated,
            "detected_lang": detected_lang,
            "engine":        engine,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)

# ── Image OCR ─────────────────────────────────────────────────────
@app.route("/translate/image", methods=["POST"])
def translate_image():
    if not TESSERACT_AVAILABLE:
        return jsonify({"error": "Tesseract is not installed."}), 503
    if "image" not in request.files:
        return jsonify({"error": "No image file provided"}), 400
    tgt_lang   = request.form.get("tgt_lang", "fr")
    image_file = request.files["image"]
    try:
        img            = Image.open(io.BytesIO(image_file.read()))
        extracted_text = pytesseract.image_to_string(img).strip()
        if not extracted_text:
            return jsonify({"error": "No text found in image"}), 400
        translated, engine, detected = translate_long_text(
            extracted_text, "auto", tgt_lang)
        log_translation("image", "auto", tgt_lang,
                        extracted_text[:500], translated[:500], detected, engine)
        return jsonify({
            "extracted_text": extracted_text,
            "translated":     translated,
            "engine":         engine,
            "detected_lang":  detected,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ── Document ──────────────────────────────────────────────────────
@app.route("/translate/document", methods=["POST"])
def translate_document():
    if "document" not in request.files:
        return jsonify({"error": "No document provided"}), 400
    tgt_lang = request.form.get("tgt_lang", "fr")
    doc_file = request.files["document"]
    filename = doc_file.filename.lower()
    content  = ""
    try:
        if filename.endswith(".txt"):
            content = doc_file.read().decode("utf-8", errors="ignore")
        elif filename.endswith(".pdf"):
            if not FITZ_AVAILABLE:
                return jsonify({"error": "PyMuPDF not installed."}), 503
            pdf_doc = fitz.open(stream=doc_file.read(), filetype="pdf")
            content = "\n".join(page.get_text() for page in pdf_doc)
            pdf_doc.close()
        elif filename.endswith(".docx"):
            if not DOCX_AVAILABLE:
                return jsonify({"error": "python-docx not installed."}), 503
            docx_doc = DocxDocument(io.BytesIO(doc_file.read()))
            content  = "\n".join(p.text for p in docx_doc.paragraphs)
        else:
            return jsonify({"error": "Use .txt, .pdf, or .docx"}), 400
        if not content.strip():
            return jsonify({"error": "Document is empty"}), 400
        translated, engine, detected = translate_long_text(content, "auto", tgt_lang)
        log_translation("document", "auto", tgt_lang,
                        content[:500], translated[:500], detected, engine)
        return jsonify({
            "original":      content,
            "translated":    translated,
            "engine":        engine,
            "detected_lang": detected,
            "file_type":     filename.rsplit(".", 1)[-1].upper(),
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ── UPGRADE 8: Back-Translation ───────────────────────────────────
@app.route("/backtranslate", methods=["POST"])
def back_translate():
    """
    POST { "text": "...", "src_lang": "en", "via_lang": "fr" }

    Step 1: Translate src_lang → via_lang  (forward)
    Step 2: Translate via_lang → src_lang  (backward)
    Step 3: Compare original vs back-translated → similarity score
    Returns all 3 plus engine used and BLEU if available.
    """
    data     = request.get_json()
    text     = data.get("text", "").strip()
    src_lang = data.get("src_lang", "en")
    via_lang = data.get("via_lang", "fr")

    if not text:
        return jsonify({"error": "No text provided"}), 400
    if src_lang == via_lang:
        return jsonify({"error": "Source and via language must be different"}), 400

    try:
        # ── Step 1: Forward translation (EN → FR) ─────────────────
        forward, engine_fwd, _ = translate_long_text(text, src_lang, via_lang)
        if not forward:
            return jsonify({"error": "Forward translation failed"}), 500

        # ── Step 2: Back translation (FR → EN) ───────────────────
        backward, engine_bck, _ = translate_long_text(forward, via_lang, src_lang)
        if not backward:
            return jsonify({"error": "Back translation failed"}), 500

        # ── Step 3: Similarity score ──────────────────────────────
        sim_score = similarity_score(text, backward)

        # ── Step 4: BLEU score (if NLTK available) ────────────────
        bleu_score_val  = None
        bleu_label      = None
        if NLTK_AVAILABLE:
            try:
                ref_tokens  = nltk.word_tokenize(text.lower())
                hyp_tokens  = nltk.word_tokenize(backward.lower())
                smoothie    = SmoothingFunction().method4
                score       = sentence_bleu([ref_tokens], hyp_tokens,
                                            smoothing_function=smoothie)
                bleu_score_val = round(score * 100, 2)
                if   bleu_score_val >= 60: bleu_label = "Excellent"
                elif bleu_score_val >= 40: bleu_label = "Good"
                elif bleu_score_val >= 20: bleu_label = "Fair"
                else:                      bleu_label = "Poor"
            except Exception:
                pass

        # ── Preservation label ────────────────────────────────────
        if   sim_score >= 75: preservation = "High"
        elif sim_score >= 45: preservation = "Medium"
        else:                 preservation = "Low"

        log_translation("backtranslate", src_lang, via_lang,
                        text, backward, "", engine_fwd)

        return jsonify({
            "original":        text,
            "forward":         forward,
            "backward":        backward,
            "src_lang":        src_lang,
            "via_lang":        via_lang,
            "engine_forward":  engine_fwd,
            "engine_backward": engine_bck,
            "similarity":      sim_score,
            "preservation":    preservation,
            "bleu_score":      bleu_score_val,
            "bleu_label":      bleu_label,
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ── BLEU Score ────────────────────────────────────────────────────
@app.route("/bleu", methods=["POST"])
def bleu_score():
    if not NLTK_AVAILABLE:
        return jsonify({"error": "NLTK not installed. Run: pip install nltk"}), 503
    data       = request.get_json()
    reference  = data.get("reference", "").strip()
    hypothesis = data.get("hypothesis", "").strip()
    if not reference or not hypothesis:
        return jsonify({"error": "Both reference and hypothesis are required"}), 400
    try:
        ref_tokens = nltk.word_tokenize(reference.lower())
        hyp_tokens = nltk.word_tokenize(hypothesis.lower())
        smoothie   = SmoothingFunction().method4
        score      = sentence_bleu([ref_tokens], hyp_tokens,
                                   smoothing_function=smoothie)
        score_pct  = round(score * 100, 2)
        if   score_pct >= 60: label, color = "Excellent", "success"
        elif score_pct >= 40: label, color = "Good",      "success"
        elif score_pct >= 20: label, color = "Fair",      "warning"
        else:                 label, color = "Poor",      "danger"
        return jsonify({
            "bleu_score":     score_pct,
            "label":          label,
            "color":          color,
            "ref_tokens":     len(ref_tokens),
            "hyp_tokens":     len(hyp_tokens),
            "interpretation": f"{label} translation quality — {score_pct}/100"
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ── History ───────────────────────────────────────────────────────
@app.route("/history", methods=["GET"])
def get_history():
    try:
        conn = sqlite3.connect(DB_PATH)
        rows = conn.execute(
            """SELECT id,type,src_lang,tgt_lang,source,result,
                      detected_lang,engine,timestamp
               FROM translations ORDER BY id DESC LIMIT 100"""
        ).fetchall()
        conn.close()
        return jsonify({"history": [
            {"id":r[0],"type":r[1],"src_lang":r[2],"tgt_lang":r[3],
             "source":r[4],"result":r[5],"detected_lang":r[6],
             "engine":r[7],"timestamp":r[8]}
            for r in rows
        ]})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/history/clear", methods=["DELETE"])
def clear_history():
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.execute("DELETE FROM translations")
        conn.commit()
        conn.close()
        return jsonify({"message": "History cleared"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/history/export", methods=["GET"])
def export_history_csv():
    try:
        conn = sqlite3.connect(DB_PATH)
        rows = conn.execute(
            """SELECT id,type,src_lang,tgt_lang,source,result,
                      detected_lang,engine,timestamp
               FROM translations ORDER BY id DESC"""
        ).fetchall()
        conn.close()
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["ID","Type","Src Lang","Tgt Lang","Source",
                         "Translated","Detected Lang","Engine","Timestamp"])
        for row in rows:
            writer.writerow(row)
        return Response(
            output.getvalue(), mimetype="text/csv",
            headers={"Content-Disposition":
                f"attachment; filename=linguaai_{datetime.date.today()}.csv"}
        )
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/stats", methods=["GET"])
def get_stats():
    try:
        conn  = sqlite3.connect(DB_PATH)
        rows  = conn.execute(
            "SELECT type,COUNT(*) FROM translations GROUP BY type"
        ).fetchall()
        total = conn.execute(
            "SELECT COUNT(*) FROM translations"
        ).fetchone()[0]
        conn.close()
        return jsonify({"total":total,"by_type":{r[0]:r[1] for r in rows}})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ══════════════════════════════════════════════════════════════════
if __name__ == "__main__":
    init_db()
    print("\n✅ LinguaAI running on http://localhost:5000")
    print(f"   Helsinki-NLP : {HELSINKI_AVAILABLE}")
    print(f"   Whisper      : {WHISPER_AVAILABLE}")
    print(f"   Tesseract    : {TESSERACT_AVAILABLE}")
    print(f"   PDF          : {FITZ_AVAILABLE}")
    print(f"   DOCX         : {DOCX_AVAILABLE}")
    print(f"   BLEU (NLTK)  : {NLTK_AVAILABLE}\n")
    app.run(debug=True, host="0.0.0.0", port=5000)