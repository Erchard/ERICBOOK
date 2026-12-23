#!/usr/bin/env python3
"""Measure why stage 2 cannot label the accepted stage-1 graph.

Each edge must change exactly one fact, both exits of a node must reach
different remainders, a meeting is allowed only on one remainder, and an
instant cancellation is forbidden. Under those rules a shared-parent diamond
has only one legal meeting remainder and two meeting children.
"""
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PATH = ROOT / "07_Пропозиції" / "topology-stage1.json"
TREE = ROOT / "07_Пропозиції" / "three-branches.json"
MIXED = ROOT / "07_Пропозиції" / "topology-810.json"


def diamonds(outs, ins):
    groups = defaultdict(list)
    for node_id, children in outs.items():
        if len(children) == 2:
            groups[tuple(sorted(children))].append(node_id)
    found = []
    for targets, middles in groups.items():
        if len(middles) != 2:
            continue
        shared = set(ins[middles[0]]) & set(ins[middles[1]])
        if shared:
            found.append((tuple(sorted(shared)), tuple(sorted(middles)), targets))
    return sorted(found)


def main():
    data = json.loads(PATH.read_text(encoding="utf-8"))
    if "facts" in data:
        raise SystemExit("на topology-stage1 з’явилися факти")
    for edge in data["edges"]:
        if set(edge) - {"from", "to"}:
            raise SystemExit(f"ребро етапу 1 уже не є чистим переходом {edge}")
    mixed = json.loads(MIXED.read_text(encoding="utf-8"))
    if mixed.get("proposal") == "topology-stage1":
        raise SystemExit("змішаний файл підставлено замість етапу 1")

    outs = defaultdict(list)
    ins = defaultdict(list)
    nodes = {node["id"]: node for node in data["nodes"]}
    for edge in data["edges"]:
        outs[edge["from"]].append(edge["to"])
        ins[edge["to"]].append(edge["from"])

    found = diamonds(outs, ins)
    if len(found) != 14:
        raise SystemExit(f"число ромбів змінилося: {len(found)}")

    for parents, middles, targets in found:
        parent = parents[0]
        left, right = middles
        if parent not in ins[left] or parent not in ins[right]:
            raise SystemExit(f"ромб без спільного батька {middles}")
        if sorted(outs[left]) != list(targets) or sorted(outs[right]) != list(targets):
            raise SystemExit(f"ромб без спільних двох виходів {middles}")
        if nodes[left]["finale"] or nodes[right]["finale"]:
            raise SystemExit(f"ромб закінчується фіналом {middles}")
        if targets[0] == targets[1]:
            raise SystemExit(f"ромб має один вихід {middles}")

    blob = TREE.read_bytes()
    tree_hash = __import__("hashlib").sha1(b"blob %d\0" % len(blob) + blob).hexdigest()
    if tree_hash != "7ff2ff28dd0611405def22b93ea35feaaffa0099":
        raise SystemExit("three-branches.json змінено")

    print(
        "PASS: межа етапу 2; ромбів зі спільним батьком і двома спільними виходами 14; "
        "за одним фактом на ребро, однаковим залишком зустрічі й забороною миттєвого "
        "скасування кожен такий ромб має лише один дозволений залишок зустрічі і два "
        "вузли зустрічі; фактів на topology-stage1 немає."
    )


if __name__ == "__main__":
    main()
