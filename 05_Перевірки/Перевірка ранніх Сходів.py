"""Author-side regression of FAM-03, 8.4а.2а (Python 3, standard library).
Checks structural traceability, dated knowledge, movement and custody; does
not test literary quality, magic, full-route lengths, or END reachability.
"""
import json
import re
from collections import Counter
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
def read(p):
    return json.loads((ROOT/p).read_text(encoding="utf-8-sig"))
d=read("03_Граф/Підграф ранніх Сходів.json")
f=read("03_Граф/Передумови Сходів.json")
o=read("03_Граф/Підграф зав'язки.json")
canon=read("01_Канон/Факти.json")
count=0
def check(condition, label):
    global count
    count+=1
    if not condition: raise AssertionError(label)
def unique(seq, label):
    check(len(seq)==len(set(seq)),label)
def site(x):
    return "LOC-09" if x in ("ST-O","ST-W") else x
sources={x["id"]:x for x in f["entries"] if x["kind"]=="early"}
source_exits={x["id"]:x for x in o["exits"] if x["port"]=="IN-03"}
source_manifest={x["exit"]:x for x in o["exit_manifest"] if x["port"]=="IN-03"}
entry_ids={"EX-005","EX-011","EX-014","EX-018"}
check(set(sources)==set(source_exits)==set(source_manifest)==entry_ids,"four exact sources")
check(d["status"]=="candidate_partial_macrograph" and d["canon_facts_at_build"]==61,"scope")
check(len(canon["facts"])==61,"canon count at current package")
for cid in ["MAG-011","MAG-012"]:
    check(any(x["id"]==cid and x["status"]=="approved" for x in canon["facts"]),cid)
nodes={x["id"]:x for x in d["nodes"]}
exits={x["id"]:x for x in d["exits"]}
edges={x["id"]:x for x in d["edges"]}
man={x["route"]:x for x in d["route_manifest"]}
check(len(d["entries"])==4 and len(nodes)==len(d["nodes"])==12 and len(edges)==len(d["edges"])==24 and len(exits)==len(d["exits"])==16,"graph counts")
check(len(man)==len(d["route_manifest"])==16,"manifest cardinality")
check(len(nodes|exits)==28,"node and outcome IDs disjoint")
check(set(man)==set(exits),"all manifests")
byfrom={k:[] for k in nodes}
for edge in edges.values():
    check(edge["source"] in nodes and edge["target"] in (nodes|exits),edge["id"]+" references")
    check(bool(edge["label"] and edge["action"]),edge["id"]+" meaningful action present")
    check(edge["terminal"] is False,edge["id"]+" not terminal")
    byfrom[edge["source"]].append(edge)
for k,v in byfrom.items():
    check(len(v)==2,k+" two choices")
    unique([x["label"] for x in v],k+" distinct labels")
    unique([x["target"] for x in v],k+" distinct successors")
indeg=Counter(e["target"] for e in edges.values())
roots={x["root"] for x in d["entries"]}
check(all(indeg[k]==(0 if k in roots else 1) for k in nodes|exits),"no undocumented merges")
paths={}
def traverse(n, np, ep):
    check(n not in np,"cycle")
    if n in exits:
        check(n not in paths,"unproved merged path")
        paths[n]=(np,ep)
        return
    for e in byfrom[n]:
        traverse(e["target"],np+[n],ep+[e["id"]])
for ent in d["entries"]:
    eid=ent["id"]; check(ent["source_snapshot"]==sources[eid],eid+" exact preceding passport")
    check(ent["source_snapshot"]["source_manifest"]==source_manifest[eid],eid+" exact opening manifest")
    n=nodes[ent["root"]]; x=source_exits[eid]
    check((n["entry"],n["focus"],n["day"],n["site"])==(eid,x["focus"],x["day"],x["location"]),eid+" entry time/focus")
    traverse(ent["root"],[],[])
check(set(paths)==set(exits),"four roots reach all 16 interfaces")
check(Counter(e["entry"] for e in exits.values())==dict.fromkeys(entry_ids,4),"four traces per source")
road={}
for a,b,t in re.findall(r"^\| (LOC-\d+) \| (LOC-\d+) \| (\d+) \|", (ROOT/"01_Канон/Карта локацій.md").read_text(encoding="utf-8-sig"),re.M):
    road[a,b]=road[b,a]=int(t)
