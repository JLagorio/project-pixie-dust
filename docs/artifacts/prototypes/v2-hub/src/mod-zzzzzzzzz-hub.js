// Program Assurance · Hub shell actions: round New (+) menu beside the mark, wired directly to creation flows.
(function () {
  const PA = window.PA, V3 = PA && PA.v3;
  if (!PA) return;
  document.documentElement.classList.add("hub");
  const esc = PA.h && PA.h.esc ? PA.h.esc : (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const plus = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';

  const triggerRouteAndClick = (route, selector) => {
    const fire = () => {
      const el = document.querySelector(selector);
      if (el) { el.click(); return true; }
      return false;
    };
    if ((location.hash || "").slice(1).split("?")[0] === route) {
      if (!fire()) setTimeout(fire, 60);
    } else {
      location.hash = route;
      setTimeout(() => { if (!fire()) setTimeout(fire, 120); }, 50);
    }
  };

  const NEW = [
    ["Create program", "program-new", null],
    ["Add system", "overview", "[data-k3='sys.add']"],
    ["Create requirement", "requirements", "[data-k3='k3d.req.new']"],
    ["Add evidence", "evidence", "[data-k3='k3d.ev.new']"],
    ["Plan an assessment", "assessments", "[data-modal='v2k-plan'], [data-k3='k3e.a.new']"],
    ["Create finding", "findings", "[data-k3='k3e.f.add']"],
    ["Create risk", "risks", "[data-k3='k3e.r.new']"],
  ];

  function addNew() {
    const brand = document.querySelector("#proto .top .sx-brand"); if (!brand || document.querySelector(".hb-new")) return;
    brand.insertAdjacentHTML("afterend", `<span class="hb-neww" style="position:relative"><button type="button" class="hb-new" aria-label="New" aria-haspopup="menu" aria-expanded="false" title="Create new">${plus}</button><div class="hb-nm" role="menu" aria-label="Create new" hidden>${NEW.map(([l, r], i) => `<button type="button" role="menuitem" class="sx-mi" data-hb-newi="${i}" data-route="${r}">${esc(l)}</button>`).join("")}</div></span>`);
  }

  function closeMenu(focusBtn) {
    const m = document.querySelector(".hb-nm"), b = document.querySelector(".hb-new");
    if (!m || m.hidden) return;
    m.hidden = true;
    if (b) { b.setAttribute("aria-expanded", "false"); if (focusBtn) b.focus(); }
  }

  document.addEventListener("click", (e) => {
    const item = e.target.closest && e.target.closest("[data-hb-newi]");
    if (item) {
      e.preventDefault();
      const spec = NEW[+item.dataset.hbNewi];
      closeMenu(false);
      if (!spec) return;
      if (!spec[2]) { location.hash = spec[1]; return; }
      triggerRouteAndClick(spec[1], spec[2]);
      return;
    }
    const b = e.target.closest && e.target.closest(".hb-new"), m = document.querySelector(".hb-nm");
    if (b && m) {
      const open = m.hidden; m.hidden = !open; b.setAttribute("aria-expanded", String(open));
      if (open) { const first = m.querySelector("[role='menuitem']"); if (first) first.focus(); }
      return;
    }
    if (m && !m.hidden && !(e.target.closest && e.target.closest(".hb-nm"))) closeMenu(false);
  });

  document.addEventListener("keydown", (e) => {
    const m = document.querySelector(".hb-nm");
    if (!m || m.hidden) return;
    if (e.key === "Escape") { e.preventDefault(); closeMenu(true); return; }
    if (!m.contains(document.activeElement)) return;
    const items = [...m.querySelectorAll("[role='menuitem']")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); (items[i + 1] || items[0]).focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); (items[i - 1] || items[items.length - 1]).focus(); }
    else if (e.key === "Home") { e.preventDefault(); if (items[0]) items[0].focus(); }
    else if (e.key === "End") { e.preventDefault(); if (items[items.length - 1]) items[items.length - 1].focus(); }
  });

  const tick = () => addNew();
  if (V3 && V3.ready) V3.ready(tick);
  setTimeout(tick, 0); setTimeout(tick, 400);
  window.addEventListener("hashchange", () => { closeMenu(false); setTimeout(tick, 0); });
})();
