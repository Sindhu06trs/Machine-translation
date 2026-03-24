// ═══════════════════════════════════════════════════════════════════
//  LinguaAI – app.js   (All Upgrades + Back-Translation Tab)
// ═══════════════════════════════════════════════════════════════════

const BASE_URL = "http://localhost:5000";

const LANGUAGES = [
  {code:"af",name:"Afrikaans"},{code:"ar",name:"Arabic"},
  {code:"bn",name:"Bengali"},{code:"bs",name:"Bosnian"},
  {code:"bg",name:"Bulgarian"},{code:"ca",name:"Catalan"},
  {code:"zh",name:"Chinese (Simplified)"},{code:"zh-TW",name:"Chinese (Traditional)"},
  {code:"hr",name:"Croatian"},{code:"cs",name:"Czech"},
  {code:"da",name:"Danish"},{code:"nl",name:"Dutch"},
  {code:"en",name:"English"},{code:"et",name:"Estonian"},
  {code:"fi",name:"Finnish"},{code:"fr",name:"French"},
  {code:"de",name:"German"},{code:"el",name:"Greek"},
  {code:"gu",name:"Gujarati"},{code:"he",name:"Hebrew"},
  {code:"hi",name:"Hindi"},{code:"hu",name:"Hungarian"},
  {code:"id",name:"Indonesian"},{code:"it",name:"Italian"},
  {code:"ja",name:"Japanese"},{code:"kn",name:"Kannada"},
  {code:"ko",name:"Korean"},{code:"lv",name:"Latvian"},
  {code:"lt",name:"Lithuanian"},{code:"ms",name:"Malay"},
  {code:"ml",name:"Malayalam"},{code:"mr",name:"Marathi"},
  {code:"no",name:"Norwegian"},{code:"fa",name:"Persian"},
  {code:"pl",name:"Polish"},{code:"pt",name:"Portuguese"},
  {code:"pa",name:"Punjabi"},{code:"ro",name:"Romanian"},
  {code:"ru",name:"Russian"},{code:"sr",name:"Serbian"},
  {code:"sk",name:"Slovak"},{code:"sl",name:"Slovenian"},
  {code:"es",name:"Spanish"},{code:"sw",name:"Swahili"},
  {code:"sv",name:"Swedish"},{code:"tl",name:"Tagalog"},
  {code:"ta",name:"Tamil"},{code:"te",name:"Telugu"},
  {code:"th",name:"Thai"},{code:"tr",name:"Turkish"},
  {code:"uk",name:"Ukrainian"},{code:"ur",name:"Urdu"},
  {code:"vi",name:"Vietnamese"},{code:"cy",name:"Welsh"},
];

let lastTranslation = { source: "", translated: "" };

// ── Populate language dropdowns ────────────────────────────────────
function populateLangSelects() {
  const srcSel = document.getElementById("text-src-lang");
  const tgtIds = ["text-tgt-lang","speech-tgt-lang","image-tgt-lang","doc-tgt-lang"];
  const btSrcSel = document.getElementById("bt-src-lang");
  const btViaSel = document.getElementById("bt-via-lang");

  LANGUAGES.forEach(lang => {
    const opt = document.createElement("option");
    opt.value = lang.code; opt.textContent = lang.name;
    srcSel.appendChild(opt);
  });

  tgtIds.forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    LANGUAGES.forEach(lang => {
      const opt = document.createElement("option");
      opt.value = lang.code; opt.textContent = lang.name;
      if (lang.code === "fr") opt.selected = true;
      sel.appendChild(opt);
    });
  });

  // Back-translation selects
  LANGUAGES.forEach(lang => {
    const o1 = document.createElement("option");
    o1.value = lang.code; o1.textContent = lang.name;
    if (lang.code === "en") o1.selected = true;
    btSrcSel.appendChild(o1);

    const o2 = document.createElement("option");
    o2.value = lang.code; o2.textContent = lang.name;
    if (lang.code === "fr") o2.selected = true;
    btViaSel.appendChild(o2);
  });
}

// ── Tab switching ──────────────────────────────────────────────────
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
    if (btn.dataset.tab === "history") loadHistory();
  });
});

