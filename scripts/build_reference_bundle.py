#!/usr/bin/env python3
"""
Pre-compiles gzipped NIST / DISA reference data from ../reference/
into a single compact JSON bundle at ../data/reference-bundle.json.

Uses only Python 3 standard library modules so it runs completely offline.
"""

from __future__ import annotations

import gzip
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REF_DIR = ROOT / "reference"
OUT_PATH = ROOT / "data" / "reference-bundle.json"

PARAM_RE = re.compile(r"\{\{\s*insert:\s*param,\s*([^\}\s]+)\s*\}\}")


def prop_value(item: dict, name: str, *, exclude_classes: set[str] | None = None) -> str:
    for prop in item.get("props", []) or []:
        if prop.get("name") != name:
            continue
        cls = prop.get("class") or ""
        if exclude_classes and cls in exclude_classes:
            continue
        val = (prop.get("value") or "").strip()
        if val:
            return val
    return ""


def prop_values(item: dict, name: str) -> list[str]:
    return [
        (prop.get("value") or "").strip()
        for prop in item.get("props", []) or []
        if prop.get("name") == name and (prop.get("value") or "").strip()
    ]


def control_code_from_oscal(ctrl: dict) -> str:
    lbl = prop_value(ctrl, "label", exclude_classes={"zero-padded", "sp800-53a"})
    if lbl:
        return lbl.upper()
    raw = (ctrl.get("id") or "").upper()
    if "." in raw:
        base, enh = raw.split(".", 1)
        return f"{base}({enh})"
    return raw


def format_statement_parts(parts: list[dict], depth: int = 0) -> str:
    lines: list[str] = []
    indent = "  " * depth
    for part in parts or []:
        lbl = prop_value(part, "label")
        prose = (part.get("prose") or "").strip()
        if prose:
            prefix = f"{indent}{lbl} " if lbl else indent
            lines.append(f"{prefix}{prose}".rstrip())
        elif lbl and part.get("parts"):
            lines.append(f"{indent}{lbl}")
        sub = format_statement_parts(part.get("parts") or [], depth + 1 if lbl or prose else depth)
        if sub:
            lines.append(sub)
    return "\n".join(line for line in lines if line)


def collect_objectives(parts: list[dict], out: list[dict], method_hints: str) -> None:
    for part in parts or []:
        sub = [p for p in (part.get("parts") or []) if p.get("name") == "assessment-objective"]
        prose = (part.get("prose") or "").strip()
        if sub:
            collect_objectives(sub, out, method_hints)
        elif prose:
            part_id = (part.get("id") or "").strip()
            lbl = prop_value(part, "label") or part_id
            out.append(
                {
                    "part_id": part_id,
                    "label": lbl,
                    "prose": prose,
                    "methods": method_hints,
                }
            )


def normalize_param_text(text: str, alias_map: dict[str, str]) -> str:
    def _sub(match: re.Match[str]) -> str:
        raw_id = match.group(1)
        canonical = alias_map.get(raw_id, raw_id)
        return f"{{{{param:{canonical}}}}}"

    return PARAM_RE.sub(_sub, text)


