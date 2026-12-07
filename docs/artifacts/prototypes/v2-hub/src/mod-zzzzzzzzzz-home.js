// Program Assurance v2 · Home dashboard: live programs, upcoming gates, personal queue, and component updates.
(function () {
  const PA = window.PA, V3 = PA && PA.v3;
  if (!V3) return;
  const esc = PA.h && PA.h.esc ? PA.h.esc : (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PHASES = ["MSA", "TMRR", "EMD", "Test", "Ops"];
  const SEED_PROGS = [
    ["PRG-1090", "WS-X90 Sentinel Mission System", "TMRR", "PDR", "2026-11-24", "Ray Colston", "Increment 2 · 2 of 5 deliverables ready"],
    ["PRG-2201", "Customer C · G25 Battery Control Fielding", "TMRR", "PDR", "2026-11-19", "", ""],
    ["PRG-1007", "Field operations mobile", "Ops", "IOC", "2026-11-19", "Priya Raghavan", "Planned"],
    ["PRG-2101", "Customer A · X800 Rail Integration", "Ops", "SAR", "2026-12-01", "Dan Whitfield", "Host F-16 Block 70"],
    ["PRG-2102", "Customer B · X800 Palletized Integration", "EMD", "SSP", "2026-11-16", "Hana Lindqvist", "Host C-130J"],
    ["PRG-1041", "Atlas payments platform", "Test", "PRR", "2026-09-04", "", ""],
    ["PRG-1028", "Northwind data warehouse", "EMD", "CDR", "2025-12-12", "Marcus Ryde", ""],
    ["PRG-1013", "Corporate identity provider", "TMRR", "RMF strategy", "2025-08-21", "", ""],
    ["PRG-0994", "Legacy billing gateway", "TMRR", "SRR", "2025-04-22", "", ""],
  ];

  function allProgs() {
    const V2 = PA.v2, K = PA.v3k;
    const archived = (K && K.get("prog.archived", {})) || {};
    const metas = (K && K.get("prog.meta", {})) || {};
    const made = (V2 && V2.get("prog.made", [])) || [];
    const list = SEED_PROGS.map((p) => p.slice());
    for (const d of made) {
      if (!d || !d.code || list.some((x) => x[0] === d.code)) continue;
      const sys0 = (d.systems && d.systems[0]) || {};
      const own = sys0.owner || ((d.roles && d.roles.owner) ? [].concat(d.roles.owner)[0] : "") || "";
      const due = (d.target || "2027-06-15").slice(0, 10);
      list.unshift([d.code, d.name || d.code, "MSA", "SRR", due, own, "New program · getting started"]);
    }
    return list
      .filter((p) => !archived[p[0]])
      .map((p) => {
        const m = metas[p[0]];
        if (!m) return p;
        return [
          p[0],
          m.name || p[1],
          m.phase || p[2],
          m.nextGate || p[3],
          m.nextGateDue || p[4],
          m.owner != null ? m.owner : p[5],
          m.inc ? `${m.inc}${p[6] ? " · " + p[6].replace(/^[^·]+·\s*/, "") : ""}` : p[6],
        ];
      });
  }

  const TODAY = new Date("2026-11-17T12:00:00");
  const day = (iso) => new Date(iso + "T12:00:00");
  const days = (iso) => Math.round((day(iso) - TODAY) / 864e5);
  const md = (iso) => day(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(iso.slice(0, 4) !== "2026" ? { year: "numeric" } : {}) });
  const href = (code, progs) => {
    const isMade = ((PA.v2 && PA.v2.get("prog.made", [])) || []).some((x) => x.code === code);
    if (code === "PRG-1090" || isMade) return `href="#overview" data-v2prog="${esc(code)}"`;
    return `href="#portfolio" data-v2go="portfolio" data-v2q="${esc(JSON.stringify({ open: { kind: "v7o-prog", id: code } }))}"`;
  };
  const initials = (n) => n.split(" ").map((w) => w[0]).join("").slice(0, 2);

  const phaseBar = (ph) => { const at = PHASES.indexOf(ph); return `<span class="hh-ph" role="img" aria-label="Phase ${esc(ph)}, ${at + 1} of 5">${PHASES.map((p, i) => `<i class="${i < at ? "done" : i === at ? "now" : ""}"></i>`).join("")}<b>${esc(ph)}</b></span>`; };

  const progRow = (p, progs) => `<tr data-hh-go="${esc(p[0])}"><td><a class="hh-pn" ${href(p[0], progs)}>${esc(p[1])}</a>${p[6] ? `<span class="hh-sub">${esc(p[6])}</span>` : ""}</td>
      <td>${phaseBar(p[2])}</td>
      <td><span class="hh-next${days(p[4]) < 0 ? " late" : ""}">${esc(p[3])} · ${esc(md(p[4]))}</span></td>
      <td>${p[5] ? `<span class="hh-who"><i>${esc(initials(p[5]))}</i>${esc(p[5])}</span>` : `<span class="hh-none">No owner</span>`}</td></tr>`;

  const FILTERS = [["all", "All"], ["setup", "Getting started"], ["build", "In development"], ["field", "Fielded"]];
  const groupOf = (p) => (p[6] === "Planned" || p[2] === "MSA" ? "setup" : p[2] === "Ops" ? "field" : "build");
  let filter = "all";
  const progTable = (progs) => {
    const rows = progs.filter((p) => filter === "all" || groupOf(p) === filter);
    return `<table class="hh-table"><thead><tr><th>Program</th><th>Phase</th><th>Next gate</th><th>Owner</th></tr></thead><tbody>${rows.map((p) => progRow(p, progs)).join("")}</tbody></table>`;
  };

  const FROM = "2026-11-03", TO = "2027-02-15", SPAN = (day(TO) - day(FROM)) / 864e5;
  const x = (iso) => Math.max(0, Math.min(98, (((day(iso) - day(FROM)) / 864e5) / SPAN) * 100));
  const MONTHS = ["2026-12-01", "2027-01-01", "2027-02-01"];
  const lane = (p, progs) => {
    const inW = day(p[4]) >= day(FROM) && day(p[4]) <= day(TO);
    const lateNow = days(p[4]) < 0;
    const futureOut = day(p[4]) > day(TO);
    return `<a class="hh-lane" ${href(p[0], progs)}><span class="hh-ln">${esc(p[1])}<small>${esc(p[2])}</small></span><span class="hh-track">${inW
      ? `<span class="hh-mk${lateNow ? " late" : ""}" style="inset-inline-start:${x(p[4]).toFixed(2)}%"><i></i><b>${esc(p[3])} · ${esc(md(p[4]))}</b></span>`
      : futureOut
      ? `<span class="hh-mk" style="inset-inline-start:92%"><i></i><b>${esc(p[3])} · ${esc(md(p[4]))}</b></span>`
      : `<span class="hh-od">${esc(p[3])} overdue since ${esc(md(p[4]))}</span>`}</span></a>`;
  };
  const timeline = (progs) => {
    const lanes = [...progs].sort((a, b) => {
      const ia = day(a[4]) >= day(FROM), ib = day(b[4]) >= day(FROM);
      return ia === ib ? a[4].localeCompare(b[4]) : ia ? -1 : 1;
    });
    return `<section class="hh-card hh-tl" aria-labelledby="hh-tl"><div class="hh-h"><h2 id="hh-tl">Gates across programs</h2><span class="hh-key"><i></i>Next gate<i class="late"></i>Late</span></div>
      <div class="hh-axis"><span class="hh-ln"></span><span class="hh-track">${MONTHS.map((m) => `<span style="inset-inline-start:${x(m).toFixed(2)}%">${day(m).toLocaleDateString("en-US", { month: "short", ...(m.startsWith("2027-01") ? { year: "numeric" } : {}) })}</span>`).join("")}<span class="hh-today" style="inset-inline-start:${x("2026-11-17").toFixed(2)}%">Today</span></span></div>
      <div class="hh-lanes" style="--today:${x("2026-11-17").toFixed(2)}%">${lanes.map((p) => lane(p, progs)).join("")}</div></section>`;
  };

  function liveForYou() {
    const groups = PA.mywork && PA.mywork.data ? PA.mywork.data() : [];
    const items = [];
    let appr = 0, conds = 0, waiting = 0;
    for (const g of groups) {
      for (const r of g.rows || []) {
        if (r.appr) appr++;
        if (/^Conditions/i.test(g.title)) conds++;
        if (g.title === "Waiting on others") waiting++;
        if (items.length < 3 && (g.title === "Urgent" || /^Due for/i.test(g.title) || r.appr)) {
          const tone = g.title === "Urgent" ? "bad" : /due/i.test(String(r.m || "")) ? "warn" : "";
          const route = r.r || "my-work";
          items.push([r.t, String(r.m || "").replace(/<[^>]*>/g, ""), tone, route, r.progCode || ""]);
        }
      }
    }
    if (!items.length) {
      items.push(["Remediate CVE-2024-6387 on the Mission Computer", "High · 8 days late", "bad", "findings", "PRG-1090"]);
    }
    const rq = PA.reviewQueue && PA.reviewQueue.total ? PA.reviewQueue.total() : 32;
    return { items, counts: [["Needs my approval", appr, "my-work-approval"], ["Conditions to close", conds, "my-work"], ["Waiting on others", waiting, "my-work-waiting"], ["Review queue", rq, "review-queue"]] };
  }

  function body() {
    const progs = allProgs();
    const soonList = progs.filter((p) => days(p[4]) >= 0 && days(p[4]) <= 30).sort((a, b) => a[4].localeCompare(b[4]));
    const overdue = progs.filter((p) => days(p[4]) < 0).length;
    const lateWeek = progs.filter((p) => days(p[4]) < -7).length;
    const noOwner = progs.filter((p) => !p[5]).length;
    const nextSoon = soonList[0] ? `next: ${soonList[0][3]}, ${soonList[0][1].split(" · ")[0]}, ${md(soonList[0][4])}` : "none in the next 30 days";
    const STATS = [
      ["Programs", progs.length, `${progs.filter((p) => groupOf(p) === "build").length} in development`, `href="#portfolio"`, ""],
      ["Gates in the next 30 days", soonList.length, nextSoon, `href="#portfolio"`, ""],
      ["Gates overdue", overdue, lateWeek ? `${lateWeek} by more than a week` : "within 7 days", `href="#portfolio"`, overdue ? "bad" : ""],
      ["Programs with no owner", noOwner, noOwner ? "Assign from Programs" : "Every program has an owner", `href="#portfolio" data-v2go="portfolio" data-v2q="${esc(JSON.stringify({ filter: { qv: "No owner" } }))}"`, noOwner ? "warn" : ""],
    ];
    const stat = ([l, n, note, attrs, tone]) => `<a class="hh-stat ${tone}" ${attrs}><span>${esc(l)}</span><b>${n}</b><small>${esc(note)}</small></a>`;
    const fy = liveForYou();
    const mcTaken = !!(PA.v2 && PA.v2.get("v3.W.mc2", false));
    const whatsNew = mcTaken
      ? `<a class="hh-note" href="#component-mc"><b>Mission Computer version 2</b> is active on WS-X90. 3 other consumers still run version 1.</a>`
      : `<a class="hh-note" href="#component-mc"><b>Mission Computer version 2</b> fixes CVE-2024-6387. 4 programs still run version 1.</a>`;

    return `<header class="hh-top"><h1>Home</h1><span class="hh-acts"><a class="btn" href="#my-work">View my work</a><a class="btn ink" href="#program-new">Create program</a></span></header>
    <div class="hh-stats" role="group" aria-label="Programs at a glance">${STATS.map(stat).join("")}</div>
    <div class="hh">
    <div class="hh-main">
      ${timeline(progs)}
      <section class="hh-sec" aria-labelledby="hh-pr"><div class="hh-h"><h2 id="hh-pr">Programs</h2><a class="hh-all" href="#portfolio">Open Programs</a></div>
        <div class="hh-f" role="group" aria-label="Show">${FILTERS.map(([k, l]) => `<button type="button" class="qv${k === filter ? " on" : ""}" data-hh-f="${k}" aria-pressed="${k === filter}">${esc(l)} <span class="ct">${k === "all" ? progs.length : progs.filter((p) => groupOf(p) === k).length}</span></button>`).join("")}</div>
        <div class="hh-tw">${progTable(progs)}</div>
      </section>
    </div>
    <aside class="hh-side">
      <section class="hh-card" aria-labelledby="hh-me"><div class="hh-h"><h2 id="hh-me">For you</h2><a class="hh-all" href="#my-work">My work</a></div>
        ${fy.items.map(([t, s, tone, route, pc]) => `<a class="hh-task ${tone}" href="#${esc(route)}"${pc ? ` data-v2prog="${esc(pc)}"` : ""}><i></i><span><b>${esc(t)}</b><small>${esc(s)}</small></span></a>`).join("")}
        <div class="hh-counts">${fy.counts.map(([l, n, route]) => `<a href="#${esc(route)}"><span>${esc(l)}</span><b>${n}</b></a>`).join("")}</div>
      </section>
      <section class="hh-card" aria-labelledby="hh-new"><div class="hh-h"><h2 id="hh-new">What's new</h2></div>
        ${whatsNew}
      </section>
    </aside>
  </div>`;
  }

  V3.S("home", (orig) => {
    const t = document.createElement("template"); t.innerHTML = String(orig() || "");
    const m = t.content.querySelector(".main");
    if (!m) return t.innerHTML;
    m.innerHTML = body();
    return t.innerHTML;
  });

  document.addEventListener("click", (e) => {
    const f = e.target.closest && e.target.closest("[data-hh-f]");
    if (f) {
      filter = f.getAttribute("data-hh-f");
      const s = f.closest(".hh-sec");
      s.querySelectorAll("[data-hh-f]").forEach((b) => { const on = b === f; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
      s.querySelector(".hh-tw").innerHTML = progTable(allProgs());
      return;
    }
    const tr = e.target.closest && e.target.closest("tr[data-hh-go]");
    if (tr && !e.target.closest("a")) { const a = tr.querySelector("a.hh-pn"); if (a) a.click(); }
  });
})();
