const $ = (id) => document.getElementById(id);
let sourceMode = "url";
let currentJobId = null;
let pollTimer = null;
let toastTimer = null;

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function show(el, visible = true) { el.classList.toggle("hidden", !visible); }
function setBusy(busy) {
  $("processBtn").disabled = busy;
  $("processBtn").querySelector("span:first-child").textContent = busy ? "Processing..." : "Process video";
}
function switchSource(mode) {
  sourceMode = mode;
  $("urlTab").classList.toggle("active", mode === "url");
  $("fileTab").classList.toggle("active", mode === "file");
  show($("urlPanel"), mode === "url");
  show($("filePanel"), mode === "file");
}
$("urlTab").addEventListener("click", () => switchSource("url"));
$("fileTab").addEventListener("click", () => switchSource("file"));
$("newVideoBtn").addEventListener("click", resetWorkspace);
$("anotherVideoBtn").addEventListener("click", resetWorkspace);
$("retryBtn").addEventListener("click", () => { show($("errorCard"), false); $("inputCard").scrollIntoView({behavior:"smooth"}); });

$("videoFile").addEventListener("change", () => {
  const file = $("videoFile").files[0];
  $("fileName").textContent = file ? `Selected: ${file.name}` : "";
});
const dropZone = $("dropZone");
["dragenter","dragover"].forEach(evt => dropZone.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.add("dragover"); }));
["dragleave","drop"].forEach(evt => dropZone.addEventListener(evt, e => { e.preventDefault(); dropZone.classList.remove("dragover"); }));
dropZone.addEventListener("drop", e => {
  const file = e.dataTransfer.files[0];
  if (!file) return;
  const transfer = new DataTransfer();
  transfer.items.add(file);
  $("videoFile").files = transfer.files;
  $("fileName").textContent = `Selected: ${file.name}`;
});

$("processForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = new FormData();
  form.append("language", $("language").value);
  if (sourceMode === "url") {
    const url = $("sourceUrl").value.trim();
    if (!url) return toast("Paste a YouTube URL first.");
    form.append("source", url);
  } else {
    const file = $("videoFile").files[0];
    if (!file) return toast("Choose a video or audio file first.");
    form.append("file", file);
  }
  clearInterval(pollTimer);
  show($("errorCard"), false);
  show($("resultsSection"), false);
  show($("progressCard"), true);
  setBusy(true);
  $("progressTitle").textContent = "Making sense of your video";
  $("progressText").textContent = "Your video is being processed. Transcription and analysis can take a few minutes.";
  $("progressCard").scrollIntoView({behavior:"smooth", block:"center"});
  try {
    const response = await fetch("/api/process", {method:"POST", body:form});
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Could not start processing.");
    currentJobId = data.job_id;
    pollJob(currentJobId);
  } catch (err) {
    showError(err.message);
  }
});

async function pollJob(jobId) {
  try {
    const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Unable to check processing status.");
    if (data.status === "processing") {
      $("progressText").textContent = "Transcribing, summarizing and preparing your video for questions. Please keep this page open.";
      pollTimer = setTimeout(() => pollJob(jobId), 2500);
      return;
    }
    if (data.status === "error") throw new Error(data.error || "Video processing failed.");
    if (data.status === "done") {
      clearTimeout(pollTimer);
      renderResults(data.result || {});
      show($("progressCard"), false);
      show($("resultsSection"), true);
      setBusy(false);
      $("resultsSection").scrollIntoView({behavior:"smooth", block:"start"});
      toast("Your video is ready. Ask away!");
      return;
    }
    pollTimer = setTimeout(() => pollJob(jobId), 2500);
  } catch (err) {
    showError(err.message);
  }
}

function showError(message) {
  clearTimeout(pollTimer);
  show($("progressCard"), false);
  show($("errorCard"), true);
  $("errorText").textContent = message;
  setBusy(false);
}
function asText(value) {
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.map(item => typeof item === "string" ? `• ${item}` : `• ${JSON.stringify(item)}`).join("\n");
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}
function renderResults(result) {
  $("videoTitle").textContent = result.title || "Your video summary";
  $("summaryContent").textContent = asText(result.summary);
  $("transcriptContent").textContent = asText(result.transcript);
  $("transcriptCount").textContent = `${asText(result.transcript).length.toLocaleString()} characters`;
  $("actionsContent").textContent = asText(result.action_items);
  $("decisionsContent").textContent = asText(result.key_decisions);
  $("questionsContent").textContent = asText(result.open_questions);
  $("chatMessages").innerHTML = '<div class="message assistant-message"><div class="message-avatar">✦</div><div class="bubble">I’ve reviewed your video. Ask me anything about its content.</div></div>';
  show($("suggestions"), true);
  switchContentTab("summary");
}
function switchContentTab(tab) {
  document.querySelectorAll(".content-tab").forEach(button => button.classList.toggle("active", button.dataset.tab === tab));
  ["summary","transcript","actions","decisions","questions"].forEach(name => show($(name+"Panel"), name === tab));
}
document.querySelectorAll(".content-tab").forEach(button => button.addEventListener("click", () => switchContentTab(button.dataset.tab)));

$("copyTranscriptBtn").addEventListener("click", async () => {
  const text = $("transcriptContent").textContent;
  try { await navigator.clipboard.writeText(text); toast("Transcript copied."); }
  catch { toast("Clipboard access isn't available in this browser."); }
});

function addMessage(text, role) {
  const row = document.createElement("div");
  row.className = `message ${role === "user" ? "user-message" : "assistant-message"}`;
  if (role !== "user") {
    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    avatar.textContent = "✦";
    row.appendChild(avatar);
  }
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;
  row.appendChild(bubble);
  $("chatMessages").appendChild(row);
  $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
  return bubble;
}
async function sendQuestion(question) {
  if (!currentJobId) return toast("Process a video before asking questions.");
  const cleaned = question.trim();
  if (!cleaned) return;
  $("chatInput").value = "";
  show($("suggestions"), false);
  addMessage(cleaned, "user");
  const pending = addMessage("Thinking about your video…", "assistant");
  pending.classList.add("typing");
  $("sendBtn").disabled = true;
  try {
    const response = await fetch(`/api/jobs/${encodeURIComponent(currentJobId)}/chat`, {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({question:cleaned})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Couldn't get an answer.");
    pending.classList.remove("typing");
    pending.textContent = data.answer || "I couldn't find an answer in the transcript.";
  } catch (err) {
    pending.classList.remove("typing");
    pending.textContent = `Sorry, ${err.message}`;
  } finally {
    $("sendBtn").disabled = false;
    $("chatInput").focus();
  }
}
$("chatForm").addEventListener("submit", e => { e.preventDefault(); sendQuestion($("chatInput").value); });
document.querySelectorAll(".suggestion").forEach(button => button.addEventListener("click", () => sendQuestion(button.textContent)));

function resetWorkspace() {
  clearTimeout(pollTimer);
  currentJobId = null;
  $("processForm").reset();
  $("videoFile").value = "";
  $("fileName").textContent = "";
  switchSource("url");
  show($("progressCard"), false);
  show($("errorCard"), false);
  show($("resultsSection"), false);
  show($("inputCard"), true);
  setBusy(false);
  window.scrollTo({top:0, behavior:"smooth"});
}