// ── Spinner ────────────────────────────────────────────────────────
function showSpinner(msg="Processing…", showProgress=false) {
  document.getElementById("spinner-msg").textContent = msg;
  document.getElementById("spinner-progress-wrap").style.display = showProgress ? "block" : "none";
  setProgress(0);
  document.getElementById("spinner-overlay").classList.add("active");
}
function hideSpinner() { document.getElementById("spinner-overlay").classList.remove("active"); }
function setSpinnerMsg(msg) { document.getElementById("spinner-msg").textContent = msg; }
function setProgress(pct) { document.getElementById("spinner-progress-bar").style.width = pct + "%"; }

// ── Backend translate ──────────────────────────────────────────────
async function backendTranslate(text, srcLang, tgtLang) {
  const res  = await fetch(`${BASE_URL}/translate/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, src_lang: srcLang, tgt_lang: tgtLang })
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  showEngineBadge(data.engine);
  return data;
}

function showEngineBadge(engine) {
  if (!engine) return;
  const b = document.getElementById("engine-badge");
  b.textContent = "Engine: " + engine;
  b.style.display = "inline-block";
}

function showDetected(bannerId, detected) {
  const el = document.getElementById(bannerId);
  if (!el) return;
  if (detected && detected.trim()) {
    el.textContent = "🔍 Detected language: " + detected.toUpperCase();
    el.style.display = "block";
  } else {
    el.style.display = "none";
  }
}

function copyToClipboard(text, statusEl) {
  if (!text) return;
  navigator.clipboard.writeText(text)
    .then(() => setStatus(statusEl, "✓ Copied!", "success"))
    .catch(() => setStatus(statusEl, "Copy failed.", "error"));
}

// ══════════════════════════════════════════════════════════════════
//  TEXT TAB
// ══════════════════════════════════════════════════════════════════
const sourceTextEl     = document.getElementById("source-text");
const translatedEl     = document.getElementById("translated-text");
const charCountEl      = document.getElementById("char-count");
const textStatusEl     = document.getElementById("text-status");
const translateTextBtn = document.getElementById("translate-text-btn");

sourceTextEl.addEventListener("input", () => {
  charCountEl.textContent = sourceTextEl.value.length + " chars";
});

translateTextBtn.addEventListener("click", async () => {
  const text    = sourceTextEl.value.trim();
  const srcLang = document.getElementById("text-src-lang").value;
  const tgtLang = document.getElementById("text-tgt-lang").value;
  if (!text) { setStatus(textStatusEl, "Please enter some text.", "error"); return; }
  showSpinner("Translating…");
  translateTextBtn.disabled = true;
  try {
    const data = await backendTranslate(text, srcLang, tgtLang);
    translatedEl.value = data.translated;
    showDetected("text-detected", data.detected_lang);
    lastTranslation = { source: text, translated: data.translated };
    setStatus(textStatusEl, "✓ Translation complete!", "success");
  } catch(err) {
    setStatus(textStatusEl, "✗ " + err.message, "error");
  } finally {
    translateTextBtn.disabled = false;
    hideSpinner();
  }
});

document.getElementById("swap-btn").addEventListener("click", () => {
  const srcSel = document.getElementById("text-src-lang");
  const tgtSel = document.getElementById("text-tgt-lang");
  const tmp = sourceTextEl.value;
  sourceTextEl.value = translatedEl.value;
  translatedEl.value = tmp;
  const tmpLang = srcSel.value === "auto" ? "en" : srcSel.value;
  srcSel.value = tgtSel.value;
  tgtSel.value = tmpLang;
});

document.getElementById("clear-text-btn").addEventListener("click", () => {
  sourceTextEl.value = ""; translatedEl.value = "";
  charCountEl.textContent = "0 chars";
  setStatus(textStatusEl, "", "");
  document.getElementById("text-detected").style.display = "none";
});

document.getElementById("copy-btn").addEventListener("click", () =>
  copyToClipboard(translatedEl.value, textStatusEl));
document.getElementById("speak-source-btn").addEventListener("click", () =>
  speakText(sourceTextEl.value, document.getElementById("text-src-lang").value));
document.getElementById("speak-translated-btn").addEventListener("click", () =>
  speakText(translatedEl.value, document.getElementById("text-tgt-lang").value));

// ══════════════════════════════════════════════════════════════════
//  SPEECH TAB
// ══════════════════════════════════════════════════════════════════
const micBtn           = document.getElementById("mic-btn");
const micRing          = document.getElementById("mic-ring");
const micHint          = document.getElementById("mic-hint");
const speechResult     = document.getElementById("speech-result");
const speechOriginalEl = document.getElementById("speech-original");
const speechTranslEl   = document.getElementById("speech-translated");
const speechStatusEl   = document.getElementById("speech-status");
let recognition = null, isListening = false;

if ("webkitSpeechRecognition" in window || "SpeechRecognition" in window) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SR();
  recognition.continuous = false; recognition.interimResults = false; recognition.lang = "en-US";
  recognition.onresult = async (event) => {
    const transcript = event.results[0][0].transcript.trim();
    speechOriginalEl.textContent = transcript;
    micHint.textContent = "Translating…";
    const tgtLang = document.getElementById("speech-tgt-lang").value;
    showSpinner("Translating speech…");
    try {
      const data = await backendTranslate(transcript, "auto", tgtLang);
      speechTranslEl.textContent = data.translated;
      showDetected("speech-detected", data.detected_lang);
      speechResult.style.display = "flex";
      lastTranslation = { source: transcript, translated: data.translated };
      setStatus(speechStatusEl, "✓ Done!", "success");
    } catch(err) {
      setStatus(speechStatusEl, "✗ " + err.message, "error");
    } finally { hideSpinner(); stopListening(); }
  };
  recognition.onerror = (e) => { setStatus(speechStatusEl, "✗ " + e.error, "error"); stopListening(); };
  recognition.onend   = () => stopListening();
} else {
  micBtn.disabled = true;
  micHint.textContent = "Speech not supported (use Chrome).";
}

micBtn.addEventListener("click", () => isListening ? (recognition.stop(), stopListening()) : startListening());
function startListening() { isListening=true; micRing.classList.add("listening"); micBtn.classList.add("active"); micHint.textContent="🔴 Listening…"; recognition.start(); }
function stopListening()  { isListening=false; micRing.classList.remove("listening"); micBtn.classList.remove("active"); micHint.textContent="Click the mic and speak"; }

document.getElementById("speak-speech-btn").addEventListener("click", () =>
  speakText(speechTranslEl.textContent, document.getElementById("speech-tgt-lang").value));
document.getElementById("copy-speech-btn").addEventListener("click", () =>
  copyToClipboard(speechTranslEl.textContent, speechStatusEl));

// ══════════════════════════════════════════════════════════════════
//  IMAGE TAB
// ══════════════════════════════════════════════════════════════════
const imageFile        = document.getElementById("image-file");
const imageDropZone    = document.getElementById("image-drop-zone");
const imagePreviewWrap = document.getElementById("image-preview-wrap");
const imagePreview     = document.getElementById("image-preview");
const translateImgBtn  = document.getElementById("translate-image-btn");
const imageStatusEl    = document.getElementById("image-status");
const imageResult      = document.getElementById("image-result");
let selectedImageFile  = null;

imageDropZone.addEventListener("dragover", e => { e.preventDefault(); imageDropZone.classList.add("drag-over"); });
imageDropZone.addEventListener("dragleave", () => imageDropZone.classList.remove("drag-over"));
imageDropZone.addEventListener("drop", e => { e.preventDefault(); imageDropZone.classList.remove("drag-over"); const f=e.dataTransfer.files[0]; if(f&&f.type.startsWith("image/")) handleImageFile(f); });
imageDropZone.addEventListener("click", e => { if(e.target.tagName!=="BUTTON") imageFile.click(); });
imageFile.addEventListener("change", () => { if(imageFile.files[0]) handleImageFile(imageFile.files[0]); });

function handleImageFile(file) {
  selectedImageFile = file;
  imagePreview.src  = URL.createObjectURL(file);
  imagePreviewWrap.style.display = "block";
  translateImgBtn.style.display  = "inline-flex";
  imageResult.style.display      = "none";
  setStatus(imageStatusEl, "Image ready: " + file.name, "success");
}

translateImgBtn.addEventListener("click", async () => {
  if (!selectedImageFile) return;
  const tgtLang = document.getElementById("image-tgt-lang").value;
  showSpinner("Running OCR…", true);
  translateImgBtn.disabled = true;
  try {
    const result = await Tesseract.recognize(selectedImageFile, "eng", {
      logger: m => { if(m.status==="recognizing text"){ setSpinnerMsg(`OCR: ${Math.round(m.progress*100)}%`); setProgress(Math.round(m.progress*100)); } }
    });
    const extracted = result.data.text.trim();
    if (!extracted) { setStatus(imageStatusEl, "✗ No text found.", "error"); hideSpinner(); return; }
    document.getElementById("image-extracted").textContent = extracted;
    setSpinnerMsg("Translating…"); setProgress(100);
    const data = await backendTranslate(extracted, "auto", tgtLang);
    document.getElementById("image-translated").textContent = data.translated;
    showDetected("image-detected", data.detected_lang);
    lastTranslation = { source: extracted, translated: data.translated };
    imageResult.style.display = "flex";
    setStatus(imageStatusEl, "✓ Done!", "success");
  } catch(err) { setStatus(imageStatusEl, "✗ " + err.message, "error"); }
  finally { translateImgBtn.disabled=false; hideSpinner(); }
});

document.getElementById("copy-image-btn").addEventListener("click", () =>
  copyToClipboard(document.getElementById("image-translated").textContent, imageStatusEl));

// ══════════════════════════════════════════════════════════════════
//  DOCUMENT TAB
// ══════════════════════════════════════════════════════════════════
const docFile         = document.getElementById("doc-file");
const docDropZone     = document.getElementById("doc-drop-zone");
const docInfo         = document.getElementById("doc-info");
const translateDocBtn = document.getElementById("translate-doc-btn");
const docStatusEl     = document.getElementById("doc-status");
const docResult       = document.getElementById("doc-result");
const docTranslated   = document.getElementById("doc-translated");
let selectedDocFile   = null;

docDropZone.addEventListener("dragover", e => { e.preventDefault(); docDropZone.classList.add("drag-over"); });
docDropZone.addEventListener("dragleave", () => docDropZone.classList.remove("drag-over"));
docDropZone.addEventListener("drop", e => {
  e.preventDefault(); docDropZone.classList.remove("drag-over");
  const f=e.dataTransfer.files[0]; const name=(f?.name||"").toLowerCase();
  if(name.endsWith(".txt")||name.endsWith(".pdf")||name.endsWith(".docx")) handleDocFile(f);
  else setStatus(docStatusEl,"✗ Only .txt, .pdf, .docx supported.","error");
});
docDropZone.addEventListener("click", e => { if(e.target.tagName!=="BUTTON") docFile.click(); });
docFile.addEventListener("change", () => { if(docFile.files[0]) handleDocFile(docFile.files[0]); });

function handleDocFile(file) {
  selectedDocFile = file;
  translateDocBtn.style.display = "inline-flex";
  docInfo.style.display = "block";
  const ext = file.name.split(".").pop().toUpperCase();
  docInfo.innerHTML = `📄 <strong>${file.name}</strong> &nbsp;·&nbsp; ${ext} &nbsp;·&nbsp; ${(file.size/1024).toFixed(1)} KB`;
  docResult.style.display = "none";
}

translateDocBtn.addEventListener("click", async () => {
  if (!selectedDocFile) return;
  const tgtLang = document.getElementById("doc-tgt-lang").value;
  showSpinner("Translating document…", true);
  translateDocBtn.disabled = true;
  setProgress(20);
  try {
    const formData = new FormData();
    formData.append("document", selectedDocFile);
    formData.append("tgt_lang", tgtLang);
    setProgress(50);
    const res  = await fetch(`${BASE_URL}/translate/document`, { method:"POST", body:formData });
    const data = await res.json();
    setProgress(90);
    if (data.error) throw new Error(data.error);
    docTranslated.value = data.translated;
    showDetected("doc-detected", data.detected_lang);
    showEngineBadge(data.engine);
    docResult.style.display = "block";
    lastTranslation = { source: data.original||"", translated: data.translated };
    setStatus(docStatusEl, `✓ Done! File type: ${data.file_type||"TXT"}`, "success");
    setProgress(100);
    document.getElementById("download-doc-btn").onclick = () => {
      const blob = new Blob([data.translated], {type:"text/plain"});
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "translated_" + selectedDocFile.name.replace(/\.[^.]+$/,".txt");
      a.click();
    };
  } catch(err) { setStatus(docStatusEl, "✗ " + err.message, "error"); }
  finally { translateDocBtn.disabled=false; hideSpinner(); }
});

document.getElementById("copy-doc-btn").addEventListener("click", () =>
  copyToClipboard(docTranslated.value, docStatusEl));

// ══════════════════════════════════════════════════════════════════
//  BACK-TRANSLATION TAB
// ══════════════════════════════════════════════════════════════════
const btBtn      = document.getElementById("bt-btn");
const btStatusEl = document.getElementById("bt-status");

btBtn.addEventListener("click", async () => {
  const text    = document.getElementById("bt-source").value.trim();
  const srcLang = document.getElementById("bt-src-lang").value;
  const viaLang = document.getElementById("bt-via-lang").value;

  if (!text)            { setStatus(btStatusEl, "✗ Please enter some text.", "error"); return; }
  if (srcLang===viaLang){ setStatus(btStatusEl, "✗ Source and via language must be different.", "error"); return; }

  showSpinner("Running back-translation… (A → B → A)", false);
  btBtn.disabled = true;
  setStatus(btStatusEl, "", "");

  try {
    const res  = await fetch(`${BASE_URL}/backtranslate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, src_lang: srcLang, via_lang: viaLang })
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    // Fill flow boxes
    document.getElementById("bt-show-original").textContent  = data.original;
    document.getElementById("bt-show-forward").textContent   = data.forward;
    document.getElementById("bt-show-backward").textContent  = data.backward;
    document.getElementById("bt-show-src-lang").textContent  = srcLang.toUpperCase();
    document.getElementById("bt-show-via-lang").textContent  = viaLang.toUpperCase();
    document.getElementById("bt-show-src-lang2").textContent = srcLang.toUpperCase();

    // Similarity score
    const sim = data.similarity;
    document.getElementById("bt-similarity").textContent = sim + "%";
    document.getElementById("bt-preservation").textContent = data.preservation + " preservation";
    const simBar = document.getElementById("bt-sim-bar");
    simBar.style.width      = sim + "%";
    simBar.style.background = sim >= 75 ? "var(--success)" : sim >= 45 ? "var(--warning)" : "var(--error)";

    // BLEU score
    if (data.bleu_score !== null && data.bleu_score !== undefined) {
      document.getElementById("bt-bleu-num").textContent   = data.bleu_score;
      document.getElementById("bt-bleu-label").textContent = data.bleu_label || "";
      const bleuBar = document.getElementById("bt-bleu-bar");
      bleuBar.style.width      = Math.min(data.bleu_score, 100) + "%";
      bleuBar.style.background = data.bleu_score>=60?"var(--success)":data.bleu_score>=20?"var(--warning)":"var(--error)";
    } else {
      document.getElementById("bt-bleu-num").textContent   = "N/A";
      document.getElementById("bt-bleu-label").textContent = "NLTK not installed";
    }

    // Engines
    document.getElementById("bt-engine-fwd").textContent = data.engine_forward  || "—";
    document.getElementById("bt-engine-bck").textContent = data.engine_backward || "—";

    // Interpretation
    let interp = "";
    if      (sim >= 75) interp = `<strong>High preservation (${sim}%)</strong> — The translation engine understood the text well. The back-translated text closely matches the original, meaning very little meaning was lost during the A→B→A roundtrip.`;
    else if (sim >= 45) interp = `<strong>Medium preservation (${sim}%)</strong> — Some meaning was preserved but some was lost. This is typical for free translation APIs on complex sentences. Try a simpler sentence or use Helsinki-NLP for better results.`;
    else                interp = `<strong>Low preservation (${sim}%)</strong> — Significant meaning was lost during translation. The engine struggled with this text. Try a shorter, simpler sentence or switch to a different via-language.`;
    document.getElementById("bt-interp").innerHTML = interp;

    document.getElementById("bt-result").style.display = "flex";
    setStatus(btStatusEl, "✓ Back-translation complete!", "success");

  } catch(err) {
    setStatus(btStatusEl, "✗ " + err.message + " — make sure Flask is running.", "error");
  } finally {
    btBtn.disabled = false;
    hideSpinner();
  }
});