def parse_catalog() -> tuple[list[dict], list[dict], list[dict], dict[str, str]]:
    with gzip.open(REF_DIR / "NIST_SP-800-53_rev5_catalog.json.gz", "rt", encoding="utf-8") as f:
        catalog = json.load(f)["catalog"]

    controls: list[dict] = []
    parameters: list[dict] = []
    objectives: list[dict] = []
    id_to_code: dict[str, str] = {}

    def visit_control(ctrl: dict, family: str, parent_code: str) -> None:
        raw_id = (ctrl.get("id") or "").strip()
        code = control_code_from_oscal(ctrl)
        if raw_id:
            id_to_code[raw_id.lower()] = code
        is_enh = bool(parent_code)
        withdrawn = any(
            (p.get("name") == "status" and (p.get("value") or "").lower() == "withdrawn")
            for p in (ctrl.get("props") or [])
        )
        impl_level = prop_value(ctrl, "implementation-level") or "system"

        alias_map: dict[str, str] = {}
        ctrl_params: list[dict] = []
        for prm in ctrl.get("params", []) or []:
            pid = (prm.get("id") or "").strip()
            if not pid:
                continue
            aggs = prop_values(prm, "aggregates")
            for agg in aggs:
                alias_map[agg] = pid
            alias_map[pid] = pid
            sel = prm.get("select") or {}
            choices = sel.get("choice") or []
            how_many = (sel.get("how-many") or "").strip()
            guide = "\n".join(
                (g.get("prose") or "").strip()
                for g in (prm.get("guidelines") or [])
                if (g.get("prose") or "").strip()
            )
            ctrl_params.append(
                {
                    "control_code": code,
                    "param_id": pid,
                    "label": (prm.get("label") or pid).strip(),
                    "guidelines": guide,
                    "select_choices": choices,
                    "select_how_many": how_many,
                    "alt_ids": aggs,
                }
            )

        stmt_chunks: list[str] = []
        guide_chunks: list[str] = []
        examines: list[str] = []
        interviews: list[str] = []
        tests: list[str] = []
        ctrl_objs: list[dict] = []

        for part in ctrl.get("parts", []) or []:
            pname = part.get("name")
            if pname == "statement":
                txt = format_statement_parts([part])
                if txt:
                    stmt_chunks.append(txt)
            elif pname == "guidance":
                txt = (part.get("prose") or "").strip()
                if txt:
                    guide_chunks.append(txt)
            elif pname == "assessment-method":
                method = prop_value(part, "method").upper()
                objs_text = "\n".join(
                    (sp.get("prose") or "").strip()
                    for sp in (part.get("parts") or [])
                    if (sp.get("prose") or "").strip()
                )
                if method == "EXAMINE" and objs_text:
                    examines.append(objs_text)
                elif method == "INTERVIEW" and objs_text:
                    interviews.append(objs_text)
                elif method == "TEST" and objs_text:
                    tests.append(objs_text)

        method_tags: list[str] = []
        if examines:
            method_tags.append("Examine")
        if interviews:
            method_tags.append("Interview")
        if tests:
            method_tags.append("Test")
        method_hints = ", ".join(method_tags) or "Examine, Interview"

        for part in ctrl.get("parts", []) or []:
            if part.get("name") == "assessment-objective":
                collect_objectives([part], ctrl_objs, method_hints)

        statement = normalize_param_text("\n".join(stmt_chunks).strip(), alias_map)
        guidance = normalize_param_text("\n".join(guide_chunks).strip(), alias_map)

        # Ensure every {{param:...}} present in statement has a parameter row
        known_pids = {p["param_id"] for p in ctrl_params}
        for found_pid in re.findall(r"\{\{param:([^\}]+)\}\}", statement):
            if found_pid not in known_pids:
                ctrl_params.append(
                    {
                        "control_code": code,
                        "param_id": found_pid,
                        "label": "organization-defined parameter",
                        "guidelines": "",
                        "select_choices": [],
                        "select_how_many": "",
                        "alt_ids": [],
                    }
                )
                known_pids.add(found_pid)

        for p in ctrl_params:
            p["label"] = normalize_param_text(p["label"], alias_map)
            parameters.append(p)

        for o in ctrl_objs:
            o["control_code"] = code
            o["prose"] = normalize_param_text(o["prose"], alias_map)
            objectives.append(o)

        controls.append(
            {
                "code": code,
                "family": family,
                "title": (ctrl.get("title") or "").strip(),
                "is_enhancement": is_enh,
                "parent_code": parent_code,
                "statement": statement,
                "guidance": guidance,
                "implementation_level": impl_level,
                "withdrawn": withdrawn,
                "examine_objects": "\n".join(examines),
                "interview_objects": "\n".join(interviews),
                "test_objects": "\n".join(tests),
            }
        )

        for sub in ctrl.get("controls", []) or []:
            visit_control(sub, family, code)

    for grp in catalog.get("groups", []) or []:
        fam = (grp.get("id") or "").upper()
        for ctrl in grp.get("controls", []) or []:
            visit_control(ctrl, fam, "")

    return controls, parameters, objectives, id_to_code


