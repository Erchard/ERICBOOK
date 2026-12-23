#!/usr/bin/env python3
"""Measure why a rare-crossing stage-1 topology does not close inside 810."""
import json
import math
from collections import defaultdict, deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STAGE1B = ROOT / "07_Пропозиції" / "topology-stage1b.json"
TREE = ROOT / "07_Пропозиції" / "three-branches.json"


def meeting_share(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    ins = defaultdict(list)
    for edge in data["edges"]:
        ins[edge["to"]].append(edge["from"])
    meetings = sum(1 for node in data["nodes"] if node["id"] != "001" and len(ins[node["id"]]) > 1)
    return len(data["nodes"]), meetings, meetings / (len(data["nodes"]) - 1)


def build(share_cap, maxdeg, cap=810, finales=15):
    nodes = ["001"]
    finale = set()
    outs = defaultdict(list)
    ins = defaultdict(list)
    nid = 1

    def new(fin=False):
        nonlocal nid
        nid += 1
        node_id = f"{nid:03d}"
        nodes.append(node_id)
        if fin:
            finale.add(node_id)
        return node_id

    def link(src, dst):
        outs[src].append(dst)
        ins[dst].append(src)

    frontier = []
    for _ in range(2):
        child = new()
        link("001", child)
        frontier.append(child)
    depth = 1
    while True:
        edge_count = 2 * len(frontier)
        width = None
        for cand in range(max(2, math.ceil(edge_count / maxdeg)), edge_count + 1):
            meet_cap = math.floor(share_cap * cand + 1e-9)
            if cand + (maxdeg - 1) * meet_cap >= edge_count and cand * maxdeg >= edge_count:
                width = cand
                break
        if width is None or len(nodes) + width + finales > cap:
            break
        children = [new() for _ in range(width)]
        load = {child: 0 for child in children}
        for parent in frontier:
            chosen = []
            for child in sorted(children, key=lambda item: (load[item], item)):
                if load[child] >= maxdeg or child in chosen:
                    continue
                chosen.append(child)
                if len(chosen) == 2:
                    break
            if len(chosen) < 2:
                raise SystemExit("рідка збірка не зшила шар")
            for child in chosen:
                link(parent, child)
                load[child] += 1
        if any(load[child] == 0 for child in children):
            raise SystemExit("рідка збірка лишила недосяжний вузол")
        frontier = children
        depth += 1
    fins = [new(True) for _ in range(finales)]
    for index, parent in enumerate(frontier):
        first = fins[index % finales]
        second = fins[(index + 3) % finales]
        if first == second:
            second = fins[(index + 1) % finales]
        link(parent, first)
        link(parent, second)
    return nodes, finale, outs, ins, depth


def measure(nodes, finale, outs, ins):
    meetings = sum(1 for node in nodes if node != "001" and len(ins[node]) > 1)
    depth = {"001": 0}
    queue = deque(["001"])
    while queue:
        cur = queue.popleft()
        for dest in outs[cur]:
            if dest not in depth:
                depth[dest] = depth[cur] + 1
                queue.append(dest)
    finale_depths = sorted(depth[node] for node in finale)
    return {
        "nodes": len(nodes),
        "meetings": meetings,
        "share": meetings / (len(nodes) - 1),
        "median": finale_depths[len(finale_depths) // 2],
    }


def main():
    nodes, meetings, share = meeting_share(STAGE1B)
    if nodes != 606 or meetings != 575 or share < 0.95:
        raise SystemExit(f"частка stage1b змінилася: {nodes} {meetings} {share}")
    if 2 ** 10 - 1 <= 810:
        raise SystemExit("дерево глибини 9 уже вміщується в 810")

    sparse = measure(*build(0.25, 3)[:4])
    if sparse["nodes"] > 810 or sparse["median"] >= 36:
        raise SystemExit(f"рідка збірка несподівано дійшла до вікна медіани: {sparse}")
    if sparse["median"] != 15 or sparse["nodes"] != 678:
        raise SystemExit(f"рідка збірка змінила вимір: {sparse}")

    deep = measure(*build(0.49, 3)[:4])
    if deep["nodes"] > 810 or deep["median"] < 36 or deep["share"] < 0.90:
        raise SystemExit(f"глибока збірка змінила вимір: {deep}")

    blob = TREE.read_bytes()
    tree_hash = __import__("hashlib").sha1(b"blob %d\0" % len(blob) + blob).hexdigest()
    if tree_hash != "7ff2ff28dd0611405def22b93ea35feaaffa0099":
        raise SystemExit("three-branches.json змінено")

    print(
        "PASS: рідка межа етапу 1; "
        f"stage1b зустрічей {meetings}, частка {share:.3f}; "
        f"рідка збірка вузлів {sparse['nodes']}, медіана {sparse['median']}, частка {sparse['share']:.3f}; "
        f"глибока збірка медіана {deep['median']}, частка {deep['share']:.3f}; "
        "дерево без зустрічей не дає глибини 9 у межах 810."
    )


if __name__ == "__main__":
    main()
