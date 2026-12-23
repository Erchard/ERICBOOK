#!/usr/bin/env python3
"""Replay remaining-set events on topology-810 and check meetings."""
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
    if data.get("start") != "001" or "001" not in nodes:
        raise SystemExit("немає кореня 001")
    if len(data["edges"]) == 0:
        raise SystemExit("немає ребер")
    for node_id in nodes:
        number = int(node_id)
        if number < 1 or number > 810 or f"{number:03d}" != node_id:
            raise SystemExit(f"номер поза межею {node_id}")
    for edge in data["edges"]:
        fact = edge.get("fact")
        if not fact or not fact.get("id") or not fact.get("label") or not fact.get("kind"):
            raise SystemExit(f"ребро без одного факту {edge.get('from')}->{edge.get('to')}")
        if fact["id"] not in data["facts"]:
            raise SystemExit(f"невідомий факт {fact['id']}")
        if fact["kind"] != data["facts"][fact["id"]]["kind"]:
            raise SystemExit(f"рід факту не збігся {fact['id']}")
        if fact["change"] not in {"здобуто", "втрачено"}:
            raise SystemExit(f"невідома зміна {edge.get('from')}->{edge.get('to')}")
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

    instant = 0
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
        lasts = [
            (edge["fact"]["id"], 1 if edge["fact"]["change"] == "здобуто" else -1)
            for edge in ins[nid]
        ]
        for edge in edges_out:
            delta = 1 if edge["fact"]["change"] == "здобуто" else -1
            for fact_id, previous in lasts:
                if edge["fact"]["id"] == fact_id and delta == -previous:
                    instant += 1
    if instant:
        raise SystemExit(f"миттєві скасування {instant}")

    finales = sorted(nid for nid, node in nodes.items() if node["finale"])
    breaks = [nid for nid, node in nodes.items() if node.get("break")]
    roles = defaultdict(list)
    for edge in data["edges"]:
        role = edge["fact"].get("role")
        if role:
            roles[role].append(edge)
    if not (10 <= len(finales) <= 20):
        raise SystemExit("число фіналів поза межею")
    if len(breaks) != 1 or not nodes[breaks[0]]["finale"]:
        raise SystemExit(f"обрив має бути один фінал {breaks}")
    if len(roles["романтика"]) != 1 or len(roles["зрада"]) != 1 or len(roles["спокута"]) != 1:
        raise SystemExit(f"немає підготовлених ролей { {key: len(value) for key, value in roles.items()} }")

    romance = roles["романтика"][0]
    betrayal = roles["зрада"][0]
    redemption = roles["спокута"][0]
    if "TRUST" not in state[romance["from"]] or romance["fact"]["id"] != "ROM":
        raise SystemExit("романтика без попередньої довіри")
    if "LOSS" not in state[betrayal["from"]] or betrayal["fact"]["id"] != "PACT":
        raise SystemExit("зрада без особистої втрати")
    if "PACT" not in state[redemption["from"]] or "LOSS" not in state[redemption["from"]]:
        raise SystemExit("спокута без угоди або втрати")
    if redemption["fact"]["id"] != "PACT" or redemption["fact"]["change"] != "втрачено":
        raise SystemExit("спокута не розриває угоду")
    if any(edge["fact"]["id"] == "PACT" and edge["fact"]["change"] == "здобуто" for edge in ins[redemption["from"]]):
        raise SystemExit("спокута стоїть одразу після укладення угоди")
    if len(data["nodes"]) > 810 or len(nodes) != len(data["nodes"]):
        raise SystemExit("порушено межу номерів")

    depth = {"001": 0}
    queue = deque(["001"])
    while queue:
        cur = queue.popleft()
        for edge in outs[cur]:
            if edge["to"] not in depth:
                depth[edge["to"]] = depth[cur] + 1
                queue.append(edge["to"])
    finale_depths = sorted(depth[nid] for nid in finales)
    median = finale_depths[len(finale_depths) // 2]
    if not (36 <= median <= 44):
        raise SystemExit(f"медіана шляху не близько 40: {median}")

    reach = {}

    def finales_of(nid):
        if nid in reach:
            return reach[nid]
        if nodes[nid]["finale"]:
            reach[nid] = {nid}
            return reach[nid]
        found = set()
        for edge in outs[nid]:
            found |= finales_of(edge["to"])
        reach[nid] = found
        return found

    root_children = [edge["to"] for edge in outs["001"]]
    if len(root_children) != 2:
        raise SystemExit("корінь без двох виходів")
    if any(len(finales_of(child)) == len(finales) for child in root_children):
        raise SystemExit("спільна труба від першого вибору")
    if any(len(finales_of(nid)) == len(finales) for nid, dist in depth.items() if dist == 5):
        raise SystemExit("спільна труба на глибині 5")

    print(
        "PASS: факти топології; "
        f"вузлів {len(nodes)}, ребер {len(data['edges'])}, фіналів {len(finales)}, "
        f"фактів {len(data['facts'])}, станів {len(set(state.values()))}, "
        f"позначених ребер {len(data['edges'])}, зустрічей {meetings}, "
        f"миттєвих скасувань 0, обрив {breaks[0]}."
    )


if __name__ == "__main__":
    main()
