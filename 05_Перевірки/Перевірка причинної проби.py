#!/usr/bin/env python3
"""Check the causal trial of segment A and measure it against the skeleton's segment A."""
import json
import re
from collections import Counter, defaultdict, deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TRIAL = ROOT / "07_Пропозиції" / "causal-trial-a.json"
SKELETON = ROOT / "07_Пропозиції" / "skeleton.json"
REPORT = ROOT / "07_Пропозиції" / "causal-trial-a.md"
FORK = ("OREST", "PLATE")


def need(ok, text):
    if not ok:
        raise SystemExit(text)


def event(edge):
    return edge.get("lose") or edge["gain"], "lose" in edge


def walk_order(start, outs):
    degree = Counter(e["to"] for edges in outs.values() for e in edges)
    need(not degree[start], "у початок ведуть ребра")
    queue, order = deque([start]), []
    while queue:
        cur = queue.popleft()
        order.append(cur)
        for edge in outs.get(cur, []):
            degree[edge["to"]] -= 1
            if not degree[edge["to"]]:
                queue.append(edge["to"])
    need(not any(degree.values()), "цикл або недосяжні вузли")
    return order


def measure(start, outs, causes):
    order = walk_order(start, outs)
    inner = [i for i in order if i in outs]
    ends = [i for i in order if i not in outs]
    is_fork = {i: any("gain" in e and "lose" in e for e in outs[i]) for i in inner}
    ins = Counter(e["to"] for i in inner for e in outs[i])

    # Every history of a node: what was gained, what was lost and in which wording.
    past = defaultdict(set)
    past[start] = {(frozenset(), frozenset())}
    chance = defaultdict(float)
    chance[start] = 1.0
    before = defaultdict(lambda: defaultdict(float))
    choices = repeats = early = small_events = chained = linked = 0.0
    kinds = Counter()
    for i in inner:
        pair = outs[i]
        need(len(pair) == 2 and pair[0]["text"] != pair[1]["text"], f"не два різні виходи {i}")
        need(pair[0]["to"] != pair[1]["to"] or is_fork[i], f"обидва виходи в один вузол {i}")
        choices += chance[i]
        held = {g - {f for f, _ in l} for g, l in past[i]}
        need(len(held) == 1, f"різний залишок на зустрічі {i}")
        held = next(iter(held))
        if is_fork[i]:
            need(len(held) == 1, f"розвилка з кількома дрібними фактами {i}")
            for edge in pair:
                need(edge["lose"] in held and edge["gain"] in FORK, f"хибна розвилка {i}")
                chance[edge["to"]] += chance[i] / 2
            continue
        need(event(pair[0])[0] != event(pair[1])[0], f"та сама подія двічі {i}")
        for edge, other in (pair, pair[::-1]):
            need(("gain" in edge) != ("lose" in edge), f"не один факт {i}")
            fact, losing = event(edge)
            need((fact in held) == losing, f"неможлива подія {i}")
            step = chance[i] / 2
            small_events += step
            target = edge["to"]
            chance[target] += step
            if not is_fork[target] and event(other) in map(event, outs[target]):
                repeats += step
            wanted = set(causes[fact][losing])
            bad = 0
            for gained, lost in past[i]:
                gone = {f for f, _ in lost}
                need(losing or fact not in gone, f"повторне здобуття {i}")
                bad += bool(wanted) and not wanted & gained
                past[target].add((gained, lost | {(fact, edge["text"])}) if losing else (gained | {fact}, lost))
            early += step * bool(bad)
            if i != start:
                linked += step
                same = sum(v for f, v in before[i].items() if f in wanted or (losing and f == fact))
                chained += step * same / chance[i]
            before[target][fact] += step
    for i in inner:
        if is_fork[i]:
            continue
        for edge in outs[i]:
            fact, losing = event(edge)
            target = edge["to"]
            if not losing:
                need(not is_fork[target] and all(event(e) != (fact, True) for e in outs[target]) or is_fork[target],
                     f"миттєве скасування {i}")
                kinds["здобуто"] += chance[i] / 2
            elif ins[target] == 1 or all((fact, edge["text"]) in lost for _, lost in past[target]):
                kinds["втрачено, абзац може назвати"] += chance[i] / 2
            elif all(fact in {f for f, _ in lost} for _, lost in past[target]):
                kinds["втрачено по-різному"] += chance[i] / 2
            else:
                kinds["втрачено, інші не знають"] += chance[i] / 2

    # Rejected events that come back at any distance, not only in the next node.
    turned = defaultdict(lambda: defaultdict(float))
    turned[start][frozenset()] = 1.0
    again = small_choices = 0.0
    for i in inner:
        if is_fork[i]:
            continue
        shown = list(map(event, outs[i]))
        for old, weight in turned[i].items():
            small_choices += weight
            again += weight * bool(old & set(shown))
            for k in (0, 1):
                turned[outs[i][k]["to"]][(old | {shown[1 - k]}) - {shown[k]}] += weight / 2

    low, high, run = {}, {}, {}
    offers, streak = defaultdict(int), defaultdict(int)
    events = {event(e) for i in inner if not is_fork[i] for e in outs[i]}
    for i in reversed(order):
        if i in ends:
            low[i] = high[i] = run[i] = 0
            continue
        nxt = [e["to"] for e in outs[i]]
        low[i], high[i] = 1 + min(low[n] for n in nxt), 1 + max(high[n] for n in nxt)
        run[i] = 1 + max(run[n] for n in nxt) if all(e["weight"] == "дрібний" for e in outs[i]) else 0
        shown = set() if is_fork[i] else set(map(event, outs[i]))
        for ev in events:
            offers[i, ev] = (ev in shown) + max(offers[n, ev] for n in nxt)
            streak[i, ev] = 1 + max(streak[n, ev] for n in nxt) if ev in shown else 0
    return {
        "вузлів": len(inner),
        "частка негайного повтору": round(repeats / choices, 3),
        "відкинуте вертається колись": round(again / small_choices, 3),
        "найбільше пропозицій однієї події": max(offers[start, ev] for ev in events),
        "найбільше поспіль": max(streak.values()),
        "довжина": f"{low[start]}–{high[start]}",
        "середня довжина": round(choices, 2),
        "різних подій": len({f for f, _ in events}),
        "смуга дрібних": max(run.values()),
        "подій без причини": round(early / small_events, 3),
        "спричинено щойно пережитим": round(chained / linked, 3),
        "мовчить, інші не знають": round(kinds["втрачено, інші не знають"] / choices, 3),
        "мовчить, утрачено по-різному": round(kinds["втрачено по-різному"] / choices, 3),
    }


