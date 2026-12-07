// Program Assurance core state, navigation context, notifications, and file client.
// Served by the Rust server, initial state arrives in window.__PA_STATE__ and files in window.__PA_FILES__;
// domain mutations are batched and written to SQLite via PUT /api/state, while ephemeral UI state stays in sessionStorage.
(function () {
  const PA = window.PA, { S, P, ROUTE_NAV } = PA;
  const esc = PA.h.esc;
  const KEY = "pa-v2-state";
  const EPHEM_KEY = "pa-v2-ephem";
  const EPHEM_RE = /^(v3r\.(task|ov\.view|ov\.act|ctl\.view|doc\.view|req\.view|evd\.view|fnd\.view|asm\.view|rsk\.view|asmo\.view|asmq\.view|sys\.view|sys\.oview|sys\.cview|sys\.tab|sys\.q|sys\.f|sys\.ly|viewcur\.)|rec\.nav\.|chain\.tab\.)/;

  let state = {};
  const REMOTE = window.__PA_STATE__ && typeof window.__PA_STATE__ === "object" ? window.__PA_STATE__ : null;
  if (REMOTE) {
    state = REMOTE;
    try {
      const ep = JSON.parse(sessionStorage.getItem(EPHEM_KEY) || "{}");
      if (ep && typeof ep === "object") {
        for (const [k, v] of Object.entries(ep)) setInObj(state, k, v);
      }
    } catch (e) { /* ignore */ }
  } else {
    try { state = JSON.parse(sessionStorage.getItem(KEY) || "{}") || {}; } catch (e) { state = {}; }
  }

  function setInObj(root, path, val) {
    const ks = String(path).split(".");
    let o = root;
    for (const k of ks.slice(0, -1)) {
      if (o[k] == null || typeof o[k] !== "object") o[k] = {};
      o = o[k];
    }
    o[ks[ks.length - 1]] = val;
  }

  // Build a clean snapshot of a top-level key without ephemeral UI filter/search subkeys.
  const EPHEM_V3R_SUBKEYS = new Set([
    "task", "ov", "ctl", "doc", "req", "evd", "fnd", "asm", "rsk", "asmo", "asmq", "sys", "viewcur",
  ]);
  const EPHEM_V3R_VIEW_KEYS = new Set(["view", "act", "tab", "q", "f", "ly", "oview", "cview"]);
  function stripEphem(top, val) {
    if (top !== "v3r" || !val || typeof val !== "object" || Array.isArray(val)) return val === undefined ? null : val;
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (k === "task" || k === "viewcur") continue;
      if (EPHEM_V3R_SUBKEYS.has(k) && v && typeof v === "object" && !Array.isArray(v)) {
        const sub = {};
        let any = false;
        for (const [sk, sv] of Object.entries(v)) {
          if (EPHEM_V3R_VIEW_KEYS.has(sk) || (k === "ov" && sk.startsWith("act"))) continue;
          sub[sk] = sv;
          any = true;
        }
        if (any) out[k] = sub;
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  function persistEphem(path, val) {
    try {
      const ep = JSON.parse(sessionStorage.getItem(EPHEM_KEY) || "{}");
      ep[path] = val;
      sessionStorage.setItem(EPHEM_KEY, JSON.stringify(ep));
    } catch (e) { /* storage unavailable */ }
  }

  let queue = [];
  let flushTimer = null;
  let sending = false;
  let failed = false;
  let gen = 0;

  function buildUpdates(batch) {
    // Deduplicate identical (top, path) keeping latest summary, and serialize each top-level key once per distinct path.
    const seen = new Map();
    for (const item of batch) {
      seen.set(item.top + "\0" + item.path, item);
    }
    const serialized = new Map();
    const updates = [];
    for (const item of seen.values()) {
      if (!serialized.has(item.top)) {
        serialized.set(item.top, stripEphem(item.top, state[item.top]));
      }
      updates.push({
        key: item.top,
        path: item.path,
        value: serialized.get(item.top),
        actor: item.actor,
        summary: item.summary,
      });
    }
    return updates;
  }

  async function flush() {
    if (sending || !queue.length || !REMOTE) return;
    sending = true;
    const myGen = gen;
    while (queue.length && myGen === gen) {
      const batch = queue.splice(0, queue.length);
      const updates = buildUpdates(batch);
      let ok = false;
      for (let attempt = 0; attempt < 3 && myGen === gen; attempt++) {
        try {
          const r = await fetch("/api/state", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ updates }),
          });
          if (r.ok) {
            ok = true;
            failed = false;
            break;
          }
          if (r.status >= 400 && r.status < 500) {
            console.error("Rejected state update:", r.status, updates.map((u) => u.path));
            ok = true; // do not retry permanent 4xx
            break;
          }
          throw new Error("HTTP " + r.status);
        } catch (e) {
          console.error("Save attempt failed:", e);
          if (attempt < 2) await new Promise((res) => setTimeout(res, 1000 * Math.pow(2, attempt)));
        }
      }
      if (!ok && myGen === gen && !failed) {
        failed = true;
        try { toast("Could not save to the database. Changes stay on this page while retrying."); } catch (x) { /* no toast yet */ }
      }
    }
    sending = false;
  }

  function scheduleFlush() {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => { flush(); }, 80);
  }

  // Flush pending mutations if user leaves/reloads before the 80ms debounce fires.
  if (REMOTE) {
    window.addEventListener("pagehide", () => {
      if (!queue.length) return;
      const batch = queue.splice(0, queue.length);
      const updates = buildUpdates(batch);
      try {
        fetch("/api/state", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ updates }),
          keepalive: true,
        });
      } catch (e) { /* ignore */ }
    });
  }

  const save = (path, summary) => {
    const p = String(path);
    if (!REMOTE) {
      try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
      return;
    }
    if (p === "*") {
      clearTimeout(flushTimer);
      queue = [];
      gen++;
      return;
    }
    if (EPHEM_RE.test(p)) {
      persistEphem(p, get(p));
      return;
    }
    const top = p.split(".")[0];
    const actor = get("prefs.actor", "Ingrid Solberg");
    queue.push({ top, path: p, summary: summary || null, actor });
    scheduleFlush();
  };

  const parts = (path) => String(path).split(".");
  function get(path, d) {
    let o = state;
    for (const k of parts(path)) {
      if (o == null || typeof o !== "object" || !(k in o)) return d;
      o = o[k];
    }
    return o;
  }
  const subs = new Set();
  function set(path, v, summary) {
    setInObj(state, path, v);
    save(path, summary);
    for (const fn of [...subs]) {
      try { fn(path, v); } catch (e) { console.error(e); }
    }
    return v;
  }
  const seed = (path, v) => (get(path) === undefined ? set(path, v) : get(path));
  const on = (fn) => { subs.add(fn); return () => subs.delete(fn); };
  const cur = () => (location.hash || "#home").slice(1);

  // Uploaded files backed by SQLite `/api/files`
  let fileList = Array.isArray(window.__PA_FILES__) ? window.__PA_FILES__.slice() : [];
  const fileSubs = new Set();
  const files = {
    list: (entityType, entityId) => fileList.filter((f) => (!entityType || f.entity_type === entityType) && (!entityId || f.entity_id === entityId)),
    get: (id) => fileList.find((f) => f.id === id) || null,
    url: (id, download) => `/api/files/${encodeURIComponent(id)}${download ? "?download=1" : ""}`,
    on: (fn) => { fileSubs.add(fn); return () => fileSubs.delete(fn); },
    upload: async (file, meta = {}) => {
      if (!file) throw new Error("No file selected");
      const actor = get("prefs.actor", "Ingrid Solberg");
      const params = new URLSearchParams({
        name: meta.name || file.name || "attachment.bin",
        kind: meta.kind || "attachment",
        uploaded_by: meta.uploaded_by || actor,
      });
      if (meta.entity_type) params.set("entity_type", meta.entity_type);
      if (meta.entity_id) params.set("entity_id", meta.entity_id);
      if (!REMOTE) {
        const fake = {
          id: "local-" + Date.now().toString(36),
          name: params.get("name"),
          mime: file.type || "application/octet-stream",
          size: file.size || 0,
          kind: params.get("kind"),
          entity_type: meta.entity_type || null,
          entity_id: meta.entity_id || null,
          uploaded_by: actor,
          uploaded_at: new Date().toISOString(),
          url: "",
        };
        fileList.unshift(fake);
        return fake;
      }
      const res = await fetch(`/api/files?${params.toString()}`, {
        method: "POST",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      const saved = await res.json();
      fileList.unshift(saved);
      for (const fn of [...fileSubs]) { try { fn("upload", saved); } catch (e) { console.error(e); } }
      return saved;
    },
    remove: async (id) => {
      if (REMOTE) {
        const res = await fetch(`/api/files/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!res.ok && res.status !== 404) throw new Error(`Delete failed (${res.status})`);
      }
      fileList = fileList.filter((f) => f.id !== id);
      for (const fn of [...fileSubs]) { try { fn("remove", id); } catch (e) { console.error(e); } }
    },
  };

  // Questions waiting for a screen.
  const waiting = {};
  const take = (route) => { const q = waiting[route] || null; delete waiting[route]; return q; };
  const peek = (route) => waiting[route] || null;
  function answer(route) {
    const q = take(route); if (!q) return;
    const main = document.getElementById("main"); if (!main) return;
    const steps = [];
    if (q.filter && q.filter.qv) steps.push(() => {
      const want = q.filter.qv.toLowerCase();
      const el = [...main.querySelectorAll('.qv, [role="tab"], .chip, .tab, .sectab')].find((x) => x.textContent.trim().toLowerCase().startsWith(want));
      if (el && !el.classList.contains("on") && el.getAttribute("aria-selected") !== "true") el.click();
    });
    if (q.rows && q.rows.length) steps.push(() => keepRows(main, q.rows, q.note));
    if (q.open) steps.push(() => {
      const el = main.querySelector(`[data-panel="${CSS.escape(q.open.kind)}"][data-id="${CSS.escape(String(q.open.id))}"]`);
      if (el) { el.scrollIntoView({ block: "center" }); el.click(); }
    });
    if (q.focus) steps.push(() => {
      const el = main.querySelector(q.focus);
      if (el) {
        el.scrollIntoView({ block: "center" });
        if (!el.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute("tabindex", "-1");
        el.focus({ preventScroll: true });
      }
    });
    let i = 0;
    const next = () => { if (i < steps.length) { steps[i++](); setTimeout(next, 30); } };
    next();
  }
  function keepRows(main, texts, note) {
    const rows = [...main.querySelectorAll("tbody tr")];
    if (!rows.length) return;
    const want = texts.map((t) => String(t).toLowerCase());
    let kept = 0;
    for (const tr of rows) {
      const hit = want.some((t) => tr.textContent.toLowerCase().includes(t));
      tr.hidden = !hit;
      if (hit) kept++;
    }
    const frame = rows[0].closest(".frame, table");
    if (frame && !main.querySelector(".v2-kept")) {
      frame.insertAdjacentHTML("beforebegin", `<div class="v2-kept" role="status"><span>${esc(note || "Showing the matching records")} <span class="num">${kept}</span></span><button type="button" class="v2-kept-all">Show all</button></div>`);
    }
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".v2-kept-all"); if (!b) return;
    const main = document.getElementById("main");
    main.querySelectorAll("tbody tr[hidden]").forEach((tr) => { tr.hidden = false; });
    const k = main.querySelector(".v2-kept"); if (k) k.remove();
  });
  function go(route, q) {
    if (q) waiting[route] = q;
    if (cur() === route) { redraw(); setTimeout(() => answer(route), 0); } else location.hash = route;
  }
  window.addEventListener("hashchange", () => { const r = cur(); setTimeout(() => answer(r), 0); });

  let last = null;
  const note = (t) => { if (t && t.dataset && t.dataset.panel) last = { kind: t.dataset.panel, id: t.dataset.id }; };
  document.addEventListener("click", (e) => { if (e.target.closest) note(e.target.closest("[data-panel]")); }, true);
  document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.closest) note(e.target.closest("[data-panel]")); }, true);

  function redraw() {
    const r = cur(), main = document.getElementById("main");
    if (!main || !S[r]) return;
    const tabs = main.querySelector(".sectabs"), tabsHtml = tabs ? tabs.outerHTML : "";
    const top = main.scrollTop;
    main.innerHTML = S[r]();
    if (tabsHtml) (main.querySelector(".main") || main).insertAdjacentHTML("afterbegin", tabsHtml);
    main.scrollTop = top;
    const panel = document.getElementById("panel");
    if (panel && !panel.hidden && last && P[last.kind]) {
      const o = P[last.kind](last.id), pb = panel.querySelector(".pbody");
      if (o && pb) pb.innerHTML = o.body;
    }
  }

  let timer = null;
  function toast(text, link) {
    let el = document.getElementById("v2-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "v2-toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.innerHTML = `<span>${esc(text)}</span>${link ? `<button type="button" class="v2-toast-link">${esc(link.label)}</button>` : ""}`;
    el.hidden = false;
    const b = el.querySelector(".v2-toast-link");
    if (b) {
      b.addEventListener("click", () => {
        el.hidden = true;
        if (typeof link.onClick === "function") link.onClick();
        else if (link.go) go(link.go[0], link.go[1]);
        else if (link.route) location.hash = link.route;
      });
    }
    clearTimeout(timer);
    timer = setTimeout(() => { el.hidden = true; }, 6000);
  }

  function screen(route, fn, nav) {
    const late = !!PA.v2clean;
    S[route] = () => {
      let html = fn();
      if (PA.canon) html = PA.canon.rewrite(html);
      if (late && PA.v2clean) html = PA.v2clean(html, route);
      return html;
    };
    if (nav) ROUTE_NAV[route] = nav;
    return S[route];
  }

  async function reset(opts = {}) {
    state = {};
    fileList = [];
    save("*");
    try {
      sessionStorage.removeItem(KEY);
      sessionStorage.removeItem(EPHEM_KEY);
      sessionStorage.removeItem("k3c-high");
      sessionStorage.removeItem("wr-tab");
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && (k.startsWith("hb.") || k.startsWith("wr-"))) localStorage.removeItem(k);
      }
    } catch (e) { /* storage blocked */ }
    if (REMOTE) {
      try { await fetch("/api/reset", { method: "POST" }); } catch (e) { console.error(e); }
    }
    for (const fn of [...subs]) { try { fn("*", null); } catch (e) { console.error(e); } }
    if (opts.reload !== false && REMOTE) {
      location.reload();
      return;
    }
    redraw();
    toast("Workspace data reset to defaults.");
  }

  PA.v2 = {
    get state() { return state; },
    get, set, seed, on, reset, go, take, peek, redraw,
    lastPanel: () => last, toast, screen, cur, files,
    flushNow: flush,
  };
})();
