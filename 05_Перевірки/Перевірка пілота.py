#!/usr/bin/env python3
"""Check that the pilot follows the skeleton and shows both choices everywhere."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "07_Пропозиції"
LIMIT = 1000
BANNED = re.compile(r"(?<![а-яіїєґ])(ліхтар|ключ|слід|варт(?:а|у|и|і|ою|ової)(?![а-яіїєґ])|човен|човн)", re.I)
CHOICE = re.compile(r"- \[(вагомий|дрібний)\] (.+) → (\*\*)?(\d{3})(?:\*\*)?")


def need(ok, text):
    if not ok:
        raise SystemExit(text)


def main():
    data = json.loads((ROOT / "skeleton.json").read_text(encoding="utf-8"))
    outs, nodes = {}, {n["id"]: n for n in data["nodes"]}
    for edge in data["edges"]:
        outs.setdefault(edge["from"], {})[edge["to"]] = edge["weight"]
    text = (ROOT / "pilot.md").read_text(encoding="utf-8")
    parts = re.split(r"^### (\d{3})$", text, flags=re.M)[1:]
    here, sizes, weights, run, top = "001", [], [], 0, 0
    for name, body in zip(parts[::2], parts[1::2]):
        need(name == here, f"розрив шляху: чекали {here}, маємо {name}")
        body = re.split(r"^## ", body, flags=re.M)[0]
        prose = "\n".join(l for l in body.splitlines() if l and not l.startswith(("- [", "**Кінець")))
        sizes.append(len(prose))
        need(len(prose) <= LIMIT, f"{name}: {len(prose)} знаків")
        need(not BANNED.search(body), f"{name}: заборонений факт {BANNED.search(body)}")
        rows = [CHOICE.fullmatch(l) for l in body.splitlines() if l.startswith("- ")]
        need(all(rows), f"{name}: хибний рядок вибору")
        if nodes[name].get("finale"):
            need(not rows, f"{name}: фінал має вибір")
            here = None
            continue
        need({m[4]: m[1] for m in rows} == outs[name] and len(rows) == 2, f"{name}: вибори не з каркаса")
        taken = [m for m in rows if m[3]]
        need(len(taken) == 1, f"{name}: не позначено, куди йде пілот")
        here = taken[0][4]
        weights.append(taken[0][1])
        run = 0 if nodes[name]["weight"] == "вагомий" else run + 1
        top = max(top, run)
    need(here is None, "пілот не доходить до фіналу")
    print(
        f"PASS: пілот; абзаців {len(sizes)}, виборів {len(weights)}, фінал {nodes[name]['finale']}; "
        f"знаків {sum(sizes)}, в абзаці {min(sizes)}–{max(sizes)}; "
        f"обрано вагомих {weights.count('вагомий')}, дрібних {weights.count('дрібний')}; смуга дрібних вузлів {top}."
    )


if __name__ == "__main__":
    main()
