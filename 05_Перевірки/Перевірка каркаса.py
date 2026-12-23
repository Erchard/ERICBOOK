#!/usr/bin/env python3
"""Check every DEC-056/057 rule on the skeleton without using its generator."""
import hashlib
import json
import re
from collections import Counter, defaultdict, deque
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "07_Пропозиції" / "skeleton.json"
TREE = ROOT / "07_Пропозиції" / "three-branches.json"
TREE_BLOB = "7ff2ff28dd0611405def22b93ea35feaaffa0099"
BANNED = re.compile(r"(?<![а-яіїєґ])(ліхтар|ключ|слід|варт(?:а|у|и|і|ою|ової)(?![а-яіїєґ])|човен|човн)", re.I)
SMALL_RUN = 3


def need(ok, text):
    if not ok:
        raise SystemExit(text)


def main():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    nodes = {n["id"]: n for n in data["nodes"]}
    facts = {f["id"]: f for f in data["facts"]}
    segments = {s["id"]: s for s in data["segments"]}
    need(len(nodes) == len(data["nodes"]) and len(facts) == len(data["facts"]), "дублікати")
    need(data["start"] == "001" and "001" in nodes, "немає кореня 001")
    need(all(re.fullmatch(r"\d{3}", i) and 1 <= int(i) <= 810 for i in nodes), "номер поза 001–810")

    outs, ins = defaultdict(list), defaultdict(list)
    for edge in data["edges"]:
        need(edge["from"] in nodes and edge["to"] in nodes, "ребро поза каркасом")
        need(abs(int(edge["from"]) - int(edge["to"])) > 1, f"сусідні номери {edge['from']}")
        outs[edge["from"]].append(edge)
        ins[edge["to"]].append(edge)
    finales = [i for i, n in nodes.items() if n.get("finale")]
    need(12 <= len(finales) <= 14, f"фіналів {len(finales)}")
    need(not ins["001"], "у корінь ведуть ребра")
    for i in nodes:
        if i in finales:
            need(not outs[i], f"фінал має вихід {i}")
            continue
        need(len(outs[i]) == 2, f"не два виходи {i}")
        a, b = outs[i]
        need(a["to"] != b["to"] and a["text"] != b["text"], f"однакові виходи {i}")
        need((a.get("gain"), a.get("lose")) != (b.get("gain"), b.get("lose")), f"однаковий факт {i}")

    # Topological order doubles as the cycle and reachability check.
    degree, queue, order = {i: len(ins[i]) for i in nodes}, deque(["001"]), []
    while queue:
        cur = queue.popleft()
        order.append(cur)
        for edge in outs[cur]:
            degree[edge["to"]] -= 1
            if not degree[edge["to"]]:
                queue.append(edge["to"])
    need(len(order) == len(nodes), "цикл або недосяжні вузли")

    held, ever_lost = {"001": frozenset()}, {"001": frozenset()}
    doubles, used = 0, defaultdict(set)
    for i in order:
        fresh = {e["gain"] for e in ins[i] if "gain" in e}
        for edge in outs[i]:
            gain, lose = edge.get("gain"), edge.get("lose")
            need(gain or lose, f"ребро без факту {i}")
            state, lost = set(held[i]), set(ever_lost[i])
            for fact in (gain, lose):
                if fact and facts[fact]["kind"] == "small":
                    need(facts[fact]["segment"] == nodes[i]["segment"], f"чужа подія {i}")
                    used[nodes[i]["segment"]].add(fact)
            if gain and lose:
                doubles += 1
                need(facts[lose]["kind"] == "small" and facts[gain]["kind"] != "small", f"хибна подвійна подія {i}")
                need(gain in segments[nodes[i]["segment"]]["fork"], f"подвійна подія поза розвилкою {i}")
            elif gain:
                need(facts[gain]["kind"] == "small", f"сталий факт поза розвилкою {i}")
            if lose:
                need(lose in state, f"втрата відсутнього {i}")
                need(lose not in fresh, f"миттєве скасування {i}")
                state.discard(lose)
                lost.add(lose)
            if gain:
                need(gain not in held[i] and gain not in ever_lost[i], f"повторне здобуття {i}")
                state.add(gain)
            to = edge["to"]
            need(held.setdefault(to, frozenset(state)) == frozenset(state), f"різний залишок у зустрічі {to}")
            ever_lost[to] = ever_lost.get(to, frozenset()) | lost

    for name, seg in segments.items():
        inside = [i for i, n in nodes.items() if n.get("segment") == name]
        need(len(inside) == seg["nodes"], f"вузли відрізка {name}")
        need(len(used[name]) == seg["distinct_events"], f"події відрізка {name}")
        need(all(facts[f]["kind"] != "small" for f in held[seg["entry"]]), f"дрібні факти на вході {name}")
        doors = {i for i in inside for e in ins[i] if nodes[e["from"]]["segment"] != name}
        need(doors <= {seg["entry"]}, f"обхідний вхід {name}")

    def sources(i):
        return {nodes[e["from"]]["segment"] for e in ins[i]}

    between = [i for i in nodes if len(sources(i)) > 1]
    within = [i for i in nodes if len(ins[i]) > 1 and i not in between]
    need(1 <= len(between) <= 5, f"зустрічей між історіями {len(between)}")
    extra = sum(len(ins[i]) - 1 for i in nodes if i != "001")
    need(extra == len(nodes) - 2 * len(finales) + 1, "зайві входи не збіглися з N-2F+1")

    run, top = {}, 0
    for i in order:
        if i in finales:
            continue
        weighty = any(e["weight"] == "вагомий" for e in outs[i])
        need((nodes[i]["weight"] == "вагомий") == weighty, f"вага вузла {i}")
        before = max((run[e["from"]] for e in ins[i]), default=0)
        run[i] = 0 if weighty else before + 1
        top = max(top, run[i])
    need(top <= SMALL_RUN, f"смуга дрібних виборів {top}")

    # Reader choosing at random: probability, expected length, shortest and longest path per node.
    prob, steps = defaultdict(float), defaultdict(float)
    low, high = {"001": 0}, {"001": 0}
    prob["001"] = 1.0
    for i in order:
        for edge in outs[i]:
            to = edge["to"]
            prob[to] += prob[i] / 2
            steps[to] += (steps[i] + prob[i]) / 2
            low[to] = min(low.get(to, 999), low[i] + 1)
            high[to] = max(high.get(to, 0), high[i] + 1)
    means = {i: steps[i] / prob[i] for i in finales}
    mid = median(means.values())
    need(36 <= mid <= 44, f"медіана шляху {mid:.1f}")

    texts = [e["text"] for e in data["edges"]] + [f["name"] for f in data["facts"]]
    need(not [t for t in texts if BANNED.search(t)], "повернуто заборонений факт")
    love = [n for n in data["nodes"] if "erotic_scene" in n]
    need(len(love) == 1 and "LOVE" in held[love[0]["id"]] and love[0]["id"] not in finales, "позначка сцени кохання")
    need(all(p["age"] >= 21 for p in love[0]["erotic_scene"]["participants"]), "вік учасників")
    for turn in ("LOVE", "BETRAY", "ISARA"):
        after = [s for s in segments.values() if turn in held[s["entry"]]]
        need(after, f"після повороту {turn} немає наступних кроків")
    blob = TREE.read_bytes()
    need(hashlib.sha1(b"blob %d\0" % len(blob) + blob).hexdigest() == TREE_BLOB, "three-branches.json змінено")

    twins = sum(v - 1 for v in Counter(held.values()).values())
    print(
        f"PASS: каркас; N {len(nodes)}, F {len(finales)}, ребер {len(data['edges'])}, відрізків {len(segments)}; "
        f"медіана шляху {mid:.1f}, межі {min(low[i] for i in finales)}–{max(high[i] for i in finales)}; "
        f"зустрічей усередині історій {len(within)}, між історіями {len(between)} ({', '.join(between)}); "
        f"подвійних подій {doubles}; найдовша смуга дрібних виборів {top}; вузлів-двійників за залишком {twins}."
    )
    for i in sorted(finales, key=lambda i: nodes[i]["finale"]):
        print(f"  {nodes[i]['finale']} {i}: {low[i]}–{high[i]}, у середньому {means[i]:.1f}, частка {prob[i]:.3f}")


if __name__ == "__main__":
    main()