def parse_profiles(id_to_code: dict[str, str], valid_codes: set[str]) -> list[dict]:
    files = [
        ("nist-low", "NIST SP 800-53 Rev 5 Low Baseline", "Baseline", "NIST_SP-800-53_rev5_LOW-baseline_profile.json.gz"),
        ("nist-moderate", "NIST SP 800-53 Rev 5 Moderate Baseline", "Baseline", "NIST_SP-800-53_rev5_MODERATE-baseline_profile.json.gz"),
        ("nist-high", "NIST SP 800-53 Rev 5 High Baseline", "Baseline", "NIST_SP-800-53_rev5_HIGH-baseline_profile.json.gz"),
        ("nist-privacy", "NIST SP 800-53 Rev 5 Privacy Baseline", "Baseline", "NIST_SP-800-53_rev5_PRIVACY-baseline_profile.json.gz"),
    ]
    profiles: list[dict] = []
    for key, name, kind, fname in files:
        with gzip.open(REF_DIR / fname, "rt", encoding="utf-8") as f:
            prof = json.load(f)["profile"]
        codes: list[str] = []
        seen: set[str] = set()
        for imp in prof.get("imports", []) or []:
            for inc in imp.get("include-controls", []) or []:
                for cid in inc.get("with-ids", []) or []:
                    code = id_to_code.get(cid.lower(), cid.upper())
                    if code not in seen:
                        seen.add(code)
                        codes.append(code)
        profiles.append(
            {
                "id": key,
                "name": name,
                "kind": kind,
                "description": (prof.get("metadata") or {}).get("title") or name,
                "control_codes": codes,
            }
        )

    def keep(cands: list[str]) -> list[str]:
        return [c for c in cands if c in valid_codes]

    overlays = [
        {
            "id": "cnssi-1253-classified",
            "name": "CNSSI 1253 DoD Classified / National Security Overlay",
            "kind": "Overlay",
            "description": "Adds mandatory DoD classified marking, cryptographic key management, and FIPS/NSA Type-1 boundary checks.",
            "control_codes": keep(
                [
                    "AC-4(4)",
                    "AC-4(21)",
                    "AC-16",
                    "AC-16(2)",
                    "AU-9(3)",
                    "CM-7(2)",
                    "IA-2(1)",
                    "IA-5(2)",
                    "MP-4",
                    "MP-5",
                    "PE-3",
                    "SC-8(1)",
                    "SC-12(1)",
                    "SC-13",
                    "SC-28(1)",
                ]
            ),
        },
        {
            "id": "overlay-cds",
            "name": "Cross-Domain Solution (CDS) / Guard Overlay",
            "kind": "Overlay",
            "description": "Raise-the-Bar cross-domain flow mediation, content filtering, and hardware separation controls.",
            "control_codes": keep(
                [
                    "AC-4",
                    "AC-4(4)",
                    "AC-4(8)",
                    "AC-4(21)",
                    "SC-4",
                    "SC-7(5)",
                    "SC-7(11)",
                    "SC-7(21)",
                    "SI-7(1)",
                    "AU-10",
                ]
            ),
        },
        {
            "id": "overlay-space",
            "name": "Space & Avionics Mission Computing Overlay",
            "kind": "Overlay",
            "description": "Command authentication, RF link encryption, anti-tamper UEFI measured boot, and mission continuity.",
            "control_codes": keep(
                [
                    "AC-17(2)",
                    "CM-2(2)",
                    "CM-6",
                    "CP-4",
                    "CP-10",
                    "IA-3",
                    "MA-4",
                    "PE-18",
                    "SC-8(1)",
                    "SC-12",
                    "SC-13",
                    "SC-24",
                    "SI-7",
                    "SI-7(7)",
                ]
            ),
        },
        {
            "id": "overlay-ai",
            "name": "AI / Autonomy Safety & Assurance Overlay",
            "kind": "Overlay",
            "description": "Training data provenance, model artifact integrity, adversarial robustness testing, and runtime telemetry.",
            "control_codes": keep(
                [
                    "CA-7",
                    "CM-3",
                    "RA-5",
                    "SA-11",
                    "SA-15",
                    "SC-28",
                    "SI-3",
                    "SI-4",
                    "SI-7",
                    "SR-3",
                    "SR-4",
                ]
            ),
        },
    ]
    profiles.extend(overlays)
    return profiles


def normalize_cci_index(idx: str) -> str:
    head = (idx or "").strip().split()[0]
    head = re.sub(r"[^A-Za-z0-9()\-]", "", head).upper()
    return head


def parse_ccis(valid_codes: set[str]) -> list[dict]:
    ns = "{http://iase.disa.mil/cci}"
    with gzip.open(REF_DIR / "U_CCI_List_2024.xml.gz", "rb") as f:
        root = ET.parse(f).getroot()
    ccis: list[dict] = []
    container = root.find(f"{ns}cci_items")
    if container is None:
        return ccis
    for item in container:
        cid = (item.attrib.get("id") or "").strip()
        if not cid:
            continue
        defn = (item.findtext(f"{ns}definition") or "").strip()
        ctype = (item.findtext(f"{ns}type") or "").strip()
        status = (item.findtext(f"{ns}status") or "").strip()
        if status == "deprecated":
            continue
        best_code = ""
        refs = item.find(f"{ns}references")
        if refs is not None:
            cand_v4 = ""
            cand_v3 = ""
            for ref in refs:
                ver = (ref.attrib.get("version") or "").strip()
                cand = normalize_cci_index(ref.attrib.get("index") or "")
                if not cand:
                    continue
                if cand in valid_codes and (ver in ("5", "4") or not best_code):
                    best_code = cand
                elif ver == "4" and not cand_v4:
                    cand_v4 = cand
                elif ver == "3" and not cand_v3:
                    cand_v3 = cand
            if not best_code:
                best_code = cand_v4 or cand_v3
        ccis.append(
            {
                "cci_id": cid,
                "definition": defn,
                "cci_type": ctype,
                "control_code": best_code,
            }
        )
    return ccis