def main():
    trial = json.loads(TRIAL.read_text(encoding="utf-8"))
    causes = {c["fact"]: (c["gain_after"], c["lose_after"]) for c in trial["causes"]}
    outs = defaultdict(list)
    for edge in trial["edges"]:
        outs[edge["from"]].append(edge)
    need({n["id"] for n in trial["nodes"]} == set(outs), "вузли й ребра не збігаються")
    after = measure(trial["start"], dict(outs), causes)

    skeleton = json.loads(SKELETON.read_text(encoding="utf-8"))
    inside = {n["id"] for n in skeleton["nodes"] if n.get("segment") == "A"}
    outs = defaultdict(list)
    for edge in skeleton["edges"]:
        if edge["from"] in inside:
            outs[edge["from"]].append(edge)
    now = measure("001", dict(outs), causes)
    known = {e["text"] for es in outs.values() for e in es}
    need({e["text"] for e in trial["edges"]} <= known, "проба вживає подію, якої немає в каркасі")
    need(after["подій без причини"] == 0, "подія раніше за причину")
    need(after["смуга дрібних"] <= 3, "довга смуга дрібних виборів")

    report = REPORT.read_text(encoding="utf-8") if REPORT.exists() else ""
    for key in now:
        print(f"{key}: {now[key]} -> {after[key]}")
        cells = [str(v).replace(".", ",") for v in (now[key], after[key])]
        need(not report or re.search(rf"\| {re.escape(key)} \| {cells[0]} \| {cells[1]} \|", report, re.I), f"опис розходиться: {key}")
    print("OK проба причинного порядку на A")


if __name__ == "__main__":
    main()
