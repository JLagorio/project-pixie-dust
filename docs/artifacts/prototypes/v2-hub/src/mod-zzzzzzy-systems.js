// Multi-system boundary support: WS-X90 holds Air vehicle, Ground support, and any user-added boundaries.
// Scope ("all", "av", "gs", or added system id) is chosen in the sidebar and persisted in SQLite (`v3r.sys.scope`).
(function () {
  const PA = window.PA; if (!PA || !PA.v3 || !PA.v3k) return;
  const V3 = PA.v3, K = PA.v3k, esc = PA.h.esc;
  const fmt = (n) => Number(n).toLocaleString("en-US");
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const GS_ROOT = "CN-109006";
  const BASE_SYS = {
    av: { id: "av", name: "Air vehicle", code: "SYS-WSX90-AV", conf: "High", integ: "High", avail: "Moderate", impact: "High",
      auth: "ATO with conditions", tone: "ok", until: "2029-09-17", ao: "R. Calloway", ssp: "SSP 3 · published Oct 30", next: "Sep 17, 2029", nextWhat: "ATO expires" },
    gs: { id: "gs", name: "Ground support", code: "SYS-WSX90-GS", conf: "Moderate", integ: "Moderate", avail: "Low", impact: "Moderate",
      auth: "IATT", tone: "warn", until: "2027-02-28", ao: "R. Calloway", ssp: "SSP 1 · draft", next: "Feb 26, 2027", nextWhat: "ATO decision", root: GS_ROOT },
  };
  const BASE_ORDER = ["av", "gs"];

  const addedList = () => K.get("sys.added", []) || [];
  const allSys = () => {
    const map = Object.assign({}, BASE_SYS);
    for (const s of addedList()) {
      const ov = K.get("sys.auth." + s.id, null);
      map[s.id] = Object.assign({}, s, ov ? { auth: ov.type, tone: ov.tone, until: ov.until || s.until } : {});
    }
    const gsOv = K.get("sys.auth.gs", null);
    if (gsOv) map.gs = Object.assign({}, map.gs, { auth: gsOv.type, tone: gsOv.tone, until: gsOv.until || map.gs.until });
    return map;
  };
  const allOrder = () => BASE_ORDER.concat(addedList().map((s) => s.id));
  const getSys = (id) => allSys()[id] || null;

  const wsx = () => (typeof V3.wsx === "function" ? V3.wsx() : true);
  const scope = () => {
    if (!wsx()) return "all";
    const s = K.get("sys.scope", "all") || "all";
    return s === "all" || getSys(s) ? s : "all";
  };
  const base = () => (location.hash || "#home").slice(1).split(/[?&]/)[0];
  const md = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const fact = (n, ...a) => { try { return typeof V3.facts[n] === "function" ? V3.fact(n, ...a) : null; } catch (e) { return null; } };

  // ——— Which components, and so which controls, a subsystem boundary holds ———
  let CACHE = {};
  const modelFor = (sysId) => {
    const s = getSys(sysId) || BASE_SYS.gs;
    const rootCode = s.root || GS_ROOT;
    if (CACHE[sysId]) return CACHE[sysId];
    const comps = fact("components") || [];
    const kids = {}; comps.forEach((c) => { (kids[c.parent] = kids[c.parent] || []).push(c.code); });
    const set = new Set(); const walk = (c) => { set.add(c); (kids[c] || []).forEach(walk); }; walk(rootCode);
    const names = comps.filter((c) => set.has(c.code)).map((c) => c.name);
    const sysCtl = new Set(); set.forEach((c) => (fact("controlsOf", c) || []).forEach((x) => sysCtl.add(x)));
    if (!sysCtl.size) {
      ["AC-1", "AC-2", "AC-3", "AU-2", "AU-6", "CM-2", "CM-6", "IA-2", "IA-5", "RA-5", "SC-7", "SI-2"].forEach((x) => sysCtl.add(x));
    }
    const order = (a, b) => { const p = (x) => { const m = /^([A-Z]+)-(\d+)(?:\((\d+)\))?/.exec(x) || []; return [m[1] || x, +(m[2] || 0), +(m[3] || 0)]; }; const x = p(a), y = p(b); return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1] || x[2] - y[2]; };
    const all = [...sysCtl].sort(order), src = (PA.v3c && PA.v3c.model && PA.v3c.model().src) || new Map();
    const lyOf = (c) => { const k = src.get(c); return k === "high" || !k ? "base" : k === "cnssi" ? "cnssi" : "tailor"; };
    const off = new Set(K.get(`sys.${sysId}.off`, sysId === "gs" ? (K.get("sys.gs.off", []) || []) : []) || []);
    const baseLabel = s.baseline || "NIST SP 800-53 Rev 5 Moderate";
    const layers = [["base", baseLabel], ["cnssi", "CNSSI 1253"], ["tailor", `${s.name} tailoring`]].map(([key, name]) => ({ key, name, on: !off.has(key), codes: all.filter((c) => lyOf(c) === key) }));
    const codes = all.filter((c) => !off.has(lyOf(c)));
    CACHE[sysId] = { gs: set, names, codes, layers, lyOf, count: Math.max(1, comps.filter((c) => set.has(c.code)).length) };
    return CACHE[sysId];
  };
  const ctl = (code) => fact("control", code) || { code, title: code, family: code.split("-")[0] };
  const status = (code) => fact("status", code) || ctl(code).status || "no_requirement";
  const STW = (s) => (PA.SSP && PA.SSP.STATUS && (PA.SSP.STATUS[s] || PA.SSP.STATUS.no_requirement)) || [s, ""];
  const pill = (s) => K.status(STW(s)[0], STW(s)[1]);
  const LADDER = ["no_requirement", "no_evidence", "not_assessed", "other_than_satisfied", "partially_satisfied", "satisfied"];
  const stats = (id) => {
    if (id === "av") { const c = fact("controls") || {}; const t = c.total || 0; return { total: t, sat: c.satisfied || 0, req: t - (c.no_requirement || 0), ev: t - (c.no_requirement || 0) - (c.no_evidence || 0), asd: (c.satisfied || 0) + (c.partially_satisfied || 0) + (c.other_than_satisfied || 0) }; }
    const L = modelFor(id).codes.map(status), n = (s) => L.filter((x) => LADDER.indexOf(x) >= LADDER.indexOf(s)).length;
    return { total: L.length, sat: L.filter((x) => x === "satisfied").length, req: n("no_evidence"), ev: n("not_assessed"), asd: n("other_than_satisfied") };
  };
  const sysOfText = (t) => {
    for (const id of allOrder()) {
      if (id === "av") continue;
      if (modelFor(id).names.some((n) => t.includes(n))) return id;
    }
    return "av";
  };

  // ——— Choosing the scope ———
  const fndScope = (id) => {
    const v = Object.assign({}, K.get("fnd.view", {}) || {});
    const s = getSys(id);
    if (id !== "all" && id !== "av" && s && s.root) { v.comp = s.root; v.page = 0; }
    else if (v.comp === GS_ROOT) { v.comp = ""; v.page = 0; }
    K.set("fnd.view", v);
  };
  const setScope = (id) => { K.set("sys.scope", id); fndScope(id); CACHE = {}; K.redraw(); drawNav(); };
  K.on("sys.scope", (id) => setScope(id));
  K.on("sys.open", ([id, route]) => { K.set("sys.scope", id); fndScope(id); K.go(route); });
  const scopeLabel = () => { const sc = scope(); return sc === "all" ? "All systems" : (getSys(sc) || BASE_SYS.av).name; };
  const switcher = () => `<div class="sys-sw"><span class="sys-sw-l">System</span>${K.menu(scopeLabel(), [{ label: "All systems", act: "sys.scope", arg: "all" }].concat(allOrder().map((id) => ({ label: getSys(id).name, act: "sys.scope", arg: id }))), { sm: true })}</div>`;
  const drawNav = () => {
    const nav = document.getElementById("nav"); if (!nav) return; NAVS = scope();
    const old = nav.querySelector(".sys-sw"); if (old) old.remove();
    if (!wsx()) return;
    const facts = nav.querySelector(".pn-facts");
    if (facts) {
      const sc = scope(), sys = getSys(sc);
      facts.innerHTML = `<span>PRG-1090</span><span>Impact ${esc(sc === "all" || !sys ? "High" : sys.impact)}</span>`;
      facts.insertAdjacentHTML("afterend", switcher());
    }
  };
  if (typeof V3.navDrawn === "function") V3.navDrawn(drawNav);
  let NAVS = null;
  new MutationObserver(() => { const nav = document.getElementById("nav"); if (nav && wsx() && (!nav.querySelector(".sys-sw") || NAVS !== scope())) drawNav(); }).observe(document.body, { childList: true, subtree: true });

  // ——— The systems, one row each ———
  const sysRows = (route) => allOrder().map((id) => { const s = getSys(id), st = stats(id); return { act: "sys.open", arg: [id, route], cells: [esc(s.name), esc(s.impact), `<span class="num">${fmt(st.total)}</span>`, `<span class="num">${pct(st.sat, st.total)}%</span>`, K.status(s.auth, s.tone), esc(md(s.until))] }; });
  const SYSCOLS = [{ label: "System" }, { label: "Impact" }, { label: "Controls", cls: "end" }, { label: "Satisfied", cls: "end" }, { label: "Authorization" }, { label: "Until", cls: "nw" }];
  K.on("sys.add", () => K.form({ title: "Add system", submit: "Add system", fields: [
    { key: "name", label: "Name", required: true, placeholder: "e.g. Tactical Data Link Gateway" },
    { key: "impact", label: "Impact", type: "select", half: true, options: ["Low", "Moderate", "High"], value: "Moderate" },
    { key: "baseline", label: "Baseline", type: "select", half: true, options: ["NIST SP 800-53 Rev 5 Low", "NIST SP 800-53 Rev 5 Moderate", "NIST SP 800-53 Rev 5 High"], value: "NIST SP 800-53 Rev 5 Moderate" },
    { key: "root", label: "Root component", type: "select", options: (fact("components") || []).filter((c) => c.kind === "Subsystem").map((c) => [c.code, c.name]) },
  ], onSubmit: (v) => {
    if (allOrder().some((id) => getSys(id).name.toLowerCase() === v.name.toLowerCase())) return { name: "A system with that name already exists." };
    const slug = v.name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 6) || "sys";
    const id = "sys-" + Date.now().toString(36).slice(-4);
    const rec = {
      id, name: v.name, code: `SYS-WSX90-${slug.toUpperCase()}`,
      conf: v.impact, integ: v.impact, avail: v.impact === "High" ? "Moderate" : "Low",
      impact: v.impact, baseline: v.baseline, root: v.root || GS_ROOT,
      auth: "Draft", tone: "none", until: "2028-12-31", ao: "R. Calloway", ssp: "SSP 1 · draft",
      next: "Mar 15, 2027", nextWhat: "IATT decision", added: true,
    };
    K.set("sys.added", addedList().concat([rec]));
    CACHE = {};
    K.redraw();
    drawNav();
    K.toast(`${v.name} added to WS-X90`, { label: "Open system", route: "overview" });
    return null;
  } }));
  K.on("sys.rm", (id) => {
    const s = getSys(id); if (!s || !s.added) return;
    K.confirm({
      title: `Remove ${s.name}?`,
      text: `Remove system boundary ${esc(s.name)} (${esc(s.code)}) from WS-X90.`,
      submit: "Remove system",
      danger: true,
      onOk: () => {
        K.set("sys.added", addedList().filter((x) => x.id !== id));
        if (scope() === id) K.set("sys.scope", "all");
        CACHE = {};
        K.redraw();
        drawNav();
        K.toast(`${s.name} removed`);
      },
    });
  });

  // ——— Overview: the systems under the header ———
  V3.S("overview", (orig) => {
    const html = orig(); if (!wsx()) return html;
    const sec = K.section({ title: "Systems", count: allOrder().length, actions: K.btn("Add system", { sm: true, act: "sys.add" }), body: K.table({ cols: SYSCOLS, rows: sysRows("controls"), label: "Systems", keep: true }) });
    const at = html.indexOf("</nav>", html.indexOf("k3-tabs")); if (at > 0) return html.slice(0, at + 6) + sec + html.slice(at + 6);
    const h = html.indexOf("</header>"); return h > 0 ? html.slice(0, h + 9) + sec + html.slice(h + 9) : html;
  });

  // ——— Controls: one baseline per system ———
  const sysLayers = (sysId) => { let run = 0; return modelFor(sysId).layers.map((l, i) => { if (l.on) run += l.codes.length; return [l.name, !l.on ? "Not applied" : i ? `+${l.codes.length}` : "", run, l.key]; }); };
  const baseCard = (sysId, n, layers) => `<section class="k3-card k3c-base" aria-label="Baseline"><div class="k3-sec-h"><h2 class="k3-card-t">Baseline</h2>${K.btn("Edit baseline", { sm: true, act: "sys.base", arg: sysId })}</div><div class="k3c-base-n"><span class="num">${fmt(n)}</span> controls</div><ul class="k3c-lys">${layers.map(([l, d, c, k]) => `<li><button type="button" class="k3c-ly${K.get("sys.ly", "") === k ? " on" : ""}" title="${esc(`See what ${l} tailors in`)}"${K.a("sys.layer", [sysId, k])}><span class="l">${esc(l)}</span><span class="d num">${esc(d)}</span><span class="n num">${fmt(c)}</span></button></li>`).join("")}</ul></section>`;
  K.on("sys.base", (sysId) => {
    const sid = sysId || scope() || "gs";
    const s = getSys(sid) || BASE_SYS.gs;
    const L = modelFor(sid).layers;
    K.form({ title: "Edit baseline", submit: "Save baseline", intro: `<b>${esc(L[0].name)}</b> is the reference baseline and always applies (${fmt(L[0].codes.length)} controls). Choose the layers applied on top of it.`,
      fields: [{ key: "layers", label: "Layers", type: "checks", options: L.slice(1).map((l) => [l.key, `${l.name} · +${l.codes.length} controls`]), value: L.slice(1).filter((l) => l.on).map((l) => l.key) }],
      onSubmit: (v) => {
        const on = new Set([].concat(v.layers || []));
        const offList = L.slice(1).filter((l) => !on.has(l.key)).map((l) => l.key);
        K.set(`sys.${sid}.off`, offList);
        if (sid === "gs") K.set("sys.gs.off", offList);
        K.set("sys.ly", ""); CACHE = {}; K.redraw();
        K.toast(`${s.name} baseline saved · ${fmt(modelFor(sid).codes.length)} controls`);
        return null;
      } });
  });
  K.on("sys.layer", (arg) => {
    const [sid, key] = Array.isArray(arg) ? arg : ["gs", arg];
    const m = modelFor(sid), s = getSys(sid) || BASE_SYS.gs, l = m.layers.find((x) => x.key === key); if (!l) return;
    const i = m.layers.indexOf(l), before = m.layers.slice(0, i).filter((x) => x.on).reduce((n, x) => n + x.codes.length, 0);
    const list = l.codes.length ? `<ul class="hb-ly-l">${l.codes.map((c) => `<li><b>${esc(c)}</b><span>${esc(ctl(c).title || "")}</span></li>`).join("")}</ul>` : '<p class="k3-muted">None.</p>';
    const sum = !l.on ? `${esc(l.name)} is not applied, so it changes nothing.` : i ? `${esc(l.name)} took the baseline from ${fmt(before)} to ${fmt(before + l.codes.length)} controls.` : `${esc(l.name)} is the reference baseline: it selects ${fmt(l.codes.length)} of ${esc(s.name)}'s controls.`;
    K.dialog({ title: l.name, wide: true, cancel: "Close", submit: l.on && l.codes.length ? "Show in the list" : false,
      body: `<p class="hb-ly-s">${sum}</p><label class="k3-search wide"><span class="k3-sr">Find a control</span><input type="search" placeholder="Find a control" data-hb-lyq autocomplete="off"></label><div class="hb-ly"><h5 class="hb-ly-h">${i ? "Tailored in" : "Selected"} <span class="num">${l.codes.length}</span></h5>${list}${i ? '<h5 class="hb-ly-h">Tailored out <span class="num">0</span></h5><p class="k3-muted">None.</p>' : ""}</div>`,
      onOk: () => { K.set("sys.ly", key); K.redraw(); } });
  });
  K.on("sys.ly.clear", () => { K.set("sys.ly", ""); K.redraw(); });
  const GROUPF = { has_req: "no_evidence", has_ev: "not_assessed", assessed: "other_than_satisfied" };
  K.on("sys.pick", (v) => { K.set("sys.f", K.get("sys.f", "") === v ? "" : v); K.redraw(); });
  const comp = (st) => K.completion({ label: "Controls satisfied", done: st.sat, total: st.total, unit: "controls", act: "sys.pick", arg: "satisfied", minis: [{ label: "With a requirement", done: st.req, total: st.total, act: "sys.pick", arg: "has_req" }, { label: "With evidence", done: st.ev, total: st.total, act: "sys.pick", arg: "has_ev" }, { label: "Assessed", done: st.asd, total: st.total, act: "sys.pick", arg: "assessed" }] });
  const head = (title, s, actions = "") => K.head({ title, chip: s ? `<span class="sys-chip">${esc(getSys(s).name)}</span>` : "", actions });
  const subControls = (sysId) => {
    const s = getSys(sysId) || BASE_SYS.gs;
    const m = modelFor(sysId), st = stats(sysId), q = (K.get("sys.q", "") || "").toLowerCase(), f = K.get("sys.f", "") || "", ly = K.get("sys.ly", "") || "";
    const rows = m.codes.map((code) => ({ code, c: ctl(code), s: status(code) })).filter((x) => (!f || (GROUPF[f] ? LADDER.indexOf(x.s) >= LADDER.indexOf(GROUPF[f]) : x.s === f)) && (!ly || m.lyOf(x.code) === ly) && (!q || `${x.code} ${x.c.title}`.toLowerCase().includes(q)));
    const counts = {}; m.codes.forEach((c) => { const sx = status(c); counts[sx] = (counts[sx] || 0) + 1; });
    const opts = LADDER.slice().reverse().filter((sx) => counts[sx]).map((sx) => ({ id: sx, label: STW(sx)[0], count: counts[sx] }));
    return K.page({ head: head("Controls", sysId, s.added ? K.btn("Remove system", { sm: true, danger: true, act: "sys.rm", arg: sysId }) : ""), body: [
      K.cards(comp(st), baseCard(sysId, st.total, sysLayers(sysId))),
      f || ly ? `<p class="hb-fnote" role="status">Showing ${fmt(rows.length)} of ${fmt(m.codes.length)} controls${GROUPF[f] ? `: ${{ has_req: "with a requirement", has_ev: "with evidence", assessed: "assessed" }[f]}` : f ? `: ${esc(STW(f)[0].toLowerCase())}` : ""}${ly ? `${f ? "," : ":"} from ${esc((m.layers.find((l) => l.key === ly) || {}).name || "")}` : ""}. ${K.actLink("Show every control", "sys.clearall")}</p>` : "",
      K.toolbar({ search: { act: "sys.q", value: K.get("sys.q", ""), placeholder: "Search controls" }, filters: [{ label: "Status", key: "status", act: "sys.f", value: f, options: opts }] }),
      K.table({ cols: [{ label: "Control" }, { label: "Status" }, { label: "Family" }, { label: "Responsibility" }], label: `${s.name} controls`, rows: rows.map((x) => ({ panel: "k3c-control", id: x.code, cells: [K.name(x.c.title, "", x.code), pill(x.s), esc(x.c.family || ""), esc(String(x.c.responsibility || "This system").replace(/ with .*/, ""))] })), empty: { title: "No controls match" } }),
    ] });
  };
  K.on("sys.clearall", () => { K.set("sys.f", ""); K.set("sys.ly", ""); K.redraw(); });
  K.on("sys.q", (v) => { K.set("sys.q", v || ""); K.redraw(); });
  K.on("sys.f", (v) => { K.set("sys.f", v || ""); K.redraw(); });
  const sysComp = (id, route) => { const st = stats(id), s = getSys(id); return K.completion({ title: s.name, label: "Controls satisfied", done: st.sat, total: st.total, unit: "controls", act: "sys.open", arg: [id, route], minis: [{ label: "With a requirement", done: st.req, total: st.total }, { label: "With evidence", done: st.ev, total: st.total }, { label: "Assessed", done: st.asd, total: st.total }] }); };
  const chooser = (title, route) => {
    const ids = allOrder();
    return K.page({
      head: head(title, null, K.btn("Add system", { sm: true, act: "sys.add" })),
      body: [route === "controls" ? K.cards(...ids.slice(0, 4).map((id) => sysComp(id, route))) : "", K.table({ cols: SYSCOLS, rows: sysRows(route), label: "Systems", keep: true })],
    });
  };
  V3.S("controls", (orig) => { if (!wsx()) return orig(); const s = scope(); if (s === "all") return chooser("Controls", "controls"); if (s === "av") return chip(orig(), "av"); return subControls(s); });

  // ——— Authorization: full package, decisions & sharing per system ———
  const sysAuth = (sysId) => {
    const A = getSys(sysId) || BASE_SYS.gs;
    const dec = K.get("sys.auth." + sysId, null);
    const shares = K.get("sys.share." + sysId, []) || [];
    const actions = K.menu("More", [
      { label: "Export OSCAL package", act: "sys.auth.export", arg: sysId },
      { label: "Share with AO", act: "sys.auth.share", arg: sysId },
      A.added ? { label: "Remove system", act: "sys.rm", arg: sysId, danger: true } : null,
    ]) + K.btn("Record decision", { primary: true, act: "sys.auth.decide", arg: sysId });
    return K.page({ head: head("Authorization", sysId, actions), body: [K.aside([
      K.details("Authorization", [
        ["Decision", K.status(A.auth, A.tone)],
        ["Decided", esc((dec && dec.at) || (sysId === "gs" ? "Nov 20, 2026" : "Pending"))],
        ["Until", esc(md(A.until))],
        ["Authorizing official", esc((dec && dec.by) || A.ao || "R. Calloway")],
        ["Scope", esc(`${A.name} (${A.code})`)],
      ]),
      K.section({ title: "Next decision", body: K.table({ keep: true, cols: [{ label: "Decision" }, { label: "Planned", cls: "nw" }, { label: "Status" }], rows: [{ act: "sys.auth.decide", arg: sysId, cells: ["ATO", esc(A.next || "Feb 26, 2027"), K.status(dec ? "Decided" : "Planned", dec ? "ok" : "")] }] }) }),
      K.section({ title: "Package", body: K.table({ keep: true, cols: [{ label: "Part" }, { label: "Status" }], rows: [
        { go: "ssp", cells: ["SSP", K.status(sysId === "gs" ? "Draft" : "In progress", "warn")] },
        { go: "assessments", cells: ["Security assessment report", K.status("In progress", "info")] },
        { go: "findings-poam", cells: ["POA&M", K.status("Draft", "warn")] },
        { go: "risks", cells: ["Risk assessment report", K.status("Ready", "ok")] },
      ] }) }),
      shares.length ? K.section({ title: "Shared access", count: shares.length, body: K.table({ keep: true, cols: [{ label: "Person" }, { label: "Role" }, { label: "Access" }, { label: "Expires" }], rows: shares.map((x) => ({ cells: [K.owner(x.name), esc(x.role), esc(x.can), `<span class="num">${esc(x.expires)}</span>`] })) }) }) : "",
    ], [K.details(A.name, [["Code", esc(A.code)], ["Impact", esc(A.impact)], ["Confidentiality", esc(A.conf)], ["Integrity", esc(A.integ)], ["Availability", esc(A.avail)], ["SSP", esc(A.ssp)]])])] });
  };
  K.on("sys.auth.decide", (sysId) => {
    const A = getSys(sysId) || BASE_SYS.gs;
    K.form({
      title: `Authorization decision · ${A.name}`,
      submit: "Record decision",
      fields: [
        { key: "type", label: "Decision", type: "select", required: true, options: ["ATO", "ATO with conditions", "IATT", "Denial of authorization"], value: A.auth || "ATO" },
        { key: "until", label: "Authorized until", type: "date", required: true, half: true, value: A.until || "2029-09-17" },
        { key: "by", label: "Authorizing official", half: true, required: true, value: A.ao || "R. Calloway" },
        { key: "note", label: "Decision rationale", type: "textarea", rows: 3, required: true },
      ],
      onSubmit: (v) => {
        const tone = v.type === "ATO" ? "ok" : /condition|IATT/i.test(v.type) ? "warn" : "bad";
        K.set("sys.auth." + sysId, { type: v.type, tone, until: v.until, by: v.by, at: "2026-11-17", note: v.note });
        K.redraw();
        K.toast(`${A.name}: ${v.type} recorded`);
        return null;
      },
    });
  });
  K.on("sys.auth.share", (sysId) => {
    const A = getSys(sysId) || BASE_SYS.gs;
    K.form({
      title: `Share ${A.name} package`,
      submit: "Share package",
      fields: [
        { key: "name", label: "Person", required: true, value: "R. Calloway" },
        { key: "role", label: "Role", required: true, half: true, value: "Authorizing official" },
        { key: "can", label: "Access", type: "select", half: true, required: true, value: "Full package", options: ["Full package", "SSP, SAR and POA&M", "Read only"] },
        { key: "expires", label: "Expires", type: "date", required: true, value: "2027-02-28" },
      ],
      onSubmit: (v) => {
        const cur = K.get("sys.share." + sysId, []) || [];
        K.set("sys.share." + sysId, cur.concat([v]));
        K.redraw();
        K.toast(`Package shared with ${v.name}`);
        return null;
      },
    });
  });
  K.on("sys.auth.export", (sysId) => {
    const A = getSys(sysId) || BASE_SYS.gs, st = stats(sysId);
    const oscal = {
      "system-security-plan": {
        uuid: A.code.toLowerCase(),
        metadata: { title: `${A.name} Authorization Package`, "last-modified": new Date().toISOString(), version: "1.0" },
        "system-characteristics": { "system-id": A.code, "system-name": A.name, "security-sensitivity-level": A.impact.toLowerCase() },
        summary: { controls: st.total, satisfied: st.sat, authorization: A.auth, until: A.until },
      },
    };
    K.save(`${A.code.toLowerCase()}-oscal-package.json`, JSON.stringify(oscal, null, 2));
  });
  V3.S("authorization", (orig) => { if (!wsx()) return orig(); const s = scope(); if (s === "all") return chooser("Authorization", "authorization"); if (s === "av") return chip(orig(), "av"); return sysAuth(s); });

  const chip = (html, s) => { const sys = getSys(s); return (!sys || html.includes("sys-chip")) ? html : html.replace(/(<h1 class="k3-title"[^>]*>[\s\S]*?<\/h1>)/, `$1<span class="sys-chip">${esc(sys.name)}</span>`); };

  // ——— System (the component tree): the boundary's own components ———
  const T0 = K.table;
  const isInv = (r) => /^(system|inventory)$/.test(r);
  const LISTS = /^(findings|risks|evidence|requirements|issues|poam)(-|$)/;
  const rowText = (r) => (r.cells || []).map((c) => String(c == null ? "" : c).replace(/<[^>]+>/g, " ")).join(" ");
  K.table = function (spec) {
    try {
      if (!wsx() || !spec || !Array.isArray(spec.rows) || !Array.isArray(spec.cols)) return T0.apply(this, arguments);
      const r = base(), s = scope(), inModal = document.getElementById("modal") && !document.getElementById("modal").hidden;
      if (inModal) return T0.apply(this, arguments);
      if (isInv(r) && s !== "all" && spec.cols[0] && /Component/.test(spec.cols[0].label || "")) {
        const keepRow = (row) => { if (row.group) return true; const t = rowText(row), g = sysOfText(t); return /WS-X90 Sentinel/.test(t) ? s === "av" : g === s; };
        return T0.call(this, Object.assign({}, spec, { rows: spec.rows.filter(keepRow) }));
      }
      if (LISTS.test(r) && spec.rows.length && spec.label !== "Systems") {
        if (s === "all") {
          const cols = spec.cols.slice(); cols.splice(1, 0, { label: "System", cls: "nw" });
          const rows = spec.rows.map((row) => (row.group || !row.cells ? row : Object.assign({}, row, { cells: [row.cells[0], esc((getSys(sysOfText(rowText(row))) || BASE_SYS.av).name)].concat(row.cells.slice(1)) })));
          return T0.call(this, Object.assign({}, spec, { cols, rows }));
        }
        return T0.call(this, Object.assign({}, spec, { rows: spec.rows.filter((row) => row.group || sysOfText(rowText(row)) === s) }));
      }
    } catch (e) { /* fall through */ }
    return T0.apply(this, arguments);
  };
  V3.S(/^(system|inventory)$/, (orig) => {
    const html = orig(); const s = scope(); if (!wsx() || s === "all") return html;
    const A = getSys(s); if (!A) return html;
    const t = document.createElement("template"); t.innerHTML = chip(html, s);
    const n = s === "av" ? Math.max(1, (fact("components") || []).length - modelFor("gs").count) : modelFor(s).count;
    const card = t.content.querySelector(".k3-cards");
    if (card && s !== "av") card.outerHTML = K.cards(`<section class="k3-card"><h2 class="k3-card-t">Authorization in force</h2>${K.facts([["Decision", K.status(A.auth, A.tone)], ["Until", md(A.until)], ["Components", fmt(n)]])}</section>`, `<section class="k3-card"><h2 class="k3-card-t">Categorization</h2>${K.facts([["Confidentiality", A.conf], ["Integrity", A.integ], ["Availability", A.avail]])}</section>`);
    t.content.querySelectorAll(".k3-tab .k3-ct").forEach((c, i) => { if (i === 0) c.textContent = fmt(n); });
    t.content.querySelectorAll(".pager").forEach((f) => { f.innerHTML = f.innerHTML.replace(/\b\d+ components\b/, `${fmt(n)} components`); });
    t.content.querySelectorAll("a, button, span").forEach((e) => { if (e.children.length === 0 && /^\d+ components in the boundary$/.test(e.textContent.trim())) e.textContent = `${fmt(n)} components in the boundary`; });
    const code = t.content.querySelector(".k3-head .k3-code"); if (code) code.textContent = A.code;
    return t.innerHTML;
  });
  V3.S(/^(findings|risks|evidence|requirements)$/, (orig) => { const html = orig(); const s = scope(); return wsx() && s !== "all" ? chip(html, s) : html; });

  V3.facts.systems = () => allOrder().map((id) => Object.assign({}, getSys(id), stats(id)));
  V3.facts.systemScope = scope;
})();