def parse_160v1() -> list[dict]:
    with gzip.open(REF_DIR / "NIST_SP-800-160v1r1_life-cycle-processes.json.gz", "rt", encoding="utf-8") as f:
        d = json.load(f)
    items = d.get("items", []) or []
    by_code = {it["code"]: it for it in items if it.get("code")}
    out: list[dict] = []
    for it in items:
        if it.get("kind") != "outcome":
            continue
        parent_code = it.get("parent") or ""
        proc = by_code.get(parent_code) or {}
        grp = by_code.get(proc.get("parent") or "") or {}
        out.append(
            {
                "code": it["code"],
                "process_code": parent_code,
                "process_title": proc.get("title") or parent_code,
                "process_group": grp.get("title") or "",
                "title": it.get("title") or it["code"],
                "ordinal": it.get("ordinal") or 0,
            }
        )
    return out


def parse_160v2() -> tuple[list[dict], list[dict], list[dict]]:
    with gzip.open(REF_DIR / "NIST_SP-800-160v2r1_cyber-resiliency.json.gz", "rt", encoding="utf-8") as f:
        d = json.load(f)
    items = d.get("items", []) or []
    by_code = {it["code"]: it for it in items if it.get("code")}
    techniques: list[dict] = []
    for it in items:
        if it.get("kind") == "technique":
            techniques.append(
                {
                    "code": it["code"],
                    "title": it.get("title") or it["code"],
                    "prose": it.get("prose") or "",
                    "ordinal": it.get("ordinal") or 0,
                }
            )

    links: list[dict] = []
    seen_links: set[tuple[str, str]] = set()
    for cl in d.get("control_links", []) or []:
        ctrl_code = (cl.get("control") or "").strip().upper()
        approach_code = (cl.get("item") or "").strip()
        tech_code = ((cl.get("props") or {}).get("technique") or "").strip()
        if not ctrl_code or not tech_code:
            continue
        key = (ctrl_code, approach_code or tech_code)
        if key in seen_links:
            continue
        seen_links.add(key)
        approach = by_code.get(approach_code) or {}
        links.append(
            {
                "control_code": ctrl_code,
                "technique_code": tech_code,
                "approach_code": approach_code,
                "approach_title": approach.get("title") or approach_code,
                "relation": cl.get("relation") or "supports",
            }
        )

    # Appendix F ATT&CK techniques
    with gzip.open(REF_DIR / "NIST_SP-800-160v2r1_appendix-f.json.gz", "rt", encoding="utf-8") as f:
        af = json.load(f)
    af_items = af.get("items", []) or []
    tactics = {it["code"]: it.get("title") or it["code"] for it in af_items if it.get("kind") == "tactic"}
    ctrl_by_tid: dict[str, set[str]] = {}
    for cl in af.get("control_links", []) or []:
        tid = (cl.get("item") or "").strip()
        ccode = (cl.get("control") or "").strip().upper()
        if tid and ccode:
            ctrl_by_tid.setdefault(tid, set()).add(ccode)

    attack_techniques: list[dict] = []
    seen_tid: set[str] = set()
    for it in af_items:
        if it.get("kind") != "attack-technique":
            continue
        tid = (it.get("code") or "").strip()
        if not tid or tid in seen_tid:
            continue
        seen_tid.add(tid)
        parent = it.get("parent") or ""
        tactic = tactics.get(parent) or parent.replace("tactic.", "").replace("-", " ").title()
        attack_techniques.append(
            {
                "technique_id": tid,
                "name": (it.get("title") or tid).strip(),
                "tactic": tactic,
                "description": (it.get("prose") or "").strip(),
                "mapped_controls": sorted(ctrl_by_tid.get(tid, set())),
            }
        )

    return techniques, links, attack_techniques


def main() -> None:
    controls, parameters, objectives, id_to_code = parse_catalog()
    valid_codes = {c["code"] for c in controls}
    profiles = parse_profiles(id_to_code, valid_codes)
    ccis = parse_ccis(valid_codes)
    sse_outcomes = parse_160v1()
    resiliency_techniques, resiliency_links, attack_techniques = parse_160v2()

    bundle = {
        "controls": controls,
        "parameters": parameters,
        "objectives": objectives,
        "profiles": profiles,
        "ccis": ccis,
        "sse_outcomes": sse_outcomes,
        "resiliency_techniques": resiliency_techniques,
        "resiliency_links": resiliency_links,
        "attack_techniques": attack_techniques,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(bundle, f, separators=(",", ":"))

    print(
        f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size // 1024} KB): "
        f"controls={len(controls)}, params={len(parameters)}, objectives={len(objectives)}, "
        f"profiles={len(profiles)}, ccis={len(ccis)}, sse_outcomes={len(sse_outcomes)}, "
        f"resiliency_techs={len(resiliency_techniques)}, resiliency_links={len(resiliency_links)}, "
        f"attack_techniques={len(attack_techniques)}"
    )


if __name__ == "__main__":
    main()
