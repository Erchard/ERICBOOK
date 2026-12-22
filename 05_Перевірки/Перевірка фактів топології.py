#!/usr/bin/env python3
"""Replay remaining-set facts on topology-810 and check meetings."""
import json
from collections import defaultdict, deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PATH = ROOT / "07_Пропозиції" / "topology-810.json"


def apply_fact(state, fact):
    token = fact["id"]
    nxt = set(state)
    if fact["change"] == "здобуто":
        if token in nxt:
            raise SystemExit(f"здобуття вже наявного факту {token}")
        nxt.add(token)
    elif fact["change"] == "втрачено":
        if token not in nxt:
            raise SystemExit(f"втрата відсутнього факту {token}")
        nxt.remove(token)
    else:
        raise SystemExit("невідома зміна факту")
    return frozenset(nxt)


def main():
    data = json.loads(PATH.read_text(encoding="utf-8"))
    nodes = {node["id"]: node for node in data["nodes"]}
    outs = defaultdict(list)
    ins = defaultdict(list)
    if len(data["edges"]) == 0:
        raise SystemExit("немає ребер")
    for edge in data["edges"]:
        fact = edge.get("fact")
        if not fact or not fact.get("id") or not fact.get("label") or not fact.get("kind"):
            raise SystemExit(f"ребро без одного факту {edge.get('from')}->{edge.get('to')}")
        if fact["id"] not in data["facts"]:
            raise SystemExit(f"невідомий факт {fact['id']}")
        outs[edge["from"]].append(edge)
        ins[edge["to"]].append(edge)

    state = {"001": frozenset()}
    queue = deque(["001"])
    seen = {"001"}
    meetings = 0
    while queue:
        cur = queue.popleft()
        for edge in outs[cur]:
            nxt = apply_fact(state[cur], edge["fact"])
            dest = edge["to"]
            if dest not in state:
                state[dest] = nxt
            elif state[dest] != nxt:
                raise SystemExit(f"зустріч із різним залишком {dest}")
            else:
                meetings += 1
            if dest not in seen:
                seen.add(dest)
                queue.append(dest)
    if len(seen) != len(nodes):
        raise SystemExit("є недосяжні вузли")

    for dest, edges_in in ins.items():
        landed = {apply_fact(state[edge["from"]], edge["fact"]) for edge in edges_in}
        if landed != {state[dest]}:
            raise SystemExit(f"входи не зійшлися {dest}")

    for nid, edges_out in outs.items():
        if nodes[nid]["finale"]:
            if edges_out:
                raise SystemExit(f"фінал має вихід {nid}")
            continue
        if len(edges_out) != 2:
            raise SystemExit(f"внутрішній вузол без двох виходів {nid}")
        left = apply_fact(state[nid], edges_out[0]["fact"])
        right = apply_fact(state[nid], edges_out[1]["fact"])
        if left == right:
            raise SystemExit(f"два виходи дали той самий залишок {nid}")

    finales = sorted(nid for nid, node in nodes.items() if node["finale"])
    breaks = [nid for nid, node in nodes.items() if node.get("break")]
    roles = defaultdict(int)
    for edge in data["edges"]:
        role = edge["fact"].get("role")
        if role:
            roles[role] += 1
    if not (10 <= len(finales) <= 20):
        raise SystemExit("число фіналів поза межею")
    if breaks != ["270"]:
        raise SystemExit(f"обрив має бути один {breaks}")
    if roles["романтика"] != 1 or roles["зрада"] != 1 or roles["спокута"] != 1:
        raise SystemExit(f"немає підготовлених ролей {dict(roles)}")
    if len(data["nodes"]) > 810 or data["start"] != "001":
        raise SystemExit("порушено корінь або межу номерів")

    print(
        "PASS: факти топології; "
        f"вузлів {len(nodes)}, ребер {len(data['edges'])}, фіналів {len(finales)}, "
        f"позначених ребер {len(data['edges'])}, зустрічей {meetings}, обрив 270."
    )


if __name__ == "__main__":
    main()