// Copy back-translated text
document.getElementById("copy-bt-btn").addEventListener("click", () => {
  const text = document.getElementById("bt-show-backward").textContent;
  copyToClipboard(text, btStatusEl);
});

// ══════════════════════════════════════════════════════════════════
//  BLEU TAB
// ══════════════════════════════════════════════════════════════════
const bleuStatusEl = document.getElementById("bleu-status");

document.getElementById("calc-bleu-btn").addEventListener("click", async () => {
  const reference  = document.getElementById("bleu-reference").value.trim();
  const hypothesis = document.getElementById("bleu-hypothesis").value.trim();
  if (!reference || !hypothesis) { setStatus(bleuStatusEl, "✗ Please fill both fields.", "error"); return; }
  showSpinner("Calculating BLEU score…");
  try {
    const res  = await fetch(`${BASE_URL}/bleu`, {
      method:"POST", headers:{"Content-Type":"application/json"},
      body: JSON.stringify({reference, hypothesis})
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    document.getElementById("bleu-score-num").textContent = data.bleu_score;
    const lbl = document.getElementById("bleu-label-text");
    lbl.textContent = data.label; lbl.className = "bleu-label " + data.color;
    document.getElementById("bleu-interp").textContent   = data.interpretation;
    document.getElementById("bleu-bar").style.width      = Math.min(data.bleu_score,100) + "%";
    document.getElementById("bleu-bar").style.background = data.color==="success"?"var(--success)":data.color==="warning"?"var(--warning)":"var(--error)";
    document.getElementById("bleu-tokens").textContent   = `Reference: ${data.ref_tokens} tokens   ·   Hypothesis: ${data.hyp_tokens} tokens`;
    document.getElementById("bleu-result").style.display = "block";
    setStatus(bleuStatusEl, "", "");
  } catch(err) {
    setStatus(bleuStatusEl, "✗ " + err.message, "error");
  } finally { hideSpinner(); }
});

document.getElementById("autofill-bleu-btn").addEventListener("click", () => {
  if (!lastTranslation.translated) { setStatus(bleuStatusEl, "No translation yet — translate something first.", "error"); return; }
  document.getElementById("bleu-hypothesis").value = lastTranslation.translated;
  setStatus(bleuStatusEl, "✓ Hypothesis filled. Add your reference now.", "success");
});

// ══════════════════════════════════════════════════════════════════
//  HISTORY TAB
// ══════════════════════════════════════════════════════════════════
async function loadHistory() {
  const listEl  = document.getElementById("history-list");
  const statsEl = document.getElementById("stats-bar");
  listEl.innerHTML = '<p class="empty-msg">Loading…</p>';
  statsEl.innerHTML = "Loading…";
  try {
    const [hRes, sRes] = await Promise.all([
      fetch(`${BASE_URL}/history`), fetch(`${BASE_URL}/stats`)
    ]);
    if (!hRes.ok) throw new Error(`Server error ${hRes.status}`);
    const hData = await hRes.json();
    const sData = await sRes.json();
    const bt = sData.by_type || {};
    statsEl.innerHTML = `Total: <span>${sData.total||0}</span> &nbsp;|&nbsp; Text: <span>${bt.text||0}</span> &nbsp;|&nbsp; Speech: <span>${bt.speech||0}</span> &nbsp;|&nbsp; Image: <span>${bt.image||0}</span> &nbsp;|&nbsp; Document: <span>${bt.document||0}</span> &nbsp;|&nbsp; Back-trans: <span>${bt.backtranslate||0}</span>`;
    const history = hData.history || [];
    if (!history.length) { listEl.innerHTML='<p class="empty-msg">No translations yet.</p>'; return; }
    listEl.innerHTML = history.map(item=>`
      <div class="history-item">
        <div class="history-meta">
          <span class="history-badge badge-${item.type}">${item.type}</span>
          <span class="history-langs">${item.src_lang} → ${item.tgt_lang}</span>
          ${item.detected_lang?`<span class="history-detected">detected: ${item.detected_lang}</span>`:""}
          ${item.engine?`<span class="history-engine">${item.engine}</span>`:""}
          <span class="history-time">${item.timestamp}</span>
        </div>
        <div class="history-source">📝 ${escapeHtml(item.source||"")}</div>
        <div class="history-result">✦ ${escapeHtml(item.result||"")}</div>
      </div>`).join("");
  } catch(err) {
    listEl.innerHTML = `<p class="error-msg">⚠ Could not connect to backend.<br><small>${err.message}</small></p>`;
    statsEl.innerHTML = "Total: <span>0</span>";
  }
}

document.getElementById("clear-history-btn").addEventListener("click", async () => {
  if (!confirm("Clear all history?")) return;
  try { await fetch(`${BASE_URL}/history/clear`,{method:"DELETE"}); loadHistory(); }
  catch(err) { alert("Could not clear. Is Flask running?"); }
});

// ══════════════════════════════════════════════════════════════════
//  UTILITIES
// ══════════════════════════════════════════════════════════════════
function speakText(text, langCode) {
  if (!text || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = langCode === "auto" ? "en" : langCode;
  window.speechSynthesis.speak(u);
}
function setStatus(el, msg, type) {
  if (!el) return;
  el.textContent = msg;
  el.className   = "status-msg " + (type || "");
}
function escapeHtml(str) {
  return String(str).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

// ── Init ───────────────────────────────────────────────────────────
populateLangSelects();