check(len(road)==20,"10 physical roads")
def validate_moves(ms, tag):
    for v in ms:
        check((v["origin"],v["destination"]) in road,tag+" road")
        check(v["arrive"]-v["depart"]==road[v["origin"],v["destination"]],tag+" physical duration")
        check(v["depart"]>=0 and v["actors"] and len(set(v["actors"]))==len(v["actors"]),tag+" actors and time")
for bg in d["enemy_background"]:
    validate_moves(bg.get("moves",[]), bg["id"])
    validate_moves(bg.get("messenger_moves",[]), bg["id"])
check(d["enemy_background"][0]["moves"][-1]["arrive"]==4,"independent antagonist arrives T4")
plate_routes=set()
for xid,(np,ep) in paths.items():
    ex=exits[xid]; m=man[xid]; first,last=[edges[e] for e in ep]
    start,contact=[nodes[n] for n in np]
    n=int(first["id"][-3:]); ix=int(xid[-3:])
    check(m["node_path"]==np and m["edge_path"]==ep and m["entry"]==start["entry"]==ex["entry"],xid+" exact traversal")
    check(m["opening_manifest"]==source_manifest[ex["entry"]],xid+" original tags")
    check(m["moves"]==first["moves"]+last["moves"],xid+" exact concatenated travel")
    check(m["joins"]==first["joins"] and m["local_moves"]==last["local_move"],xid+" joining/local events")
    check(m["day"]==ex["day"] and m["arrival_day"]==contact["day"] and ex["day"]>=contact["day"],xid+" chronology")
    check(m["knowledge"]==contact["knowledge"]+last["knowledge"]==ex["knowledge"],xid+" knowledge replay")
    check(m["knowledge_events"]==first["knowledge_events"],xid+" source events")
    for k in ("positions","offstage_last_seen","known_orest","condition","plate","kit","enemy","gate"):
        check(m[k]==ex[k],xid+" "+k)
    check(ex["terminal"] is False and ex["status"]=="pending_next_package" and ex["next"]=="8.4а.2б",xid+" interface only")
    check(ex["gate"]=="not_opened" and ex["P_access"]==ex["C_access"]=="not_established" and ex["inner_anchor"]=="unverified" and ex["practice"]=="not_demonstrated",xid+" no miraculous access")
    check(all(ex["author_state"][k]=="not_established_after_T0" for k in ["isara","master_workers","other_forms"]),xid+" independent states")
    check(ex["author_state"]["orest"].endswith("author_only") and ex["known_orest_is_not_author_current"],xid+" author/character distinction")
    check(all(a in ex["positions"] and a not in ex["offstage_last_seen"] for a in ex["condition"]),xid+" injury holder")
    check(ex["focus"] in ex["positions"] and ex["positions"][ex["focus"]]==ex["focus_zone"],xid+" focal placement")
    # Actor-specific movement replay. Explicitly recorded meetings initialize companions.
    initial={"CH-02":("LOC-03",0)} if ex["entry"]=="EX-005" else {"CH-01":("LOC-05",start["day"]),"CH-05":("LOC-05",start["day"])}
    at=initial.copy()
    for j in first["joins"]:
        a=j["actor"]
        check(a not in at,xid+" joins not teleports")
        check(j["condition"] in {"voluntary_outer_guide_only","met_Teren_in_person_voluntary_departure_T6"},xid+" consent")
        at[a]=(j["site"],j["day"])
    for v in m["moves"]:
        validate_moves([v],xid)
        for a in v["actors"]:
            check(a in at and at[a][0]==v["origin"] and at[a][1]<=v["depart"],xid+" actor continuity "+a)
            check(v["depart"]>=start["day"] and v["arrive"]<=ex["day"],xid+" within interval")
            at[a]=(v["destination"],v["arrive"])
    for a,z in ex["positions"].items():
        check(a in at and at[a][0]==site(z),xid+" final position "+a)
        check(at[a][1]<=ex["day"],xid+" position time "+a)
    for a,v in ex["offstage_last_seen"].items():
        check(a not in ex["positions"] and a in initial and v["site"]==initial[a][0] and v["last_seen"]<=ex["day"],xid+" no assumed offstage location")
    for lm in last["local_move"]:
        check(lm["actor"] in contact["party"] and contact["party"][lm["actor"]]==lm["origin"]=="ST-O" and lm["destination"]=="ST-W" and ex["positions"][lm["actor"]]=="ST-W",xid+" actual W access")
        check(lm["day"]==contact["day"],xid+" local day")
    for a,z in ex["positions"].items():
        if z=="ST-W":
            check(any(x["actor"]==a for x in last["local_move"]),xid+" no unexplained W access")
    expected_events={2:("TEREN_TESTIMONY",4,"LOC-05"),3:("MSG-01",3,"LOC-04"),6:("MSG-01",5,"LOC-04"),7:("MSG-01",4,"LOC-05"),8:("MSG-01",4,"LOC-05")}
    ks=m["knowledge_events"]
    if n in expected_events:
        check(len(ks)==1 and (ks[0]["id"],ks[0]["received_day"],ks[0]["site"])==expected_events[n],xid+" physical message/testimony")
        check(ks[0]["original_day"]==0 and ks[0]["received_day"]<=contact["day"],xid+" dated event")
        if ks[0]["id"]=="MSG-01": check(ks[0]["scope"]=="contents_exclude_stairs",xid+" no invented message contents")
    else:
        check(ks==[],xid+" no borrowed news")
    known=ex["known_orest"]; expected_day={1:4,2:14,3:0,4:None,5:None,6:11,7:12,8:14}[n]
    check(known["day"]==expected_day,xid+" last proven Orest day")
    check(known["kind"]==("not_identified" if expected_day is None else "reported_only_via_MSG01" if n==3 else "direct_identified_observation"),xid+" observation vs report")
    custody=first["plate_custody_events"]+last["plate_custody_events"]
    check(m["plate_custody_events"]==custody,xid+" exact custody chain")
    pl=ex["plate"]
    if n==8:
        plate_routes.add(xid)
        check(custody[0]==dict(day=5,site="LOC-05",from_actor="BG-PER-01",to_actor="CH-01",permission="research_and_safe_withdrawal_only"),xid+" precise material handoff")
        check(first["moves"][0]["depart"]==6 and "CH-01" in first["moves"][0]["actors"],xid+" handoff before departure")
        check(pl["scope"]=="continuous_expedition_custody" and pl["verified"],xid+" real item")
        check(pl["holder"]==custody[-1]["to_actor"] and site(ex["positions"][pl["holder"]])==site(pl["site"]),xid+" holder colocated")
        if xid=="ST-AX015":
            check(len(custody)==2 and custody[1]==dict(day=14,site="ST-O",from_actor="CH-01",to_actor="CH-05",permission="safe_withdrawal_only"),xid+" authorized safety transfer")
            check(contact["party"]["CH-01"]==contact["party"]["CH-05"]=="ST-O" and contact["day"]==14,xid+" transfer colocated")
            check(ex["positions"]["CH-05"]=="LOC-01" and ex["day"]==15,xid+" physical withdrawal")
        else: check(len(custody)==1,xid+" no extra transfer")
    else:
        check(custody==[],xid+" no unearned plate")
        if n in [2,7]:
            check(pl["holder"]=="BG-PER-01" and pl["last_proven_day"]==(5 if n==2 else 4) and pl["scope"]=="last_confirmed_observation_not_current",xid+" past observation not current location")
        else: check(pl["holder"]=="unverified" and not pl["verified"],xid+" item unknown")
check(plate_routes=={"ST-AX015","ST-AX016"},"precisely two physical-plate routes")
check(d["stats"]==dict(entries=4,decision_nodes=12,edges=24,interfaces=16,partial_paths=16,new_terminal_endings=0),"reported counts")
print(f"PASS: {count} checks; 4 exact opening passports, 12 choice blocks, 24 transitions, 16 independently replayed partial paths; two real plate-custody routes; no final reachability claimed.")
