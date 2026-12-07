// Program Assurance v2 · table and toolbar polish from Joe's comments (Dec 4):
// - every table cell keeps to one line and truncates; the whole text shows on hover;
// - the "⌄" typed after a filter's name becomes a drawn chevron, centred with the label;
// - a toolbar's ▥ and ⚙ become real icon buttons: Columns shows or hides the table's columns, Settings sets the row density.
(function () {
  if (!document.documentElement) return;
  const CHEV = '<svg class="hb-chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>';
  const COLS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="2.5" y="3" width="11" height="10" rx="2"/><path d="M6.5 3v10M10 3v10"/></svg>';
  const GEAR = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h6M12 5h1M3 11h1M7 11h6"/><circle cx="10.5" cy="5" r="1.5"/><circle cx="5.5" cy="11" r="1.5"/></svg>';
  const _v2g = (k, d) => (window.PA && window.PA.v2 ? window.PA.v2.get(k, d) : (window.PA && window.PA._ssrGet ? window.PA._ssrGet(k, d) : d));
  const _v2s = (k, v) => { if (window.PA && window.PA.v2) window.PA.v2.set(k, v); else if (window.PA && window.PA._ssrSet) window.PA._ssrSet(k, v); };
  const route = () => (location.hash || "#").slice(1).split("?")[0] || "home";
  const hidden = {}; // route → Set of hidden column labels
  const dense = {};  // route → true when compact
  const flts = {};   // route → { key: { vals?: string[], q?: string } }
  function _loadPrefs() {
    let raw = _v2g("prefs.tbl", null);
    if (!raw) { try { raw = JSON.parse(localStorage.getItem("hb.tbl") || "null"); } catch (e) { raw = null; } }
    if (raw && typeof raw === "object") {
      if (raw.hidden) for (const [k, v] of Object.entries(raw.hidden)) hidden[k] = new Set(Array.isArray(v) ? v : []);
      if (raw.dense) Object.assign(dense, raw.dense);
      if (raw.flts) Object.assign(flts, raw.flts);
    }
  }
  function _savePrefs() {
    const out = {
      hidden: Object.fromEntries(Object.entries(hidden).map(([k, s]) => [k, [...s]])),
      dense,
      flts,
    };
    _v2s("prefs.tbl", out);
    try { localStorage.setItem("hb.tbl", JSON.stringify(out)); } catch (e) {}
  }
  _loadPrefs();

  // The toolbar's frame and table: the nearest .frame after the toolbar, else the first table in Main.
  const tableFor = (el) => { const scope = el.closest(".main, #main") || document; const tools = el.closest(".tools"); let n = tools; while (n && (n = n.nextElementSibling)) { const t = n.matches("table") ? n : n.querySelector && n.querySelector("table"); if (t) return t; } return scope.querySelector("table"); };
  const labels = (t) => [...(t.tHead ? t.tHead.rows[0].cells : [])].map((c, i) => ({ i, l: c.textContent.replace(/\s+/g, " ").trim() }));
  const ALIAS = { kind: ["type", "category"], owner: ["assignee", "lead", "author", "assigned"], framework: ["family", "baseline", "source", "standard"], severity: ["sev", "level", "impact"], state: ["status"], status: ["state"], control: ["controls", "ctl"], system: ["systems", "program"], role: ["roles"] };
  function findCol(t, key) {
    const nk = String(key || "").replace(/[:?]/g, "").trim().toLowerCase();
    if (!nk || !t || !t.tHead) return -1;
    const ls = labels(t);
    let m = ls.find((x) => x.l.toLowerCase() === nk);
    if (m) return m.i;
    m = ls.find((x) => x.l && (x.l.toLowerCase().includes(nk) || (nk.length >= 3 && nk.includes(x.l.toLowerCase()))));
    if (m) return m.i;
    const al = ALIAS[nk] || [];
    for (const a of al) {
      m = ls.find((x) => x.l.toLowerCase().includes(a));
      if (m) return m.i;
    }
    return -1;
  }
  const cellVal = (c) => (c ? c.textContent.replace(/\s+/g, " ").trim() : "");

  function syncFltPills(scope) {
    const rf = flts[route()] || {};
    for (const el of (scope || document).querySelectorAll("[data-hb-flt]")) {
      const k = el.dataset.hbFlt;
      if (k === "reset" || k === "add") continue;
      const f = rf[k];
      const on = !!(f && ((f.vals && f.vals.length) || (f.q && f.q.trim())));
      el.classList.toggle("on", on);
      el.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  function applyCols(t) {
    if (!t || !t.tHead) return;
    const r = route(), h = hidden[r] || new Set(), rf = flts[r] || {};
    for (const { i, l } of labels(t)) { const off = l && h.has(l); for (const r2 of t.rows) if (r2.cells[i]) r2.cells[i].style.display = off ? "none" : ""; }
    t.classList.toggle("hb-dense", !!dense[r]);
    const active = Object.entries(rf).filter(([, f]) => f && ((f.vals && f.vals.length) || (f.q && f.q.trim())));
    if (t.tBodies && t.tBodies[0]) {
      let shown = 0, total = 0;
      for (const row of t.tBodies[0].rows) {
        total++;
        if (!active.length) {
          if (row.dataset.hbFiltHid === "1") { row.style.display = ""; delete row.dataset.hbFiltHid; }
          if (row.style.display !== "none") shown++;
          continue;
        }
        let ok = true;
        for (const [k, f] of active) {
          const ci = findCol(t, k);
          const text = ci >= 0 ? cellVal(row.cells[ci]) : [...row.cells].map(cellVal).join(" · ");
          if (f.vals && f.vals.length) {
            if (ci >= 0 ? !f.vals.includes(text) : !f.vals.some((v) => text.toLowerCase().includes(v.toLowerCase()))) { ok = false; break; }
          }
          if (f.q && f.q.trim()) {
            if (!text.toLowerCase().includes(f.q.trim().toLowerCase())) { ok = false; break; }
          }
        }
        if (ok) {
          if (row.dataset.hbFiltHid === "1") { row.style.display = ""; delete row.dataset.hbFiltHid; }
          if (row.style.display !== "none") shown++;
        } else {
          row.style.display = "none";
          row.dataset.hbFiltHid = "1";
        }
      }
      const frame = t.closest(".frame, .main, #main");
      const numEl = frame && frame.querySelector(".pager .num");
      if (numEl && active.length) numEl.textContent = `${shown} of ${total} matching`;
    }
    syncFltPills(t.closest(".main, #main") || document);
  }

  function fix(root) {
    for (const el of root.querySelectorAll(".flt, summary.flt, .k3-flt summary")) {
      if (!el.closest("details,summary") && !el.matches("a,button,input,select,[data-modal],[data-panel],[data-go],[data-v2],[data-k3-act],[data-sh-act],[data-v2c-act],[data-k3],[role=button]") && ![...el.attributes].some((a) => /^data-(?!hb-)/.test(a.name)) && !el.dataset.hbFlt) {
        const raw = el.textContent.replace(/⌄/g, "").replace(/\s+/g, " ").trim();
        if (raw) {
          el.dataset.hbFlt = /^(reset|clear(\s+filters?)?)$/i.test(raw) ? "reset" : /^\+?\s*add filter$/i.test(raw) ? "add" : raw;
          el.setAttribute("role", "button"); el.setAttribute("tabindex", "0");
          if (el.dataset.hbFlt !== "reset") el.setAttribute("aria-haspopup", "dialog");
        }
      }
      if (el.querySelector(".hb-chev")) continue;
      const tn = [...el.childNodes].reverse().find((n) => n.nodeType === 3 && /⌄\s*$/.test(n.nodeValue));
      if (tn) { tn.nodeValue = tn.nodeValue.replace(/\s*⌄\s*$/, ""); el.insertAdjacentHTML("beforeend", CHEV); el.classList.add("hb-hasch"); }
    }
    for (const ib of root.querySelectorAll(".tools .end .ib, .tools .ib")) {
      if (ib.dataset.hbIb) continue;
      const cols = /▥|Columns/.test(ib.textContent + (ib.title || ""));
      ib.dataset.hbIb = cols ? "cols" : "set";
      ib.innerHTML = cols ? COLS : GEAR;
      ib.setAttribute("role", "button"); ib.setAttribute("tabindex", "0"); ib.setAttribute("aria-haspopup", "dialog");
      ib.setAttribute("aria-label", cols ? "Columns" : "Table settings"); ib.title = cols ? "Columns" : "Table settings";
    }
    for (const t of root.querySelectorAll("#main table, .main table")) applyCols(t);
  }

  // One popover at a time, under its button.
  let pop = null, popFor = null;
  const closePop = (focus) => { if (pop) { pop.remove(); pop = null; if (focus && popFor) popFor.focus(); popFor = null; } };
  const placePop = (el, ib) => {
    const b = ib.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(b.right - w, window.innerWidth - w - 8))}px`;
    let top = b.bottom + 6;
    if (top + h > window.innerHeight - 8 && b.top - h - 6 > 8) top = b.top - h - 6;
    el.style.top = `${top}px`;
  };
  const _esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  function openPop(ib) {
    closePop(); const t = tableFor(ib); if (!t) return;
    const r = route(), h = hidden[r] || (hidden[r] = new Set());
    pop = document.createElement("div"); pop.className = "hb-pop"; pop.setAttribute("role", "dialog");
    const renderFlt = (colKey) => {
      const rf = flts[r] || (flts[r] = {}), cur = rf[colKey] || { vals: [], q: "" };
      const ci = findCol(t, colKey), counts = new Map();
      if (t.tBodies && t.tBodies[0]) {
        for (const row of t.tBodies[0].rows) {
          if (ci >= 0) {
            const v = cellVal(row.cells[ci]);
            if (v && v.length <= 80) counts.set(v, (counts.get(v) || 0) + 1);
          } else {
            for (const p of row.querySelectorAll(".pill, .tag, .badge, .st")) {
              const v = p.textContent.replace(/\s+/g, " ").trim();
              if (v && v.length <= 40) counts.set(v, (counts.get(v) || 0) + 1);
            }
          }
        }
      }
      const vals = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 24);
      pop.setAttribute("aria-label", colKey);
      pop.dataset.hbFltKey = colKey;
      pop.innerHTML = `<b>${_esc(colKey)}</b><input type="search" class="hb-pop-q" placeholder="Contains text…" value="${_esc(cur.q || "")}" aria-label="Contains text" style="width:100%;box-sizing:border-box;padding:5px 8px;border:1px solid var(--s-200);border-radius:6px;font:400 12.5px/16px var(--font);margin:4px 0 6px">` +
        (vals.length ? vals.map(([v, n]) => `<label><input type="checkbox" data-hb-fval="${_esc(v)}" ${(cur.vals || []).includes(v) ? "checked" : ""}><span>${_esc(v)} (${n})</span></label>`).join("") : `<div style="font:400 12px/16px var(--font);color:var(--ink-3);padding:4px 2px">Type above to filter matching rows.</div>`) +
        `<button type="button" class="hb-pop-l" data-hb-fclear>Clear filter</button>`;
      placePop(pop, ib);
      const qEl = pop.querySelector(".hb-pop-q");
      if (qEl) qEl.focus();
    };
    if (ib.dataset.hbIb === "cols") {
      pop.setAttribute("aria-label", "Columns");
      const ls = labels(t).filter((x) => x.l);
      pop.innerHTML = `<b>Columns</b>${ls.map(({ l }, k) => `<label><input type="checkbox" data-hb-col="${_esc(l)}" ${h.has(l) ? "" : "checked"} ${k === 0 ? "disabled" : ""}><span>${_esc(l)}</span></label>`).join("")}<button type="button" class="hb-pop-l" data-hb-reset>Show all</button>`;
    } else if (ib.dataset.hbIb === "set") {
      pop.setAttribute("aria-label", "Table settings");
      pop.innerHTML = `<b>Row density</b><label><input type="radio" name="hb-dn" value="0" ${dense[r] ? "" : "checked"}><span>Comfortable</span></label><label><input type="radio" name="hb-dn" value="1" ${dense[r] ? "checked" : ""}><span>Compact</span></label>`;
    } else if (ib.dataset.hbFlt === "add") {
      pop.setAttribute("aria-label", "Add filter");
      const ls = labels(t).filter((x) => x.l);
      pop.innerHTML = `<b>Filter by column</b>${ls.map(({ l }) => `<button type="button" class="hb-pop-l" data-hb-pick="${_esc(l)}" style="text-align:left;width:100%">${_esc(l)}</button>`).join("")}`;
    } else if (ib.dataset.hbFlt) {
      renderFlt(ib.dataset.hbFlt);
    }
    document.body.appendChild(pop); popFor = ib;
    placePop(pop, ib);
    const first = pop.querySelector("input:not([disabled]), button"); if (first && !pop.querySelector(".hb-pop-q")) first.focus();
    pop.addEventListener("change", (e) => {
      const c = e.target.getAttribute("data-hb-col");
      if (c) { e.target.checked ? h.delete(c) : h.add(c); applyCols(t); _savePrefs(); }
      if (e.target.name === "hb-dn") { dense[r] = e.target.value === "1"; applyCols(t); _savePrefs(); }
      if (e.target.hasAttribute("data-hb-fval")) {
        const fk = pop.dataset.hbFltKey, rf = flts[r] || (flts[r] = {});
        const cur = rf[fk] || (rf[fk] = { vals: [], q: "" });
        cur.vals = [...pop.querySelectorAll("[data-hb-fval]:checked")].map((x) => x.getAttribute("data-hb-fval"));
        if (!cur.vals.length && !(cur.q && cur.q.trim())) delete rf[fk];
        applyCols(t); _savePrefs();
      }
    });
    pop.addEventListener("input", (e) => {
      if (!e.target.classList.contains("hb-pop-q")) return;
      const fk = pop.dataset.hbFltKey, rf = flts[r] || (flts[r] = {});
      const cur = rf[fk] || (rf[fk] = { vals: [], q: "" });
      cur.q = e.target.value;
      if (!(cur.vals && cur.vals.length) && !cur.q.trim()) delete rf[fk];
      applyCols(t); _savePrefs();
    });
    pop.addEventListener("click", (e) => {
      if (e.target.closest("[data-hb-reset]")) { h.clear(); applyCols(t); _savePrefs(); pop.querySelectorAll("[data-hb-col]").forEach((i) => (i.checked = true)); }
      const pk = e.target.closest("[data-hb-pick]");
      if (pk) { renderFlt(pk.getAttribute("data-hb-pick")); return; }
      if (e.target.closest("[data-hb-fclear]")) {
        const fk = pop.dataset.hbFltKey;
        if (flts[r] && fk) delete flts[r][fk];
        applyCols(t); _savePrefs(); closePop(true);
      }
    });
  }
  const resetFlts = (el) => {
    flts[route()] = {}; _savePrefs();
    const scope = el.closest(".main, #main") || document;
    for (const tbl of scope.querySelectorAll("table")) applyCols(tbl);
    closePop();
  };
  document.addEventListener("scroll", (e) => { if (pop && popFor && !pop.contains(e.target)) { if (popFor.isConnected) placePop(pop, popFor); else closePop(); } }, true);
  document.addEventListener("click", (e) => {
    const trg = e.target.closest && e.target.closest("[data-hb-ib], [data-hb-flt]");
    if (trg) {
      e.preventDefault(); e.stopPropagation();
      if (trg.dataset.hbFlt === "reset") { resetFlts(trg); return; }
      if (popFor === trg) closePop(); else openPop(trg);
      return;
    }
    if (pop && !pop.contains(e.target)) closePop();
  }, true);
  document.addEventListener("keydown", (e) => {
    const trg = e.target.closest && e.target.closest("[data-hb-ib], [data-hb-flt]");
    if (trg && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      if (trg.dataset.hbFlt === "reset") { resetFlts(trg); return; }
      openPop(trg);
    }
    if (e.key === "Escape" && pop) closePop(true);
  });
  // The whole text of a cut cell shows on hover.
  document.addEventListener("mouseover", (e) => { const td = e.target.closest && e.target.closest("#main td, .main td, #panel td"); if (!td || td.title) return; if (td.scrollWidth > td.clientWidth + 1) td.title = td.textContent.replace(/\s+/g, " ").trim(); });

  const mo = new MutationObserver(() => { mo.disconnect(); try { fix(document); } finally { observe(); } });
  const observe = () => mo.observe(document.body, { childList: true, subtree: true });
  const start = () => { fix(document); observe(); };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  window.addEventListener("hashchange", () => closePop());
})();
