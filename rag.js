(function () {
  const STOPWORDS = new Set([
    "the", "is", "are", "a", "an", "of", "to", "in", "on", "for", "and", "or",
    "with", "from", "by", "as", "at", "be", "this", "that", "it", "my", "do",
    "does", "what", "how", "why", "can", "should", "must", "use", "using"
  ]);

  function tokenize(text) {
    return (text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\u0c00-\u0c7f]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOPWORDS.has(w));
  }

  function chunkText(text, size = 800, overlap = 150) {
    const clean = (text || "").replace(/\s+/g, " ").trim();
    if (!clean) return [];
    const chunks = [];
    let i = 0;
    while (i < clean.length) {
      const piece = clean.slice(i, i + size).trim();
      if (piece) chunks.push(piece);
      if (i + size >= clean.length) break;
      i += size - overlap;
    }
    return chunks;
  }

  const state = { fileName: "", pageCount: 0, chunks: [], idf: {} };

  function buildIndex(pages, fileName) {
    const chunks = [];
    const df = {};
    pages.forEach((p) => {
      chunkText(p.text, 800, 150).forEach((text) => {
        const tokens = tokenize(text);
        const tf = {};
        tokens.forEach((t) => { tf[t] = (tf[t] || 0) + 1; });
        Object.keys(tf).forEach((t) => { df[t] = (df[t] || 0) + 1; });
        chunks.push({ page: p.page, text, tf, total: Math.max(tokens.length, 1) });
      });
    });

    const N = Math.max(chunks.length, 1);
    const idf = {};
    Object.keys(df).forEach((t) => { idf[t] = Math.log((N + 1) / (df[t] + 1)) + 1; });

    chunks.forEach((c) => {
      const vec = {};
      let normSq = 0;
      Object.entries(c.tf).forEach(([t, count]) => {
        const w = (count / c.total) * (idf[t] || 1);
        vec[t] = w;
        normSq += w * w;
      });
      c.vec = vec;
      c.norm = Math.sqrt(normSq) || 1;
    });

    state.fileName = fileName;
    state.pageCount = pages.length;
    state.chunks = chunks;
    state.idf = idf;
    return getInfo();
  }

  async function loadPdfFile(file) {
    const pdfjsLib = window.pdfjsLib || window["pdfjs-dist/build/pdf"];
    if (!pdfjsLib) throw new Error("PDF reader unavailable. Check your internet connection.");
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const pages = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const text = content.items.map((it) => it.str).join(" ").trim();
      if (text) pages.push({ page: p, text });
    }
    if (!pages.length) throw new Error("No selectable text found in this PDF.");
    return buildIndex(pages, file.name);
  }

  function clear() {
    state.fileName = ""; state.pageCount = 0; state.chunks = []; state.idf = {};
  }
  function hasDocument() { return state.chunks.length > 0; }
  function getSampleText(maxChars = 2400) {
    return state.chunks.map((c) => `[page ${c.page}] ${c.text}`).join("\n\n").slice(0, maxChars);
  }

  function search(query, k = 3) {
    if (!state.chunks.length) return { context: "", items: [] };
    const tokens = tokenize(query);
    const qTf = {};
    tokens.forEach((t) => { qTf[t] = (qTf[t] || 0) + 1; });
    const qTotal = Math.max(tokens.length, 1);

    const qVec = {};
    let qNormSq = 0;
    Object.entries(qTf).forEach(([t, count]) => {
      const w = (count / qTotal) * (state.idf[t] || 1);
      qVec[t] = w;
      qNormSq += w * w;
    });
    const qNorm = Math.sqrt(qNormSq) || 1;

    const scored = state.chunks.map((c) => {
      let dot = 0;
      Object.entries(qVec).forEach(([t, w]) => { if (c.vec[t]) dot += w * c.vec[t]; });
      return { page: c.page, text: c.text, score: dot / (qNorm * c.norm) };
    });

    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, Math.min(Number(k) || 3, scored.length));
    return { context: top.map((x) => `[page ${x.page}] ${x.text}`).join("\n\n"), items: top };
  }

  function getInfo() {
    return {
      fileName: state.fileName,
      pageCount: state.pageCount,
      chunkCount: state.chunks.length,
      hasDoc: state.chunks.length > 0
    };
  }

  window.DiagramRAG = { loadPdfFile, clear, hasDocument, getSampleText, search, getInfo };
})();
