#!/usr/bin/env python3
"""Verify the DEC-056 step 1 result: length bound, strict segment, segment with exchange on the fork edge."""
import json
from functools import lru_cache
from itertools import combinations_with_replacement
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "07_Пропозиції" / "segment-proof.json"


def need(ok, text):
    if not ok:
        raise SystemExit(text)


def longest_play(types, exits):
    """Longest play over all winning strategies; None when no two-exit network exists.

    types[x] is a bitmask of exits whose remainder contains fact x. Status: 0 never held, 1 held, 2 lost.
    """
    size = len(types)

    @lru_cache(None)
    def best(status, fresh):
        if any(all((status[x] == 1) == bool(types[x] >> e & 1) for x in range(size)) for e in range(exits)):
            return 0
        found = []
        for x in range(size):
            if status[x] == 2 or x == fresh:
                continue
            gained = status[x] == 0
            after = best(status[:x] + (status[x] + 1,) + status[x + 1:], x if gained else -1)
            if after is not None:
                found.append(after)
        return 1 + max(found) if len(found) >= 2 else None

    return best((0,) * size, -1)


def exhaustive(exits, sizes):
    top = 0
    for size in sizes:
        for types in combinations_with_replacement(range(2 ** exits), size):
            columns = {tuple(t >> e & 1 for t in types) for e in range(exits)}
            if len(columns) == exits:
                top = max(top, longest_play(types, exits) or 0)
    return top


def inspect(segment, exchange_allowed):
    nodes, exits = set(segment["nodes"]), set(segment["exits"])
    outs = {n: [] for n in nodes}
    for edge in segment["edges"]:
        outs[edge["from"]].append(edge)
    exchanges = 0
    for node in nodes:
        if node in exits:
            need(not outs[node], f"вихід відрізка має ребра: {node}")
            continue
        pair = outs[node]
        need(len(pair) == 2 and pair[0]["to"] != pair[1]["to"], f"не два різні виходи: {node}")
        labels = [(e.get("gain"), e.get("lose")) for e in pair]
        need(labels[0] != labels[1], f"однакові дії: {node}")
        for edge in pair:
            both = "gain" in edge and "lose" in edge
            exchanges += both
            need("gain" in edge or "lose" in edge, "ребро без факту")
            need(not both or (exchange_allowed and edge["to"] in exits), "обмін поза великою розвилкою")

    held, lengths, seen = {}, [], set()

    def walk(node, state, lost, fresh, steps, chance):
        # Every history is replayed, so regain and cancellation are checked on all of them.
        seen.add(node)
        need(held.setdefault(node, state) == state, f"різні залишки в зустрічі {node}")
        if node in exits:
            lengths.append((steps, chance))
            return
        for edge in outs[node]:
            gain, lose = edge.get("gain"), edge.get("lose")
            now, gone = set(state), set(lost)
            if lose:
                need(lose in now, f"втрата відсутнього {node}")
                need(lose != fresh, f"миттєве скасування {node}")
                now.remove(lose)
                gone.add(lose)
            if gain:
                need(gain not in now and gain not in gone, f"повторне здобуття {node}")
                now.add(gain)
            walk(edge["to"], frozenset(now), frozenset(gone), gain, steps + 1, chance / 2)

    walk(segment["entry"], frozenset(), frozenset(), None, 0, 1.0)
    need(seen == nodes, "недосяжні вузли")

    def reach(node):
        return {node} if node in exits else set().union(*(reach(e["to"]) for e in outs[node]))

    def far(node):
        return 0 if node in exits else 1 + max(far(e["to"]) for e in outs[node])

    if not exchange_allowed:
        for node in nodes:
            ends = [held[e] for e in reach(node)]
            open_facts = set().union(*ends) - frozenset.intersection(*ends)
            need(len(open_facts) <= 2 * (len(ends) - 1), f"лему про факти порушено {node}")
            need(far(node) <= 3 * (len(ends) - 1), f"межу довжини порушено {node}")
    low, high = min(s for s, _ in lengths), max(s for s, _ in lengths)
    mean = sum(s * p for s, p in lengths)
    return len(nodes) - len(exits), low, high, mean, exchanges


def main():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    two, three = exhaustive(2, range(2, 6)), exhaustive(3, range(2, 6))
    four = longest_play((1, 2, 4, 9, 11, 14), 4)
    need((two, three, four) == (1, 6, 9), f"перебір дав {two}, {three}, {four}")

    strict = inspect(data["strict_four_exits"], False)
    fork = inspect(data["with_exchange_two_exits"], True)
    need(strict[0] == 28 and strict[1:3] == (7, 9), f"суворий відрізок {strict}")
    need(fork[0] == 29 and fork[1:3] == (8, 10), f"відрізок з обміном {fork}")
    # A tree of two-exit segments: F finales need F-1 segments.
    cost = {f: fork[0] * (f - 1) + f for f in (10, 12, 16, 20)}
    need(all(v <= 810 for v in cost.values()), "каркас не вміщується в 810")
    print(
        f"PASS: межа 3(k-1); перебір k=2: {two}, k=3: {three}, k=4: {four}; "
        f"суворо 4 виходи, {strict[0]} вузлів, {strict[1]}–{strict[2]} кроків; "
        f"з обміном на розвилці 2 виходи, {fork[0]} вузлів, {fork[1]}–{fork[2]} кроків, середній {fork[3]:.2f}, "
        f"ребер обміну {fork[4]}; вузлів за F: {cost}."
    )


if __name__ == "__main__":
    main()
