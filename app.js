(function () {
  const KEYS = {
    PACKS: "cm_miracle_packs_v4",
    PLAN: "cm_miracle_plan_v4",
    CHAT: "cm_miracle_chat_v4",
    THEME: "cm_miracle_theme_v4",
    ACCENT: "cm_miracle_accent_v4",
    NAME: "cm_miracle_name_v4",
    MOTTO: "cm_miracle_motto_v4",
    VIVA_COUNT: "cm_miracle_viva_count_v4"
  };

  const MODELS = ["google/gemini-2.5-flash", "gpt-4o-mini"];

  const state = {
    signedIn: false,
    puterUsername: "",
    customName: "",
    customMotto: "",
    activeTab: "home",
    inputSource: "upload",
    diagramType: "Auto-Detect",
    language: "English",
    audioLang: "English",
    topK: 3,
    auditImage: "",
    auditFileName: "",
    lastAudit: null,
    lastMermaidCode: "",
    lastCompiledCode: "",
    aiChatHistory: [],
    aiChatAttachUrl: "",
    aiChatAttachName: "",
    pdfChatHistory: [],
    vivaMode: "oral",
    oralSession: null,
    quiz: null,
    currentAudio: null,
    cameraStream: null,
    recognition: null,
    isRecording: false,
    pomoSeconds: 25 * 60,
    pomoRunning: false,
    pomoTimer: null,
    islandResetTimer: null
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* ---------------- DYNAMIC ISLAND HUD ---------------- */
  function islandNotify(text, mode = "idle", durationMs = 3400) {
    const el = $("dynamic-island");
    const dot = $("island-dot");
    const bars = $("island-bars");
    const label = $("island-text");
    if (!el) return;

    clearTimeout(state.islandResetTimer);
    label.textContent = text;
    dot.className = "island-dot";
    bars.classList.add("hidden");

    if (mode === "busy") {
      dot.classList.add("hidden");
      bars.classList.remove("hidden");
      el.classList.add("expanded");
      return;
    }
    if (mode === "rec") {
      dot.classList.add("rec");
      el.classList.add("expanded");
      return;
    }

    el.classList.add("expanded");
    state.islandResetTimer = setTimeout(() => {
      el.classList.remove("expanded");
      dot.className = "island-dot";
      bars.classList.add("hidden");
      label.textContent = getDisplayName() ? `Hi, ${getDisplayName()}` : "Studio Ready";
    }, durationMs);
  }

  function updateClock() {
    const now = new Date();
    $("island-clock").textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function togglePomodoro() {
    const btn = $("btn-pomo-toggle");
    if (state.pomoRunning) {
      clearInterval(state.pomoTimer);
      state.pomoRunning = false;
      btn.classList.remove("active");
      islandNotify("Focus timer paused");
      return;
    }
    state.pomoRunning = true;
    btn.classList.add("active");
    islandNotify("Focus session active");
    state.pomoTimer = setInterval(() => {
      state.pomoSeconds--;
      if (state.pomoSeconds <= 0) {
        clearInterval(state.pomoTimer);
        state.pomoRunning = false;
        state.pomoSeconds = 25 * 60;
        btn.classList.remove("active");
        islandNotify("Focus session complete! Take a 5-min break.");
      }
      const m = String(Math.floor(state.pomoSeconds / 60)).padStart(2, "0");
      const s = String(state.pomoSeconds % 60).padStart(2, "0");
      $("pomo-display").textContent = `${m}:${s}`;
    }, 1000);
  }

  /* ---------------- MARKDOWN RENDERER ---------------- */
  function renderMarkdown(raw) {
    const text = String(raw ?? "");
    const blocks = [];
    const withHolders = text.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, _l, code) => {
      const idx = blocks.length;
      blocks.push(`<pre><code>${esc(code.trim())}</code></pre>`);
      return `@@BLK_${idx}@@`;
    });

    const lines = withHolders.split("\n");
    let html = "";
    let inList = false;

    const fmt = (s) =>
      esc(s)
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\[page\s*\d+\]/gi, (m) => `<span class="page-pill">${m}</span>`);

    lines.forEach((line) => {
      const t = line.trim();
      const bm = t.match(/^@@BLK_(\d+)@@$/);
      if (bm) {
        if (inList) { html += "</ul>"; inList = false; }
        html += blocks[Number(bm[1])];
        return;
      }
      const lm = t.match(/^[-*]\s+(.+)$/);
      if (lm) {
        if (!inList) { html += "<ul>"; inList = true; }
        html += `<li>${fmt(lm[1])}</li>`;
        return;
      }
      if (inList) { html += "</ul>"; inList = false; }
      if (t) html += `<p>${fmt(t)}</p>`;
    });
    if (inList) html += "</ul>";
    return html || `<p>${esc(text)}</p>`;
  }

  /* ---------------- PERSONALIZATION & WISHES ---------------- */
  function getDisplayName() {
    return (state.customName || state.puterUsername || "").trim();
  }

  function getTimeGreeting() {
    const hr = new Date().getHours();
    if (hr < 5) return "Late night focus";
    if (hr < 12) return "Good morning";
    if (hr < 17) return "Good afternoon";
    if (hr < 21) return "Good evening";
    return "Good night";
  }

  function updateGreetingsAndStats() {
    const greet = getTimeGreeting();
    const name = getDisplayName();
    $("auth-greeting").textContent = name ? `${greet}, ${name}.` : `${greet}.`;
    $("hero-wish").textContent = name ? `${greet}, ${name}!` : `${greet}!`;
    $("hero-motto").textContent = state.customMotto ||
      "Draw or scan a diagram, compile sketches into executable code, or enter the live Oral Viva room.";

    $("live-date-pill").textContent = new Date().toLocaleDateString(undefined, {
      weekday: "long", month: "short", day: "numeric"
    });

    const packs = getPacks();
    $("stat-packs").textContent = String(packs.length);

    const scored = packs.filter((p) => typeof p.score === "number");
    $("stat-score").textContent = scored.length
      ? `${Math.round(scored.reduce((a, b) => a + b.score, 0) / scored.length)}%`
      : "—";

    const info = window.DiagramRAG.getInfo();
    $("stat-pdf").textContent = info.hasDoc ? info.fileName : "None";
    $("stat-viva").textContent = String(Number(localStorage.getItem(KEYS.VIVA_COUNT) || "0"));
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(KEYS.THEME, theme);
    document.querySelectorAll("#modal-theme-pills .pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.themeChoice === theme);
    });
  }

  function applyAccent(accent) {
    document.documentElement.setAttribute("data-accent", accent);
    localStorage.setItem(KEYS.ACCENT, accent);
    document.querySelectorAll("#accent-swatches .swatch").forEach((s) => {
      s.classList.toggle("active", s.dataset.accent === accent);
    });
  }

  /* ---------------- COMMAND PALETTE (CTRL+K) ---------------- */
  const COMMANDS = [
    { label: "Go to Studio Home", cat: "NAV", run: () => switchTab("home") },
    { label: "Open X-Ray Diagram Lab", cat: "NAV", run: () => switchTab("audit") },
    { label: "Open Live SketchPad", cat: "DRAW", run: () => { switchTab("audit"); switchInputSource("draw"); } },
    { label: "Open AI Assistant", cat: "NAV", run: () => switchTab("aichat") },
    { label: "Enter Live Oral Viva Examiner", cat: "VIVA", run: () => switchTab("viva") },
    { label: "Open PDF Q&A", cat: "NAV", run: () => switchTab("pdfchat") },
    { label: "Open Study Packs", cat: "NAV", run: () => switchTab("packs") },
    { label: "Open Practice Planner", cat: "NAV", run: () => switchTab("planner") },
    { label: "Toggle Obsidian Dark / Porcelain Light", cat: "THEME", run: () => applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark") },
    { label: "Personalize Name & Accent Aura", cat: "STUDIO", run: () => openProfileModal() },
    { label: "Start / Pause 25m Focus Timer", cat: "FOCUS", run: () => togglePomodoro() },
    { label: "Upload Reference PDF", cat: "PDF", run: () => $("global-pdf-input").click() }
  ];

  function openCmdPalette() {
    $("cmd-modal").classList.remove("hidden");
    $("cmd-input").value = "";
    renderCmdList("");
    $("cmd-input").focus();
  }

  function closeCmdPalette() {
    $("cmd-modal").classList.add("hidden");
  }

  function renderCmdList(query) {
    const q = query.trim().toLowerCase();
    const list = COMMANDS.filter((c) => c.label.toLowerCase().includes(q) || c.cat.toLowerCase().includes(q));
    const box = $("cmd-list");
    box.innerHTML = list.map((c, idx) => `
      <button type="button" class="cmd-item" data-cmd-idx="${idx}">
        <span>${esc(c.label)}</span>
        <span class="cmd-cat">${esc(c.cat)}</span>
      </button>`).join("");
    box.querySelectorAll("[data-cmd-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = list[Number(btn.dataset.cmdIdx)];
        closeCmdPalette();
        if (item) item.run();
      });
    });
  }

  /* ---------------- AUTH ---------------- */
  function updateAuthUI() {
    const shown = getDisplayName() || "Guest";
    $("user-avatar").textContent = shown.charAt(0).toUpperCase();
    $("user-name").textContent = shown;
    if (state.signedIn) {
      $("user-dot").classList.add("online");
      $("user-sub").textContent = "Online";
      $("btn-auth-toggle").textContent = "Logout";
    } else {
      $("user-dot").classList.remove("online");
      $("user-sub").textContent = "Guest";
      $("btn-auth-toggle").textContent = "Sign In";
    }
    updateGreetingsAndStats();
  }

  function showWorkspace() {
    $("auth-screen").classList.add("hidden");
    $("app-shell").classList.remove("hidden");
    $("dynamic-island").classList.remove("hidden");
    updateAuthUI();
    islandNotify(`${getTimeGreeting()}${getDisplayName() ? ", " + getDisplayName() : ""}!`);
  }

  function showAuthScreen() {
    $("app-shell").classList.add("hidden");
    $("dynamic-island").classList.add("hidden");
    $("auth-screen").classList.remove("hidden");
    updateAuthUI();
  }

  function captureAuthName() {
    const val = $("auth-name-input").value.trim();
    if (val) {
      state.customName = val;
      localStorage.setItem(KEYS.NAME, val);
    }
  }

  async function syncUser() {
    if (typeof puter === "undefined" || !puter.auth) return false;
    try {
      if (puter.auth.isSignedIn()) {
        const user = await puter.auth.getUser();
        state.signedIn = true;
        state.puterUsername = (user && user.username) ? user.username : "Student";
        updateAuthUI();
        return true;
      }
    } catch (_) {}
    state.signedIn = false;
    state.puterUsername = "";
    updateAuthUI();
    return false;
  }

  async function handleSignIn() {
    captureAuthName();
    if (typeof puter === "undefined" || !puter.auth) {
      islandNotify("Run via Live Server or HTTPS to sign in");
      return false;
    }
    try {
      await puter.auth.signIn();
      const ok = await syncUser();
      if (ok) { showWorkspace(); return true; }
    } catch (_) {
      islandNotify("Sign-in cancelled");
    }
    return false;
  }

  async function handleSignOut() {
    stopAudio();
    try {
      if (typeof puter !== "undefined" && puter.auth && puter.auth.isSignedIn()) {
        await puter.auth.signOut();
      }
    } catch (_) {}
    state.signedIn = false;
    state.puterUsername = "";
    showAuthScreen();
  }

  async function ensureSignedIn() {
    if (typeof puter === "undefined" || !puter.auth) {
      throw new Error("Open via Live Server or HTTPS to connect AI.");
    }
    if (puter.auth.isSignedIn()) {
      if (!state.signedIn) await syncUser();
      return true;
    }
    const ok = await handleSignIn();
    if (!ok) throw new Error("Please sign in to continue.");
    return true;
  }

  /* ---------------- AI ENGINE (STANDARD + STREAMING) ---------------- */
  function extractText(resp) {
    if (typeof resp === "string") return resp;
    if (!resp) return "";
    if (typeof resp.text === "string") return resp.text;
    const msg = resp.message || (resp.choices && resp.choices[0] && resp.choices[0].message);
    if (msg) {
      if (typeof msg.content === "string") return msg.content;
      if (Array.isArray(msg.content)) {
        return msg.content.map((p) => (typeof p === "string" ? p : p.text || "")).join("\n");
      }
    }
    return "";
  }

  async function callAI(prompt, imageDataUrl = null) {
    await ensureSignedIn();
    let lastErr = null;
    for (const model of MODELS) {
      try {
        const resp = imageDataUrl
          ? await puter.ai.chat(prompt, imageDataUrl, { model })
          : await puter.ai.chat(prompt, { model });
        const txt = extractText(resp).trim();
        if (txt) return txt;
      } catch (err) {
        lastErr = err;
      }
    }
    try {
      const resp = imageDataUrl
        ? await puter.ai.chat(prompt, imageDataUrl)
        : await puter.ai.chat(prompt);
      const txt = extractText(resp).trim();
      if (txt) return txt;
    } catch (err) {
      lastErr = err;
    }
    throw lastErr || new Error("Unable to reach AI service.");
  }

  async function streamAI(prompt, imageDataUrl, onChunk) {
    await ensureSignedIn();
    try {
      const resp = imageDataUrl
        ? await puter.ai.chat(prompt, imageDataUrl, { model: MODELS[0], stream: true })
        : await puter.ai.chat(prompt, { model: MODELS[0], stream: true });

      if (resp && typeof resp[Symbol.asyncIterator] === "function") {
        let full = "";
        for await (const part of resp) {
          const piece = part?.text || part?.choices?.[0]?.delta?.content || "";
          if (piece) {
            full += piece;
            onChunk(full);
          }
        }
        if (full.trim()) return full.trim();
      } else {
        const direct = extractText(resp).trim();
        if (direct) { onChunk(direct); return direct; }
      }
    } catch (_) {}
    const fallback = await callAI(prompt, imageDataUrl);
    onChunk(fallback);
    return fallback;
  }

  function parseJSONSafe(raw) {
    const cleaned = (raw || "").replace(/```(?:json)?|```/gi, "").trim();
    const s = cleaned.indexOf("{");
    const e = cleaned.lastIndexOf("}");
    if (s === -1 || e === -1 || e <= s) return null;
    try {
      const obj = JSON.parse(cleaned.slice(s, e + 1));
      return obj && typeof obj === "object" ? obj : null;
    } catch (_) {
      return null;
    }
  }

  /* ---------------- INTERACTIVE SKETCHPAD CANVAS ---------------- */
  const pad = {
    canvas: null, ctx: null, tool: "pen", drawing: false,
    startX: 0, startY: 0, snapshot: null, history: [], hasInk: false
  };

  function initSketchPad() {
    pad.canvas = $("sketch-canvas");
    pad.ctx = pad.canvas.getContext("2d");
    clearSketchPad(false);

    const getPos = (e) => {
      const rect = pad.canvas.getBoundingClientRect();
      const pt = e.touches ? e.touches[0] : e;
      return {
        x: (pt.clientX - rect.left) * (pad.canvas.width / rect.width),
        y: (pt.clientY - rect.top) * (pad.canvas.height / rect.height)
      };
    };

    const start = (e) => {
      e.preventDefault();
      pad.drawing = true;
      pad.hasInk = true;
      const p = getPos(e);
      pad.startX = p.x; pad.startY = p.y;
      pad.snapshot = pad.ctx.getImageData(0, 0, pad.canvas.width, pad.canvas.height);
      pad.history.push(pad.snapshot);
      if (pad.history.length > 20) pad.history.shift();
      pad.ctx.beginPath();
      pad.ctx.moveTo(p.x, p.y);
    };

    const move = (e) => {
      if (!pad.drawing) return;
      e.preventDefault();
      const p = getPos(e);
      const ctx = pad.ctx;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (pad.tool === "pen" || pad.tool === "eraser") {
        ctx.strokeStyle = pad.tool === "eraser" ? "#ffffff" : "#0f172a";
        ctx.lineWidth = pad.tool === "eraser" ? 20 : 3;
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        return;
      }

      ctx.putImageData(pad.snapshot, 0, 0);
      ctx.strokeStyle = "#0f172a";
      ctx.fillStyle = "#0f172a";
      ctx.lineWidth = 3;

      if (pad.tool === "rect") {
        ctx.strokeRect(pad.startX, pad.startY, p.x - pad.startX, p.y - pad.startY);
      } else if (pad.tool === "circle") {
        const r = Math.hypot(p.x - pad.startX, p.y - pad.startY);
        ctx.beginPath();
        ctx.arc(pad.startX, pad.startY, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pad.tool === "line") {
        ctx.beginPath();
        ctx.moveTo(pad.startX, pad.startY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        const ang = Math.atan2(p.y - pad.startY, p.x - pad.startX);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - 12 * Math.cos(ang - 0.45), p.y - 12 * Math.sin(ang - 0.45));
        ctx.lineTo(p.x - 12 * Math.cos(ang + 0.45), p.y - 12 * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();
      }
    };

    const stop = () => { pad.drawing = false; };

    pad.canvas.addEventListener("mousedown", start);
    pad.canvas.addEventListener("mousemove", move);
    window.addEventListener("mouseup", stop);
    pad.canvas.addEventListener("touchstart", start, { passive: false });
    pad.canvas.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", stop);
  }

  function clearSketchPad(notify = true) {
    if (!pad.ctx) return;
    pad.ctx.fillStyle = "#ffffff";
    pad.ctx.fillRect(0, 0, pad.canvas.width, pad.canvas.height);
    pad.ctx.strokeStyle = "#e2e8f0";
    pad.ctx.lineWidth = 1;
    for (let x = 24; x < pad.canvas.width; x += 24) {
      pad.ctx.beginPath(); pad.ctx.moveTo(x, 0); pad.ctx.lineTo(x, pad.canvas.height); pad.ctx.stroke();
    }
    for (let y = 24; y < pad.canvas.height; y += 24) {
      pad.ctx.beginPath(); pad.ctx.moveTo(0, y); pad.ctx.lineTo(pad.canvas.width, y); pad.ctx.stroke();
    }
    pad.history = [];
    pad.hasInk = false;
    if (notify) islandNotify("Canvas cleared");
  }

  function undoSketchPad() {
    if (!pad.history.length) return;
    pad.ctx.putImageData(pad.history.pop(), 0, 0);
  }

  function switchInputSource(src) {
    state.inputSource = src;
    document.querySelectorAll("#input-source-tabs .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.src === src);
    });
    $("panel-src-upload").classList.toggle("hidden", src !== "upload");
    $("panel-src-draw").classList.toggle("hidden", src !== "draw");
  }

  /* ---------------- IMAGE & CAMERA ---------------- */
  function resizeImageFile(file, maxDim = 920) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read image."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Invalid image format."));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const c = document.createElement("canvas");
          c.width = width; c.height = height;
          const ctx = c.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(c.toDataURL("image/jpeg", 0.88));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function openCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      islandNotify("Camera not supported in this browser");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      state.cameraStream = stream;
      $("camera-video").srcObject = stream;
      $("camera-modal").classList.remove("hidden");
    } catch (_) {
      islandNotify("Camera permission denied");
    }
  }

  function closeCamera() {
    if (state.cameraStream) {
      state.cameraStream.getTracks().forEach((t) => t.stop());
      state.cameraStream = null;
    }
    $("camera-video").srcObject = null;
    $("camera-modal").classList.add("hidden");
  }

  function snapCameraPhoto() {
    const v = $("camera-video");
    if (!v.videoWidth) return;
    const maxDim = 920;
    let w = v.videoWidth, h = v.videoHeight;
    if (w > maxDim || h > maxDim) {
      const r = Math.min(maxDim / w, maxDim / h);
      w = Math.round(w * r); h = Math.round(h * r);
    }
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(v, 0, 0, w, h);
    setAuditPhoto(c.toDataURL("image/jpeg", 0.9), "camera_sketch.jpg");
    closeCamera();
    islandNotify("Sketch captured");
  }

  function setAuditPhoto(url, name) {
    state.auditImage = url;
    state.auditFileName = name;
    $("input-preview-img").src = url;
    $("preview-file-name").textContent = name;
    $("dropzone-empty").classList.add("hidden");
    $("dropzone-preview").classList.remove("hidden");
  }

  function clearAuditPhoto() {
    state.auditImage = "";
    state.auditFileName = "";
    $("photo-input").value = "";
    $("dropzone-preview").classList.add("hidden");
    $("dropzone-empty").classList.remove("hidden");
  }

  /* ---------------- PDF SYNC ---------------- */
  function updatePdfUI() {
    const info = window.DiagramRAG.getInfo();
    if (info.hasDoc) {
      $("sidebar-pdf-name").textContent = info.fileName;
      $("sidebar-pdf-meta").textContent = `${info.pageCount} page(s) indexed`;
      $("btn-sidebar-pdf").textContent = "Change";
      $("audit-pdf-name").textContent = info.fileName;
      $("audit-pdf-meta").textContent = `${info.pageCount} page(s) ready for citations`;
      $("btn-upload-pdf-audit").textContent = "Replace";
      $("btn-remove-pdf").classList.remove("hidden");
      $("pdfchat-doc-name").textContent = info.fileName;
      $("pdfchat-doc-meta").textContent = `${info.pageCount} page(s) · ${info.chunkCount} section(s)`;
    } else {
      $("sidebar-pdf-name").textContent = "No PDF attached";
      $("sidebar-pdf-meta").textContent = "Optional notes or syllabus";
      $("btn-sidebar-pdf").textContent = "Upload";
      $("audit-pdf-name").textContent = "No PDF attached";
      $("audit-pdf-meta").textContent = "Attach syllabus or rules for page citations";
      $("btn-upload-pdf-audit").textContent = "Upload";
      $("btn-remove-pdf").classList.add("hidden");
      $("pdfchat-doc-name").textContent = "No PDF uploaded";
      $("pdfchat-doc-meta").textContent = "Upload a PDF document to begin.";
    }
    renderPdfChat();
    updateGreetingsAndStats();
  }

  async function handlePdfUpload(file) {
    if (!file) return;
    try {
      islandNotify("Indexing PDF...", "busy");
      await window.DiagramRAG.loadPdfFile(file);
      updatePdfUI();
      islandNotify(`Indexed ${file.name}`);
    } catch (err) {
      islandNotify(err.message || "PDF error");
    }
  }

  /* ---------------- X-RAY AUDIT + SPATIAL PINS + BEFORE/AFTER + COMPILER ---------------- */
  function computeReadinessScore(errors, explicitScore) {
    if (typeof explicitScore === "number" && explicitScore >= 0 && explicitScore <= 100) {
      return Math.round(explicitScore);
    }
    let s = 100;
    (errors || []).forEach((e) => {
      const k = String(e.severity || "Medium").toLowerCase();
      s -= k.startsWith("h") ? 22 : k.startsWith("l") ? 6 : 12;
    });
    return Math.max(10, Math.min(100, s));
  }

  function animateScoreRing(score) {
    const circle = $("score-ring-fill");
    const circumference = 264;
    const offset = circumference - (circumference * score) / 100;
    const color = score < 55 ? "#f43f5e" : score < 85 ? "#f59e0b" : "#10b981";
    const verdict = score < 55 ? "Needs Major Fixes" : score < 85 ? "Almost Ready — Polish Fixes" : "Ready to Submit";

    circle.style.stroke = color;
    circle.style.strokeDashoffset = String(circumference);
    requestAnimationFrame(() => requestAnimationFrame(() => { circle.style.strokeDashoffset = String(offset); }));
    $("score-ring-text").textContent = `${score}%`;
    $("score-verdict").textContent = verdict;
  }

  function switchXrayViewMode(mode) {
    document.querySelectorAll("#xray-view-modes .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.vmode === mode);
    });
    $("stage-xray").classList.toggle("hidden", mode !== "xray");
    $("stage-compare").classList.toggle("hidden", mode !== "compare");
    $("stage-redraw").classList.toggle("hidden", mode !== "redraw");
  }

  async function renderMermaidSVG(code) {
    state.lastMermaidCode = "";
    const clean = String(code || "").replace(/```(?:mermaid)?|```/gi, "").trim();
    const redrawBox = $("mermaid-preview");
    const cmpSlot = $("compare-mermaid-slot");
    if (!clean || typeof mermaid === "undefined") {
      redrawBox.innerHTML = `<span class="muted-xs" style="color:#64748b">Digital redraw not available for this image.</span>`;
      cmpSlot.innerHTML = redrawBox.innerHTML;
      return;
    }
    try {
      mermaid.initialize({ startOnLoad: false, theme: "default", securityLevel: "loose" });
      const { svg } = await mermaid.render("mmd-" + Date.now(), clean);
      redrawBox.innerHTML = svg;
      cmpSlot.innerHTML = svg;
      state.lastMermaidCode = clean;
    } catch (_) {
      redrawBox.innerHTML = `<span class="muted-xs" style="color:#64748b">Could not render vector preview.</span>`;
      cmpSlot.innerHTML = redrawBox.innerHTML;
    }
  }

  function highlightIssue(idx) {
    document.querySelectorAll(".xray-pin").forEach((p) => p.classList.toggle("active", Number(p.dataset.pinIdx) === idx));
    document.querySelectorAll(".fix-card").forEach((c) => c.classList.toggle("highlighted", Number(c.dataset.cardIdx) === idx));
  }

  async function renderAuditResults(data, imageUrl) {
    const errors = Array.isArray(data.errors) ? data.errors : [];
    const elements = Array.isArray(data.elements) ? data.elements : [];
    const score = computeReadinessScore(errors, data.score);
    const imgSrc = imageUrl || data.imageUrl || "";

    state.lastAudit = { ...data, score, imageUrl: imgSrc };
    state.lastCompiledCode = "";
    $("compiler-output-wrap").classList.add("hidden");
    $("dryrun-trace").classList.add("hidden");

    const fixWord = errors.length === 1 ? "fix" : "fixes";
    $("res-heading").textContent = `${errors.length} ${fixWord} pinpointed`;
    $("res-subtitle").textContent = `${data.type || state.diagramType} · ${data.title || "X-Ray Audit"}`;
    $("score-summary-short").textContent = data.summary || "";

    if (imgSrc) {
      $("res-img").src = imgSrc;
      $("res-img").classList.remove("hidden");
      $("compare-sketch-img").src = imgSrc;
    } else {
      $("res-img").classList.add("hidden");
    }

    // Spatial X-Ray Pins Layer
    const pinsLayer = $("xray-pins-layer");
    pinsLayer.innerHTML = "";
    if (imgSrc && errors.length) {
      errors.forEach((er, idx) => {
        const sev = String(er.severity || "Medium").toLowerCase();
        const cls = sev.startsWith("h") ? "high" : sev.startsWith("l") ? "low" : "med";
        const px = typeof er.x === "number" && er.x >= 5 && er.x <= 95 ? er.x : Math.min(85, 22 + idx * 24);
        const py = typeof er.y === "number" && er.y >= 5 && er.y <= 95 ? er.y : (idx % 2 === 0 ? 36 : 64);
        const pin = document.createElement("button");
        pin.type = "button";
        pin.className = `xray-pin sev-${cls}`;
        pin.dataset.pinIdx = String(idx);
        pin.style.left = `${px}%`;
        pin.style.top = `${py}%`;
        pin.textContent = String(idx + 1);
        pin.title = er.issue || `Issue #${idx + 1}`;
        pin.addEventListener("click", () => {
          highlightIssue(idx);
          const card = document.querySelector(`.fix-card[data-card-idx="${idx}"]`);
          if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
        pinsLayer.appendChild(pin);
      });
    }

    $("res-elements").innerHTML = elements.length
      ? elements.map((el) => `<span class="tag">${esc(el)}</span>`).join("")
      : `<span class="muted-xs">None detected</span>`;

    const listEl = $("res-errors-list");
    if (!errors.length) {
      listEl.innerHTML = `<div class="fix-card sev-low"><div class="fix-title">Clean Diagram</div><div class="fix-desc">${esc(data.summary || "No issues detected.")}</div></div>`;
    } else {
      listEl.innerHTML = errors.map((er, idx) => {
        const sev = String(er.severity || "Medium").toLowerCase();
        const cls = sev.startsWith("h") ? "high" : sev.startsWith("l") ? "low" : "med";
        const lbl = cls === "high" ? "HIGH" : cls === "low" ? "LOW" : "MEDIUM";
        const pg = er.page ? `<span class="page-pill">[${esc(String(er.page).replace(/^\[|\]$/g, ""))}]</span>` : "";
        return `
          <div class="fix-card sev-${cls}" data-card-idx="${idx}">
            <div class="fix-top">
              <span class="badge badge-${cls}">Pin #${idx + 1} &middot; ${lbl}</span>
              ${pg}
            </div>
            <div class="fix-title">${esc(er.issue || "Issue")}</div>
            <div class="fix-desc"><strong>Fix:</strong> ${esc(er.fix || "")}</div>
          </div>`;
      }).join("");

      listEl.querySelectorAll(".fix-card").forEach((card) => {
        const idx = Number(card.dataset.cardIdx);
        card.addEventListener("mouseenter", () => highlightIssue(idx));
        card.addEventListener("click", () => highlightIssue(idx));
      });
    }

    $("res-summary").textContent = data.summary || "Audit complete.";
    $("audit-input-view").classList.add("hidden");
    $("audit-results-view").classList.remove("hidden");
    switchXrayViewMode("xray");
    animateScoreRing(score);
    await renderMermaidSVG(data.mermaid || "");
  }

  async function runAudit() {
    let targetImg = state.auditImage;
    if (state.inputSource === "draw") {
      if (!pad.hasInk) {
        islandNotify("Draw a diagram on the SketchPad first");
        return;
      }
      targetImg = pad.canvas.toDataURL("image/png");
    }
    if (!targetImg) {
      islandNotify("Upload, capture, or draw a diagram first");
      return;
    }

    const btn = $("btn-run-audit");
    btn.disabled = true;
    btn.textContent = "Scanning with X-Ray AI...";
    islandNotify("Running X-Ray spatial audit...", "busy");

    try {
      const notes = $("audit-notes").value.trim();
      let refBlock = "Use standard academic technical diagram notation conventions.";
      if (window.DiagramRAG.hasDocument()) {
        const rag = window.DiagramRAG.search(`${state.diagramType} ${notes} rules notation`, state.topK);
        if (rag.context) refBlock = `Reference PDF Rules (cite page numbers like "page 2"):\n${rag.context}`;
      }

      const prompt =
        `You are an elite technical diagram vision auditor.\n` +
        `Inspect the image (category: ${state.diagramType}).\n` +
        (notes ? `User focus: ${notes}\n` : "") +
        `Return ONLY valid JSON (no markdown fences) with this EXACT schema:\n` +
        `{"title":"short title","score":0,"elements":["..."],"errors":[{"issue":"...","severity":"High|Medium|Low","fix":"...","page":"","x":50,"y":50}],"summary":"concise 1-2 sentence spoken brief","mermaid":"valid Mermaid.js code for the FIXED diagram (flowchart TD, stateDiagram-v2, erDiagram, or classDiagram)"}\n` +
        `Critical Rules:\n` +
        `- For each error, estimate its visual location on the image as percentage coordinates "x" (10-90, left-to-right) and "y" (10-90, top-to-bottom) so we can pin a red-pen callout directly on the mistake.\n` +
        `- Set "score" (0-100) honestly.\n` +
        `- If not a technical diagram, return {"title":"Not a Diagram","score":0,"elements":[],"errors":[],"summary":"Please provide a technical diagram.","mermaid":""}.\n` +
        `- Only fill "page" when citing Reference PDF Rules.\n` +
        `- Write issue, fix, and summary in ${state.language}.\n\n` +
        refBlock;

      const raw = await callAI(prompt, targetImg);
      const parsed = parseJSONSafe(raw);
      if (!parsed) throw new Error("Could not parse X-Ray response. Try again.");
      parsed.type = state.diagramType;
      await renderAuditResults(parsed, targetImg);
      islandNotify("X-Ray Audit complete");
    } catch (err) {
      islandNotify(err.message || "Audit failed");
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<span>Run X-Ray Audit</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';
    }
  }

  /* ---------------- MIRACLE COMPILER: SKETCH-TO-CODE & LIVE DRY-RUN ---------------- */
  async function compileSketchToCode() {
    if (!state.lastAudit) return;
    const lang = $("compile-lang").value;
    const btn = $("btn-compile-sketch");
    btn.disabled = true;
    btn.textContent = "Compiling...";
    islandNotify(`Compiling diagram to ${lang}...`, "busy");

    try {
      const prompt =
        `Convert this corrected technical diagram into clean, runnable, well-structured ${lang} code.\n` +
        `Diagram Title: ${state.lastAudit.title}\n` +
        `Category: ${state.lastAudit.type}\n` +
        `Elements: ${(state.lastAudit.elements || []).join(", ")}\n` +
        `Mermaid representation:\n${state.lastMermaidCode || "N/A"}\n` +
        `Summary: ${state.lastAudit.summary}\n\n` +
        `Return ONLY the raw ${lang} code (no explanation prose, no markdown fences).`;

      const raw = await callAI(prompt, state.lastAudit.imageUrl || null);
      const code = raw.replace(/^```[\w]*\n?|```$/g, "").trim();
      state.lastCompiledCode = code;
      $("compiled-lang-label").textContent = `${lang} · Compiled from Sketch`;
      $("compiled-code-pre").textContent = code;
      $("compiler-output-wrap").classList.remove("hidden");
      $("dryrun-trace").classList.add("hidden");
      islandNotify(`Compiled to ${lang}`);
    } catch (err) {
      islandNotify(err.message || "Compilation failed");
    } finally {
      btn.disabled = false;
      btn.textContent = "Compile";
    }
  }

  async function runDryRunSimulation() {
    const testVal = $("dryrun-input").value.trim();
    if (!testVal) {
      islandNotify("Enter a test input to simulate");
      return;
    }
    const btn = $("btn-run-dryrun");
    btn.disabled = true;
    btn.textContent = "Tracing...";
    islandNotify("Simulating step-by-step trace...", "busy");

    try {
      const prompt =
        `Perform a step-by-step dry-run simulation of this diagram / compiled code on the given input.\n` +
        `Code:\n${state.lastCompiledCode}\n` +
        `Test Input: ${testVal}\n` +
        `Return ONLY valid JSON: {"steps":["Step description 1","Step description 2"],"result":"Final output or Accept/Reject verdict"}`;

      const raw = await callAI(prompt);
      const parsed = parseJSONSafe(raw);
      const box = $("dryrun-trace");
      if (parsed && Array.isArray(parsed.steps)) {
        box.innerHTML =
          parsed.steps.map((st, i) => `<div class="trace-step"><span class="trace-num">0${i + 1}</span><span>${esc(st)}</span></div>`).join("") +
          `<div class="mt-12"><span class="badge badge-ok">Result</span> <strong style="margin-left:6px">${esc(parsed.result || "")}</strong></div>`;
      } else {
        box.innerHTML = renderMarkdown(raw);
      }
      box.classList.remove("hidden");
      islandNotify("Dry-run trace complete");
    } catch (err) {
      islandNotify(err.message || "Simulation failed");
    } finally {
      btn.disabled = false;
      btn.textContent = "Simulate";
    }
  }

  /* ---------------- AUDIO / SPEECH ---------------- */
  function stopAudio() {
    if (state.currentAudio) {
      try { state.currentAudio.pause(); } catch (_) {}
      state.currentAudio = null;
    }
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    $("btn-stop-audio").classList.add("hidden");
    $("audio-status").textContent = "";
    const orb = $("viva-orb");
    if (orb) orb.classList.remove("speaking");
  }

  function speakTextBrowser(text, lang, onDone) {
    if (!window.speechSynthesis) { if (onDone) onDone(); return; }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = lang === "Telugu" ? "te-IN" : "en-US";
    utt.onend = () => { if (onDone) onDone(); };
    utt.onerror = () => { if (onDone) onDone(); };
    window.speechSynthesis.speak(utt);
  }

  async function readSummaryAloud() {
    const text = ($("res-summary").textContent || "").trim();
    if (!text) return;
    stopAudio();
    $("audio-status").textContent = "Playing...";
    $("btn-stop-audio").classList.remove("hidden");
    islandNotify("Playing audio brief", "busy");

    try {
      if (typeof puter !== "undefined" && puter.ai && puter.ai.txt2speech && puter.auth && puter.auth.isSignedIn()) {
        const audio = await puter.ai.txt2speech(text.slice(0, 480));
        if (audio && typeof audio.play === "function") {
          state.currentAudio = audio;
          audio.onended = () => { stopAudio(); islandNotify("Audio finished"); };
          await audio.play();
          return;
        }
      }
    } catch (_) {}

    speakTextBrowser(text, state.audioLang, () => { stopAudio(); islandNotify("Audio finished"); });
  }

  /* ---------------- TAB 02: STREAMING AI ASSISTANT + MIC ---------------- */
  function saveAiChatHistory() {
    try {
      const lean = state.aiChatHistory.filter((m) => !m.pending).slice(-24).map((m) => ({ role: m.role, text: m.text }));
      localStorage.setItem(KEYS.CHAT, JSON.stringify(lean));
    } catch (_) {}
  }

  function renderAiChat() {
    const box = $("aichat-messages");
    if (!state.aiChatHistory.length) {
      const name = getDisplayName();
      box.innerHTML = `
        <div class="empty-chat">
          <div class="empty-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          </div>
          <div class="empty-title">${name ? `Hey ${esc(name)}, ready to build?` : "AI Assistant Ready"}</div>
          <p class="empty-sub">Stream answers in real time, dictate with voice, or attach any diagram image.</p>
        </div>`;
      return;
    }

    box.innerHTML = state.aiChatHistory.map((m, idx) => {
      const imgHtml = m.image ? `<img src="${m.image}" alt="Attachment" />` : "";
      const bodyHtml = m.pending && !m.text
        ? `<div class="typing-dots"><span></span><span></span><span></span></div>`
        : m.role === "user"
          ? `<p>${esc(m.text).replace(/\n/g, "<br>")}</p>`
          : renderMarkdown(m.text);
      const copyHtml = m.role === "assistant" && !m.pending
        ? `<div class="msg-actions"><button type="button" class="copy-btn" data-copy-ai="${idx}">Copy</button></div>`
        : "";
      return `<div class="msg-row ${m.role}"><div class="msg-bubble">${imgHtml}${bodyHtml}</div>${copyHtml}</div>`;
    }).join("");

    box.querySelectorAll("[data-copy-ai]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const msg = state.aiChatHistory[Number(btn.dataset.copyAi)];
        if (!msg) return;
        try { await navigator.clipboard.writeText(msg.text); islandNotify("Copied to clipboard"); } catch (_) {}
      });
    });
    box.scrollTop = box.scrollHeight;
  }

  function clearAiAttachment() {
    state.aiChatAttachUrl = "";
    state.aiChatAttachName = "";
    $("aichat-file").value = "";
    $("aichat-attach-bar").classList.add("hidden");
  }

  function startSpeechDictation(targetInput, lang, onEndUi) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) { islandNotify("Voice input unavailable in this browser"); return; }
    if (state.isRecording && state.recognition) { state.recognition.stop(); return; }

    const rec = new SpeechRec();
    rec.lang = lang === "Telugu" ? "te-IN" : "en-US";
    rec.interimResults = false;
    rec.onstart = () => { state.isRecording = true; islandNotify("Listening...", "rec"); if (onEndUi) onEndUi(true); };
    rec.onresult = (e) => {
      const txt = e.results[0][0].transcript;
      targetInput.value = (targetInput.value ? targetInput.value + " " : "") + txt;
      targetInput.focus();
    };
    rec.onerror = () => islandNotify("Could not capture voice");
    rec.onend = () => { state.isRecording = false; islandNotify("Voice captured"); if (onEndUi) onEndUi(false); };
    state.recognition = rec;
    rec.start();
  }

  async function sendAiChat() {
    const input = $("aichat-input");
    const text = input.value.trim();
    const imgUrl = state.aiChatAttachUrl;
    if (!text && !imgUrl) return;

    input.value = "";
    input.style.height = "auto";
    clearAiAttachment();

    state.aiChatHistory.push({ role: "user", text: text || "Explain this image.", image: imgUrl });
    const aiIdx = state.aiChatHistory.push({ role: "assistant", text: "", pending: true }) - 1;
    renderAiChat();

    const btn = $("btn-aichat-send");
    btn.disabled = true;
    islandNotify("AI is streaming response...", "busy");

    try {
      const langPref = $("ai-chat-lang").value;
      const langRule = langPref === "Auto"
        ? "Reply in the same language the user writes in."
        : `Reply clearly in ${langPref}.`;
      const recent = state.aiChatHistory.slice(0, aiIdx).slice(-8)
        .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`).join("\n");

      const prompt =
        `You are AI CampusMate, a sharp, friendly academic & engineering assistant.\n` +
        `${langRule}\nUse concise bullet points and code blocks when helpful.\n\n` +
        `Conversation:\n${recent}\nAssistant:`;

      const finalTxt = await streamAI(prompt, imgUrl || null, (partial) => {
        state.aiChatHistory[aiIdx].text = partial;
        renderAiChat();
      });
      state.aiChatHistory[aiIdx] = { role: "assistant", text: finalTxt, pending: false };
      saveAiChatHistory();
      islandNotify("Response complete");
    } catch (err) {
      state.aiChatHistory[aiIdx] = { role: "assistant", text: err.message || "Error occurred.", pending: false };
      islandNotify("Chat error");
    } finally {
      btn.disabled = false;
      renderAiChat();
    }
  }

  /* ---------------- TAB 03: LIVE ORAL VIVA EXAMINER + MCQ DRILL ---------------- */
  function switchVivaMode(mode) {
    state.vivaMode = mode;
    document.querySelectorAll("#viva-mode-switch .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.vmode === mode);
    });
    $("viva-oral-panel").classList.toggle("hidden", mode !== "oral");
    $("viva-mcq-panel").classList.toggle("hidden", mode !== "mcq");
  }

  function getVivaSource() {
    const manual = $("viva-topic-input").value.trim();
    if (manual) return { label: manual, ctx: `Topic: ${manual}` };
    if (window.DiagramRAG.hasDocument()) {
      return { label: window.DiagramRAG.getInfo().fileName, ctx: `PDF Content:\n${window.DiagramRAG.getSampleText(2200)}` };
    }
    if (state.lastAudit) {
      return {
        label: state.lastAudit.title || "Latest Diagram Audit",
        ctx: `Audited Diagram (${state.lastAudit.type}): ${state.lastAudit.summary}\nErrors: ${JSON.stringify(state.lastAudit.errors || [])}`
      };
    }
    return null;
  }

  async function startVivaSession() {
    const src = getVivaSource();
    if (!src) {
      islandNotify("Enter a topic, upload a PDF, or run a diagram audit first");
      return;
    }
    if (state.vivaMode === "mcq") {
      await generateMcqQuiz(src);
      return;
    }
    await startOralViva(src);
  }

  async function startOralViva(src) {
    const btn = $("btn-start-viva");
    btn.disabled = true;
    btn.textContent = "Entering Room...";
    islandNotify("Examiner preparing viva question...", "busy");

    try {
      const lang = $("viva-lang").value;
      const prompt =
        `You are a strict yet encouraging university external viva examiner.\n` +
        `Ask ONE crisp, conceptual oral viva question in ${lang} based on this context:\n${src.ctx}\n` +
        `Return ONLY the question text (1-2 sentences, no preamble).`;

      const q = await callAI(prompt);
      state.oralSession = { src, lang, round: 1, currentQ: q, history: [] };

      const prevCount = Number(localStorage.getItem(KEYS.VIVA_COUNT) || "0");
      localStorage.setItem(KEYS.VIVA_COUNT, String(prevCount + 1));
      updateGreetingsAndStats();

      $("oral-qa-box").classList.remove("hidden");
      $("oral-feedback-card").classList.add("hidden");
      $("btn-oral-next").classList.add("hidden");
      $("oral-answer-input").value = "";
      $("oral-round-badge").textContent = `Question 1 · ${src.label}`;
      $("oral-question-text").textContent = q;
      $("oral-status").textContent = "Tap the glowing orb to speak your answer, or type below";
      islandNotify("Viva started");

      if ($("toggle-oral-voice").checked) {
        $("viva-orb").classList.add("speaking");
        speakTextBrowser(q, lang, () => $("viva-orb").classList.remove("speaking"));
      }
    } catch (err) {
      islandNotify(err.message || "Could not start viva");
    } finally {
      btn.disabled = false;
      btn.textContent = "Start Session";
    }
  }

  async function evaluateOralAnswer() {
    const sess = state.oralSession;
    if (!sess) return;
    const ans = $("oral-answer-input").value.trim();
    if (!ans) { islandNotify("Speak or type your answer first"); return; }

    const btn = $("btn-oral-submit");
    btn.disabled = true;
    btn.textContent = "Grading...";
    islandNotify("Examiner evaluating answer...", "busy");

    try {
      const prompt =
        `You are an external viva examiner grading a student's oral answer in ${sess.lang}.\n` +
        `Context: ${sess.src.ctx}\n` +
        `Question Asked: ${sess.currentQ}\n` +
        `Student Answer: ${ans}\n` +
        `Return ONLY valid JSON (no markdown fences):\n` +
        `{"score":8,"feedback":"concise 2-sentence critique mentioning what was right and what was missing","followup":"one sharp follow-up cross-question based on their answer"}`;

      const raw = await callAI(prompt);
      const parsed = parseJSONSafe(raw);
      if (!parsed) throw new Error("Evaluation parse error. Try submitting again.");

      const sc = typeof parsed.score === "number" ? parsed.score : 7;
      $("oral-score-pill").textContent = `${sc} / 10`;
      $("oral-feedback-text").textContent = parsed.feedback || "";
      $("oral-feedback-card").classList.remove("hidden");
      $("btn-oral-next").classList.remove("hidden");
      sess.nextFollowup = parsed.followup || "";
      $("oral-status").textContent = `Graded ${sc}/10 — Click Next Cross-Question to continue`;
      islandNotify(`Viva Score: ${sc}/10`);

      if ($("toggle-oral-voice").checked && parsed.feedback) {
        $("viva-orb").classList.add("speaking");
        speakTextBrowser(parsed.feedback, sess.lang, () => $("viva-orb").classList.remove("speaking"));
      }
    } catch (err) {
      islandNotify(err.message || "Grading failed");
    } finally {
      btn.disabled = false;
      btn.textContent = "Submit Answer";
    }
  }

  function nextOralQuestion() {
    const sess = state.oralSession;
    if (!sess || !sess.nextFollowup) return;
    sess.round++;
    sess.currentQ = sess.nextFollowup;
    sess.nextFollowup = "";
    $("oral-round-badge").textContent = `Question ${sess.round} · ${sess.src.label}`;
    $("oral-question-text").textContent = sess.currentQ;
    $("oral-answer-input").value = "";
    $("oral-feedback-card").classList.add("hidden");
    $("btn-oral-next").classList.add("hidden");
    $("oral-status").textContent = "Tap the orb to answer the follow-up question";
    if ($("toggle-oral-voice").checked) {
      $("viva-orb").classList.add("speaking");
      speakTextBrowser(sess.currentQ, sess.lang, () => $("viva-orb").classList.remove("speaking"));
    }
  }

  /* MCQ DRILL */
  function renderVivaStage() {
    const stage = $("viva-stage");
    const qz = state.quiz;
    if (!qz) {
      stage.innerHTML = `<div class="empty-state-card"><div class="empty-title">MCQ Drill Mode</div><p class="empty-sub">Enter a topic above (or use your PDF / latest audit) and click Start Session to generate a 5-question quiz.</p></div>`;
      return;
    }
    if (qz.index >= qz.questions.length) {
      const pct = Math.round((qz.score / qz.questions.length) * 100);
      stage.innerHTML = `
        <div class="glass-card animate-pop" style="text-align:center; padding:38px 24px;">
          <span class="badge badge-ok">Drill Complete</span>
          <h2 class="page-title mt-12">Score: ${qz.score} / ${qz.questions.length} (${pct}%)</h2>
          <p class="page-subtitle">${esc(qz.title)}</p>
          <div class="empty-actions">
            <button id="btn-retry-quiz" type="button" class="btn btn-glass">Retry</button>
            <button id="btn-new-quiz" type="button" class="btn btn-primary">Reset</button>
          </div>
        </div>`;
      $("btn-retry-quiz").addEventListener("click", () => { qz.index = 0; qz.score = 0; qz.answered = false; renderVivaStage(); });
      $("btn-new-quiz").addEventListener("click", () => { state.quiz = null; renderVivaStage(); });
      return;
    }
    const item = qz.questions[qz.index];
    const pct = ((qz.index + (qz.answered ? 1 : 0)) / qz.questions.length) * 100;
    stage.innerHTML = `
      <div class="glass-card animate-up">
        <div class="quiz-head-bar">
          <span class="badge badge-neutral">Question ${qz.index + 1} / ${qz.questions.length}</span>
          <span class="muted-xs">Score: <strong>${qz.score}</strong></span>
        </div>
        <div class="quiz-progress"><div class="quiz-progress-fill" style="width:${pct}%"></div></div>
        <h3 class="quiz-q">${esc(item.q)}</h3>
        <div class="quiz-options">
          ${(item.options || []).map((opt, idx) => {
            let cls = "";
            if (qz.answered) { if (idx === item.answer) cls = "correct"; else if (idx === qz.selected) cls = "wrong"; }
            return `<button type="button" class="quiz-opt ${cls}" data-opt="${idx}" ${qz.answered ? "disabled" : ""}>${esc(opt)}</button>`;
          }).join("")}
        </div>
        ${qz.answered ? `
          <div class="quiz-exp"><strong>Explanation:</strong> ${esc(item.explanation || "")}</div>
          <div class="mt-16" style="display:flex; justify-content:flex-end;">
            <button id="btn-next-q" type="button" class="btn btn-primary btn-sm">${qz.index + 1 === qz.questions.length ? "Finish" : "Next"}</button>
          </div>` : ""}
      </div>`;

    stage.querySelectorAll("[data-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (qz.answered) return;
        qz.selected = Number(btn.dataset.opt);
        qz.answered = true;
        if (qz.selected === item.answer) qz.score++;
        renderVivaStage();
      });
    });
    const nb = $("btn-next-q");
    if (nb) nb.addEventListener("click", () => { qz.index++; qz.answered = false; qz.selected = -1; renderVivaStage(); });
  }

  async function generateMcqQuiz(src) {
    const btn = $("btn-start-viva");
    btn.disabled = true;
    btn.textContent = "Generating...";
    islandNotify("Generating 5-question drill...", "busy");
    try {
      const lang = $("viva-lang").value;
      const prompt =
        `Create 5 multiple-choice exam questions in ${lang} based on:\n${src.ctx}\n` +
        `Return ONLY valid JSON: {"questions":[{"q":"...","options":["A","B","C","D"],"answer":0,"explanation":"..."}]}`;
      const raw = await callAI(prompt);
      const parsed = parseJSONSafe(raw);
      if (!parsed || !Array.isArray(parsed.questions) || !parsed.questions.length) throw new Error("Quiz generation failed.");
      state.quiz = { title: src.label, questions: parsed.questions.slice(0, 5), index: 0, score: 0, answered: false, selected: -1 };
      renderVivaStage();
      islandNotify("MCQ Drill ready");
    } catch (err) {
      islandNotify(err.message || "Quiz error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Start Session";
    }
  }

  /* ---------------- TAB 04: PDF Q&A ---------------- */
  function renderPdfChat() {
    const box = $("pdfchat-messages");
    const info = window.DiagramRAG.getInfo();
    if (!state.pdfChatHistory.length) {
      box.innerHTML = `
        <div class="empty-chat">
          <div class="empty-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg></div>
          <div class="empty-title">${info.hasDoc ? esc(info.fileName) : "Upload a PDF to start"}</div>
          <p class="empty-sub">${info.hasDoc ? "Ask any question to get citation-backed answers." : "Answers here are strictly anchored to your uploaded PDF."}</p>
        </div>`;
      return;
    }
    box.innerHTML = state.pdfChatHistory.map((m) => `
      <div class="msg-row ${m.role}">
        <div class="msg-bubble">${m.pending ? '<div class="typing-dots"><span></span><span></span><span></span></div>' : m.role === "user" ? `<p>${esc(m.text)}</p>` : renderMarkdown(m.text)}</div>
      </div>`).join("");
    box.scrollTop = box.scrollHeight;
  }

  async function sendPdfChat() {
    const input = $("pdfchat-input");
    const q = input.value.trim();
    if (!q) return;
    if (!window.DiagramRAG.hasDocument()) { islandNotify("Upload a PDF first"); return; }

    input.value = "";
    state.pdfChatHistory.push({ role: "user", text: q });
    state.pdfChatHistory.push({ role: "assistant", text: "", pending: true });
    renderPdfChat();

    const btn = $("btn-pdfchat-send");
    btn.disabled = true;
    islandNotify("Searching PDF...", "busy");
    try {
      const rag = window.DiagramRAG.search(q, state.topK);
      const prompt =
        `Answer concisely using ONLY the PDF excerpts below. Always cite page numbers like [page 3].\n` +
        `If not present, reply: "That information is not in your uploaded PDF."\n\n` +
        `Excerpts:\n${rag.context}\n\nQuestion: ${q}`;
      const ans = await callAI(prompt);
      state.pdfChatHistory[state.pdfChatHistory.length - 1] = { role: "assistant", text: ans, pending: false };
      islandNotify("Answer ready");
    } catch (err) {
      state.pdfChatHistory[state.pdfChatHistory.length - 1] = { role: "assistant", text: err.message || "Error", pending: false };
      islandNotify("PDF query failed");
    } finally {
      btn.disabled = false;
      renderPdfChat();
    }
  }

  /* ---------------- TAB 05: STUDY PACKS ---------------- */
  function getPacks() {
    try {
      const parsed = JSON.parse(localStorage.getItem(KEYS.PACKS) || "[]");
      if (Array.isArray(parsed)) return parsed;
    } catch (_) {}
    return [];
  }

  function savePacks(packs) {
    localStorage.setItem(KEYS.PACKS, JSON.stringify(packs));
    renderPacks();
    updateGreetingsAndStats();
  }

  function saveCurrentAuditAsPack() {
    if (!state.lastAudit) { islandNotify("Run an audit first"); return; }
    const a = state.lastAudit;
    const errs = Array.isArray(a.errors) ? a.errors : [];
    const pages = [...new Set(errs.map((e) => e.page).filter(Boolean))].join(", ");
    const packs = getPacks();
    packs.unshift({
      id: "pack-" + Date.now(),
      type: a.type || state.diagramType,
      title: a.title || "Saved Audit",
      score: typeof a.score === "number" ? a.score : computeReadinessScore(errs),
      date: new Date().toISOString().slice(0, 10),
      pages, summary: a.summary || "", mermaid: a.mermaid || "",
      elements: Array.isArray(a.elements) ? a.elements : [],
      errors: errs
    });
    savePacks(packs);
    islandNotify("Saved to Study Packs");
  }

  function exportPackJson(pack) {
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(pack.title || "study_pack").toLowerCase().replace(/[^a-z0-9]+/g, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    islandNotify("Exported .json");
  }

  async function importPackFile(file) {
    try {
      const data = JSON.parse(await file.text());
      const items = Array.isArray(data) ? data : [data];
      const packs = getPacks();
      let added = 0;
      items.forEach((it) => {
        if (it && typeof it === "object" && (it.summary || Array.isArray(it.errors))) {
          packs.unshift({
            id: "imp-" + Date.now() + "-" + added,
            type: it.type || "Diagram", title: it.title || "Imported Pack",
            score: typeof it.score === "number" ? it.score : computeReadinessScore(it.errors || []),
            date: it.date || new Date().toISOString().slice(0, 10),
            pages: it.pages || "", summary: it.summary || "", mermaid: it.mermaid || "",
            elements: Array.isArray(it.elements) ? it.elements : [],
            errors: Array.isArray(it.errors) ? it.errors : []
          });
          added++;
        }
      });
      if (!added) throw new Error("Invalid pack file.");
      savePacks(packs);
      islandNotify(`Imported ${added} pack(s)`);
    } catch (err) {
      islandNotify(err.message || "Import failed");
    }
  }

  function renderPacks() {
    const all = getPacks();
    const q = ($("pack-search").value || "").trim().toLowerCase();
    const grid = $("packs-grid");

    if (!all.length) {
      grid.innerHTML = `
        <div id="packs-empty-drop" class="empty-state-card">
          <div class="empty-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg></div>
          <div class="empty-title">No study packs saved yet</div>
          <p class="empty-sub">Save an X-Ray diagram audit or drop a .json pack file here.</p>
          <div class="empty-actions">
            <button id="btn-empty-audit" type="button" class="btn btn-primary btn-sm">Open X-Ray Lab</button>
            <button id="btn-empty-import" type="button" class="btn btn-glass btn-sm">Import .json</button>
          </div>
        </div>`;
      $("btn-empty-audit").addEventListener("click", () => switchTab("audit"));
      $("btn-empty-import").addEventListener("click", () => $("import-pack-input").click());
      const dz = $("packs-empty-drop");
      dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
      dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
      dz.addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("dragover"); if (e.dataTransfer.files[0]) importPackFile(e.dataTransfer.files[0]); });
      return;
    }

    const list = q ? all.filter((p) => (p.title + " " + p.type + " " + p.summary).toLowerCase().includes(q)) : all;
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state-card"><div class="empty-title">No matching packs</div></div>`;
      return;
    }

    grid.innerHTML = list.map((p) => {
      const idx = all.indexOf(p);
      return `
        <div class="glass-card pack-card">
          <div>
            <div class="pack-top-row">
              <span class="pack-type">${esc(p.type || "Diagram")}</span>
              ${typeof p.score === "number" ? `<span class="badge badge-ok">${p.score}%</span>` : ""}
            </div>
            <div class="pack-title">${esc(p.title)}</div>
            <p class="pack-summary">${esc(p.summary)}</p>
          </div>
          <div>
            <div class="pack-meta">${(p.errors || []).length} fix(es)${p.date ? " &middot; " + esc(p.date) : ""}</div>
            <div class="pack-actions mt-12">
              <button type="button" class="btn btn-primary btn-sm" data-open-pack="${idx}">Open</button>
              <button type="button" class="btn btn-glass btn-sm" data-exp-pack="${idx}">Export</button>
              <button type="button" class="btn btn-danger btn-sm" data-del-pack="${idx}">Delete</button>
            </div>
          </div>
        </div>`;
    }).join("");

    grid.querySelectorAll("[data-open-pack]").forEach((b) => b.addEventListener("click", () => { switchTab("audit"); renderAuditResults(all[Number(b.dataset.openPack)], ""); }));
    grid.querySelectorAll("[data-exp-pack]").forEach((b) => b.addEventListener("click", () => exportPackJson(all[Number(b.dataset.expPack)])));
    grid.querySelectorAll("[data-del-pack]").forEach((b) => b.addEventListener("click", () => { all.splice(Number(b.dataset.delPack), 1); savePacks(all); islandNotify("Pack deleted"); }));
  }

  async function cloudSyncPacks() {
    try { await ensureSignedIn(); await puter.kv.set(KEYS.PACKS, JSON.stringify(getPacks())); islandNotify("Synced to cloud"); }
    catch (err) { islandNotify(err.message || "Sync failed"); }
  }

  async function cloudRestorePacks() {
    try {
      await ensureSignedIn();
      const raw = await puter.kv.get(KEYS.PACKS);
      if (!raw) { islandNotify("No cloud backup found"); return; }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) { savePacks(parsed); islandNotify(`Restored ${parsed.length} pack(s)`); }
    } catch (err) { islandNotify(err.message || "Restore failed"); }
  }

  /* ---------------- TAB 06: PRACTICE PLANNER ---------------- */
  function pullWeakTopics() {
    const issues = [];
    getPacks().forEach((p) => (p.errors || []).forEach((e) => { if (e.issue) issues.push(e.issue); }));
    if (!issues.length) { islandNotify("No saved packs yet"); return; }
    $("planner-topics").value = [...new Set(issues)].slice(0, 5).join(", ");
    islandNotify("Imported weak topics");
  }

  function renderWeekBoard(slots, logs) {
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
    document.querySelectorAll(".day-col").forEach((c) => { c.querySelector(".day-list").innerHTML = ""; });
    slots.forEach((s) => {
      const match = days.find((d) => String(s.day || "").toLowerCase().startsWith(d.toLowerCase())) || "Fri";
      const col = document.querySelector(`.day-col[data-day="${match}"] .day-list`);
      if (!col) return;
      const low = String(s.priority || "Medium").toLowerCase();
      const cls = low.startsWith("h") ? "high" : low.startsWith("l") ? "low" : "med";
      const lbl = cls === "high" ? "HIGH" : cls === "low" ? "LOW" : "MEDIUM";
      const card = document.createElement("div");
      card.className = "slot-card animate-up";
      card.innerHTML = `<span class="badge badge-${cls}">${lbl}</span><div class="slot-topic">${esc(s.topic)}</div>`;
      col.appendChild(card);
    });
    if (logs && logs.length) {
      $("planner-log-wrap").classList.remove("hidden");
      $("agent-step-badge").textContent = `${slots.length} / 5 slots`;
      $("agent-log-body").textContent = logs.join("\n");
    }
  }

  async function rebuildPlan() {
    const rawTopics = $("planner-topics").value.trim();
    if (!rawTopics) { islandNotify("Enter topics to schedule first"); return; }
    const btn = $("btn-rebuild-plan");
    btn.disabled = true;
    btn.textContent = "Scheduling...";
    islandNotify("Building revision week...", "busy");

    const slots = [], logs = [];
    try {
      for (let step = 1; step <= 5; step++) {
        const added = slots.map((s) => `${s.topic} (${s.day})`).join("; ") || "None";
        const prompt =
          `Schedule ONE unscheduled topic from [${rawTopics}] onto Mon-Fri.\nAlready scheduled: ${added}\n` +
          `Return ONLY valid JSON: {"tool":"add_slot","topic":"...","priority":"High|Medium|Low","day":"Mon|Tue|Wed|Thu|Fri"} or {"tool":"done","msg":"Complete"}`;
        const call = parseJSONSafe(await callAI(prompt));
        if (!call || call.tool === "done") { if (call) logs.push(`Step ${step}: ${call.msg || "Done"}`); break; }
        const topic = String(call.topic || "").trim();
        if (!topic || slots.some((s) => s.topic.toLowerCase() === topic.toLowerCase())) break;
        slots.push({ topic, priority: call.priority || "Medium", day: call.day || "Fri" });
        logs.push(`Step ${step}: ${call.day || "Fri"} · [${call.priority || "Medium"}] ${topic}`);
        renderWeekBoard(slots, logs);
      }
      renderWeekBoard(slots, logs);
      localStorage.setItem(KEYS.PLAN, JSON.stringify({ slots, logs }));
      islandNotify("Revision week ready");
    } catch (err) {
      islandNotify(err.message || "Planner error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Generate Plan";
    }
  }

  /* ---------------- NAVIGATION, SPOTLIGHT & EVENTS ---------------- */
  function openProfileModal() {
    $("custom-name-input").value = state.customName || state.puterUsername || "";
    $("custom-motto-input").value = state.customMotto || "";
    $("profile-modal").classList.remove("hidden");
  }
  function closeProfileModal() { $("profile-modal").classList.add("hidden"); }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".tab-view").forEach((v) => v.classList.toggle("active", v.id === `view-${tab}`));
    $("sidebar").classList.remove("open");
    $("sidebar-backdrop").classList.add("hidden");
    if (tab === "home") updateGreetingsAndStats();
  }

  function initSpotlightEffect() {
    document.addEventListener("pointermove", (e) => {
      const card = e.target.closest(".glass-card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  }

  function initEvents() {
    $("btn-login").addEventListener("click", handleSignIn);
    $("btn-guest").addEventListener("click", () => { captureAuthName(); showWorkspace(); });
    $("btn-auth-toggle").addEventListener("click", () => (state.signedIn ? handleSignOut() : handleSignIn()));

    $("btn-pomo-toggle").addEventListener("click", togglePomodoro);
    $("btn-open-cmd").addEventListener("click", openCmdPalette);
    $("cmd-input").addEventListener("input", (e) => renderCmdList(e.target.value));
    $("cmd-modal").addEventListener("click", (e) => { if (e.target === $("cmd-modal")) closeCmdPalette(); });
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openCmdPalette(); }
      if (e.key === "Escape") { closeCmdPalette(); closeProfileModal(); closeCamera(); }
    });

    $("btn-theme").addEventListener("click", () => {
      applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
    });

    $("btn-open-profile").addEventListener("click", openProfileModal);
    $("btn-hero-personalize").addEventListener("click", openProfileModal);
    $("btn-personalize-mobile").addEventListener("click", openProfileModal);
    $("btn-close-profile").addEventListener("click", closeProfileModal);
    $("profile-modal").addEventListener("click", (e) => { if (e.target === $("profile-modal")) closeProfileModal(); });

    document.querySelectorAll("#modal-theme-pills .pill").forEach((p) => p.addEventListener("click", () => applyTheme(p.dataset.themeChoice)));
    document.querySelectorAll("#accent-swatches .swatch").forEach((s) => s.addEventListener("click", () => applyAccent(s.dataset.accent)));

    $("btn-save-profile").addEventListener("click", () => {
      state.customName = $("custom-name-input").value.trim();
      state.customMotto = $("custom-motto-input").value.trim();
      if (state.customName) localStorage.setItem(KEYS.NAME, state.customName); else localStorage.removeItem(KEYS.NAME);
      if (state.customMotto) localStorage.setItem(KEYS.MOTTO, state.customMotto); else localStorage.removeItem(KEYS.MOTTO);
      updateAuthUI();
      renderAiChat();
      closeProfileModal();
      islandNotify("Studio personalized");
    });

    $("btn-menu").addEventListener("click", () => { $("sidebar").classList.toggle("open"); $("sidebar-backdrop").classList.toggle("hidden"); });
    $("sidebar-backdrop").addEventListener("click", () => { $("sidebar").classList.remove("open"); $("sidebar-backdrop").classList.add("hidden"); });
    document.querySelectorAll(".nav-item").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
    document.querySelectorAll("[data-jump]").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.jump)));

    // PDF triggers
    const pickPdf = () => $("global-pdf-input").click();
    $("btn-sidebar-pdf").addEventListener("click", pickPdf);
    $("btn-upload-pdf-audit").addEventListener("click", pickPdf);
    $("btn-upload-pdf-chat").addEventListener("click", pickPdf);
    $("global-pdf-input").addEventListener("change", (e) => { if (e.target.files[0]) handlePdfUpload(e.target.files[0]); e.target.value = ""; });
    $("btn-remove-pdf").addEventListener("click", () => { window.DiagramRAG.clear(); updatePdfUI(); islandNotify("PDF cleared"); });

    // Audit & SketchPad
    document.querySelectorAll("#input-source-tabs .seg-btn").forEach((b) => b.addEventListener("click", () => switchInputSource(b.dataset.src)));
    document.querySelectorAll("#pad-tools .pad-btn").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("#pad-tools .pad-btn").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        pad.tool = b.dataset.tool;
      });
    });
    $("btn-pad-undo").addEventListener("click", undoSketchPad);
    $("btn-pad-clear").addEventListener("click", () => clearSketchPad(true));

    document.querySelectorAll("#dtype-pills .pill").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("#dtype-pills .pill").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.diagramType = b.dataset.type;
      });
    });
    document.querySelectorAll("#lang-pills .pill").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("#lang-pills .pill").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.language = b.dataset.lang;
        state.audioLang = b.dataset.lang;
        document.querySelectorAll("[data-audio-lang]").forEach((m) => m.classList.toggle("active", m.dataset.audioLang === b.dataset.lang));
      });
    });
    document.querySelectorAll("[data-audio-lang]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-audio-lang]").forEach((m) => m.classList.remove("active"));
        b.classList.add("active");
        state.audioLang = b.dataset.audioLang;
      });
    });

    $("btn-choose-photo").addEventListener("click", () => $("photo-input").click());
    $("btn-open-camera").addEventListener("click", openCamera);
    $("btn-close-camera").addEventListener("click", closeCamera);
    $("btn-snap-photo").addEventListener("click", snapCameraPhoto);
    $("btn-clear-photo").addEventListener("click", clearAuditPhoto);
    $("photo-input").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { setAuditPhoto(await resizeImageFile(f), f.name); } catch (err) { islandNotify(err.message); }
    });
    const dz = $("photo-dropzone");
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
    dz.addEventListener("drop", async (e) => {
      e.preventDefault(); dz.classList.remove("dragover");
      const f = e.dataTransfer.files[0]; if (!f || !f.type.startsWith("image/")) return;
      try { setAuditPhoto(await resizeImageFile(f), f.name); } catch (err) { islandNotify(err.message); }
    });

    $("btn-run-audit").addEventListener("click", runAudit);
    $("btn-new-audit").addEventListener("click", () => {
      stopAudio();
      $("audit-results-view").classList.add("hidden");
      $("audit-input-view").classList.remove("hidden");
    });
    $("btn-print-report").addEventListener("click", () => window.print());
    $("btn-save-pack").addEventListener("click", saveCurrentAuditAsPack);
    $("btn-read-aloud").addEventListener("click", readSummaryAloud);
    $("btn-stop-audio").addEventListener("click", stopAudio);

    document.querySelectorAll("#xray-view-modes .seg-btn").forEach((b) => b.addEventListener("click", () => switchXrayViewMode(b.dataset.vmode)));
    $("toggle-pins").addEventListener("change", (e) => $("xray-pins-layer").classList.toggle("hidden", !e.target.checked));
    $("compare-slider").addEventListener("input", (e) => {
      const v = Number(e.target.value);
      $("compare-before-clip").style.clipPath = `inset(0 ${100 - v}% 0 0)`;
      $("compare-divider").style.left = `${v}%`;
    });

    $("btn-copy-mermaid").addEventListener("click", async () => {
      if (!state.lastMermaidCode) return;
      try { await navigator.clipboard.writeText(state.lastMermaidCode); islandNotify("Diagram code copied"); } catch (_) {}
    });
    $("btn-dl-svg").addEventListener("click", () => {
      const svgEl = $("mermaid-preview").querySelector("svg");
      if (!svgEl) return;
      const blob = new Blob([svgEl.outerHTML], { type: "image/svg+xml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = "fixed_diagram.svg"; a.click();
      URL.revokeObjectURL(url); islandNotify("Downloaded SVG");
    });

    $("btn-compile-sketch").addEventListener("click", compileSketchToCode);
    $("btn-copy-code").addEventListener("click", async () => {
      if (!state.lastCompiledCode) return;
      try { await navigator.clipboard.writeText(state.lastCompiledCode); islandNotify("Code copied"); } catch (_) {}
    });
    $("btn-run-dryrun").addEventListener("click", runDryRunSimulation);

    // AI Assistant
    $("btn-clear-aichat").addEventListener("click", () => { state.aiChatHistory = []; localStorage.removeItem(KEYS.CHAT); clearAiAttachment(); renderAiChat(); });
    $("btn-aichat-attach").addEventListener("click", () => $("aichat-file").click());
    $("btn-aichat-mic").addEventListener("click", () => {
      startSpeechDictation($("aichat-input"), $("ai-chat-lang").value, (rec) => $("btn-aichat-mic").classList.toggle("recording", rec));
    });
    $("btn-aichat-remove-img").addEventListener("click", clearAiAttachment);
    $("aichat-file").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const url = await resizeImageFile(f);
        state.aiChatAttachUrl = url; state.aiChatAttachName = f.name;
        $("aichat-attach-img").src = url; $("aichat-attach-name").textContent = f.name;
        $("aichat-attach-bar").classList.remove("hidden");
      } catch (err) { islandNotify(err.message); }
    });
    const aiIn = $("aichat-input");
    aiIn.addEventListener("input", () => { aiIn.style.height = "auto"; aiIn.style.height = Math.min(aiIn.scrollHeight, 130) + "px"; });
    aiIn.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendAiChat(); } });
    $("aichat-form").addEventListener("submit", (e) => { e.preventDefault(); sendAiChat(); });

    // Oral Viva & MCQ
    document.querySelectorAll("#viva-mode-switch .seg-btn").forEach((b) => b.addEventListener("click", () => switchVivaMode(b.dataset.vmode)));
    $("btn-start-viva").addEventListener("click", startVivaSession);
    $("viva-orb").addEventListener("click", () => {
      if (!state.oralSession) { startVivaSession(); return; }
      startSpeechDictation($("oral-answer-input"), $("viva-lang").value, (rec) => $("viva-orb").classList.toggle("listening", rec));
    });
    $("oral-answer-form").addEventListener("submit", (e) => { e.preventDefault(); evaluateOralAnswer(); });
    $("btn-oral-next").addEventListener("click", nextOralQuestion);

    // PDF Q&A
    $("pdf-k-slider").addEventListener("input", (e) => { state.topK = Number(e.target.value); $("pdf-k-val").textContent = e.target.value; });
    $("pdfchat-form").addEventListener("submit", (e) => { e.preventDefault(); sendPdfChat(); });
    $("btn-clear-pdfchat").addEventListener("click", () => { state.pdfChatHistory = []; renderPdfChat(); });

    // Packs & Planner
    $("pack-search").addEventListener("input", renderPacks);
    $("btn-import-pack").addEventListener("click", () => $("import-pack-input").click());
    $("import-pack-input").addEventListener("change", (e) => { if (e.target.files[0]) importPackFile(e.target.files[0]); e.target.value = ""; });
    $("btn-cloud-backup").addEventListener("click", cloudSyncPacks);
    $("btn-cloud-restore").addEventListener("click", cloudRestorePacks);
    $("btn-pull-weak").addEventListener("click", pullWeakTopics);
    $("btn-rebuild-plan").addEventListener("click", rebuildPlan);
  }

  async function boot() {
    state.customName = localStorage.getItem(KEYS.NAME) || "";
    state.customMotto = localStorage.getItem(KEYS.MOTTO) || "";
    if (state.customName) $("auth-name-input").value = state.customName;

    applyTheme(localStorage.getItem(KEYS.THEME) || "dark");
    applyAccent(localStorage.getItem(KEYS.ACCENT) || "indigo");

    try {
      const savedChat = JSON.parse(localStorage.getItem(KEYS.CHAT) || "[]");
      if (Array.isArray(savedChat)) state.aiChatHistory = savedChat;
    } catch (_) {}

    initSketchPad();
    initSpotlightEffect();
    initEvents();
    updateClock();
    setInterval(updateClock, 15000);

    updatePdfUI();
    renderAiChat();
    renderVivaStage();
    renderPacks();

    try {
      const savedPlan = JSON.parse(localStorage.getItem(KEYS.PLAN) || "null");
      if (savedPlan && Array.isArray(savedPlan.slots) && savedPlan.slots.length) {
        renderWeekBoard(savedPlan.slots, savedPlan.logs || []);
      }
    } catch (_) {}

    const signed = await syncUser();
    if (signed) showWorkspace();
    else showAuthScreen();
  }

  window.addEventListener("DOMContentLoaded", boot);
})();
