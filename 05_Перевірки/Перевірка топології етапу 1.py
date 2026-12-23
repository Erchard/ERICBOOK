#!/usr/bin/env python3
"""Check stage-1 topology markers. The file must be a graph only."""
import json
from collections import defaultdict, deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PATH = ROOT / "07_Пропозиції" / "topology-stage1b.json"
TREE = ROOT / "07_Пропозиції" / "three-branches.json"


def finales_of(start, nodes, outs, memo):
    if start in memo:
        return memo[start]
    if nodes[start]["finale"]:
        memo[start] = {start}
        return memo[start]
    found = set()
    for dest in outs[start]:
        found |= finales_of(dest, nodes, outs, memo)
    memo[start] = found
    return found


def main():
    data = json.loads(PATH.read_text(encoding="utf-8"))
    if "facts" in data:
        raise SystemExit("файл містить факти")
    nodes = {node["id"]: node for node in data["nodes"]}
    if len(nodes) != len(data["nodes"]):
        raise SystemExit("дублікати номерів")
    if data.get("start") != "001" or "001" not in nodes:
        raise SystemExit("немає кореня 001")
    for node_id, node in nodes.items():
        number = int(node_id)
        if number < 1 or number > 810 or f"{number:03d}" != node_id:
            raise SystemExit(f"номер поза межею {node_id}")
        if set(node) - {"id", "finale"}:
            raise SystemExit(f"зайві поля вузла {node_id}")
        if "finale" not in node:
            raise SystemExit(f"немає ознаки фіналу {node_id}")

    outs = defaultdict(list)
    ins = defaultdict(list)
    for edge in data["edges"]:
        if set(edge) - {"from", "to"}:
            raise SystemExit(f"ребро не є лише переходом {edge}")
        if edge["from"] not in nodes or edge["to"] not in nodes:
            raise SystemExit(f"ребро поза графом {edge}")
        outs[edge["from"]].append(edge["to"])
        ins[edge["to"]].append(edge["from"])

    depth = {"001": 0}
    queue = deque(["001"])
    while queue:
        cur = queue.popleft()
        for dest in outs[cur]:
            if dest not in depth:
                depth[dest] = depth[cur] + 1
                queue.append(dest)
    if len(depth) != len(nodes):
        raise SystemExit("є недосяжні вузли")

    color = {}

    def visit(nid):
        color[nid] = 1
        for dest in outs[nid]:
            if color.get(dest) == 1:
                raise SystemExit(f"цикл переходів через {nid}->{dest}")
            if color.get(dest, 0) == 0:
                visit(dest)
        color[nid] = 2

    visit("001")

    finales = sorted(nid for nid, node in nodes.items() if node["finale"])
    if not (10 <= len(finales) <= 20):
        raise SystemExit(f"число фіналів поза межею {len(finales)}")
    pending = 0
    for nid, node in nodes.items():
        if node["finale"]:
            if outs[nid]:
                raise SystemExit(f"фінал має вихід {nid}")
        elif not outs[nid]:
            pending += 1
    if pending:
        raise SystemExit(f"pending {pending}")

    finale_depths = sorted(depth[nid] for nid in finales)
    median = finale_depths[len(finale_depths) // 2]
    if not (36 <= median <= 44):
        raise SystemExit(f"медіана шляху не близько 40: {median}")

    memo = {}
    root_children = outs["001"]
    if len(root_children) != 2:
        raise SystemExit("корінь без двох виходів")
    if any(len(finales_of(child, nodes, outs, memo)) == len(finales) for child in root_children):
        raise SystemExit("вихід 001 досягає всіх фіналів")
    if any(len(finales_of(nid, nodes, outs, memo)) == len(finales) for nid, dist in depth.items() if dist == 5):
        raise SystemExit("спільна труба на глибині 5")
    if any(len(finales_of(nid, nodes, outs, memo)) == len(finales) for nid in nodes if nid != "001"):
        raise SystemExit("спільна труба після кореня")

    for nid, node in nodes.items():
        if node["finale"]:
            continue
        if len(outs[nid]) != 2 or len(set(outs[nid])) != 2:
            raise SystemExit(f"вузол без двох різних виходів {nid}")

    diamonds = 0
    ids = sorted(nodes)
    for i, left in enumerate(ids):
        for right in ids[i + 1 :]:
            if set(ins[left]) & set(ins[right]) and sorted(outs[left]) == sorted(outs[right]) and len(outs[left]) == 2:
                diamonds += 1
    if diamonds:
        raise SystemExit(f"ромби зі спільним батьком і двома спільними виходами: {diamonds}")

    crossings = sum(1 for nid in nodes if nid != "001" and len(ins[nid]) > 1)
    if crossings == 0:
        raise SystemExit("немає перетинів гілок")

    if not TREE.is_file():
        raise SystemExit("немає three-branches.json")

    print(
        "PASS: топологія етапу 1; "
        f"вузлів {len(nodes)}, ребер {len(data['edges'])}, фіналів {len(finales)}, "
        f"перетинів {crossings}, pending 0, циклів 0, "
        f"медіана {median}, діапазон {finale_depths[0]}–{finale_depths[-1]}, ромбів 0."
    )


if __name__ == "__main__":
    main()
