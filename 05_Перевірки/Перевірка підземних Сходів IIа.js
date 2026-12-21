// Author-side trace replay for 8.4a.2b.2a; Node.js (no dependencies).
// The identical verification body ran in an isolated JavaScript environment.
// Not proof of physical/magical mechanism, prose length or actual END reachability.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const read = p => fs.readFileSync(path.join(root,p),'utf8').replace(/^\uFEFF/,'');
const json = p => JSON.parse(read(p));
function verify(d,old,prior,foundation,catalog,canon,loc){
 let count=0;const check=(c,msg)=>{count++;if(!c)throw Error("FAIL "+msg)};
 const norm=x=>Array.isArray(x)?x.map(norm):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,norm(x[k])])):x;
 const same=(a,b)=>JSON.stringify(norm(a))===JSON.stringify(norm(b));
 const unique=(xs,label)=>check(new Set(xs).size===xs.length,label);
 const R="CH-01",S="CH-05",H="ST-PER-01",V="ANT-01",N="NPC-11",F="OP-WARDEN-01",M="ST-PER-02";
 const exits0=Object.fromEntries(old.exits.map(x=>[x.id,x])),m0=Object.fromEntries(old.route_manifest.map(x=>[x.route,x]));
 const partition=d.partition.flatMap(x=>x.inputs);
 unique(partition,"sixteen upstream unique");check(same([...partition].sort(),Object.keys(exits0).sort()),"partition covers all 16");
 check(same(d.partition.find(x=>x.id==="8.4а.2б.2а").inputs,["ST-AX005","ST-AX006"]),"two selected");
 check(same(d.partition.find(x=>x.id==="8.4а.2б.2б").inputs,["ST-AX007","ST-AX008","ST-AX009","ST-AX010"]),"four reserved");
 for(const p of prior.partition.filter(x=>x.id!=="8.4а.2б.2"))check(same(d.partition.find(x=>x.id===p.id),p),"other partition not changed "+p.id);
 check(d.canon_facts_at_build===61&&canon.facts.length===61,"canonical fact count");
 for(const id of ["MAG-011","MAG-012"])check(canon.facts.some(x=>x.id===id&&x.status==="approved"),id);
 check(d.entities.length===1&&d.entities[0].id===M&&prior.entries.every(g=>!Object.hasOwn(g.prior_exit.positions,M)),"candidate only introduced in scene");
 const nodes=Object.fromEntries(d.nodes.map(x=>[x.id,x])),edges=Object.fromEntries(d.edges.map(x=>[x.id,x])),ex=Object.fromEntries(d.exits.map(x=>[x.id,x])),man=Object.fromEntries(d.route_manifest.map(x=>[x.route,x]));
 for(const [o,arr,num] of [[nodes,d.nodes,10],[edges,d.edges,20],[ex,d.exits,12],[man,d.route_manifest,12]])check(Object.keys(o).length===arr.length&&arr.length===num,"unique expected "+num);
 unique([...Object.keys(nodes),...Object.keys(ex)],"disjoint node/outcome IDs");
 const from={},indeg={};for(const n of Object.keys(nodes))from[n]=[];
 for(const e of d.edges){check(nodes[e.from]&&(nodes[e.to]||ex[e.to]),e.id+" references");from[e.from].push(e);indeg[e.to]=(indeg[e.to]||0)+1;check(e.label.length>5&&e.action.length>45&&!e.terminal,e.id+" explicit action")}
 const starts=new Set(d.entries.map(x=>x.root));check(starts.size===2,"two roots");
 for(const n of d.nodes){check(from[n.id].length===2,n.id+" two options");unique(from[n.id].map(e=>e.to),n.id+" different edges");unique(from[n.id].map(e=>e.label),n.id+" different labels");check((indeg[n.id]||0)===(starts.has(n.id)?0:1),n.id+" no implicit merge");check(n.scene.length>70&&n.terminal===false,n.id+" scene")}
 for(const x of d.exits)check(indeg[x.id]===1&&!x.terminal&&x.kind==="interface",x.id+" nonterminal unique");
 const map={};for(const mm of loc.matchAll(/^\| (LOC-\d+) \| (LOC-\d+) \| (\d+) \|/gm)){map[mm[1]+"/"+mm[2]]=+mm[3];map[mm[2]+"/"+mm[1]]=+mm[3]}
 check(Object.keys(map).length===20,"10 geographic roads");
 const local=new Set(["ST-O/ST-W","ST-W/ST-O","ST-W/ST-G","ST-G/ST-W","ST-G/ST-P","ST-P/ST-G","ST-P/ST-C","ST-C/ST-P"]);
 const site=x=>x.startsWith("ST-")?"LOC-09":x;
 const clone=x=>JSON.parse(JSON.stringify(x));
 function replay(s,e){
   let z=clone(s),p=clone(e.patch);
   const beforeC=z.physical_door_P_C!=="not_located_or_opened";
   let discovered=beforeC||p.physical_door_P_C==="ordinary_latch_opened_in_this_route";
   if(!beforeC&&discovered)check(["ST-DE002","ST-DE012"].includes(e.id)&&e.action.includes("засувк"),e.id+" ordinary latch physically described");
   for(const mm of e.moves){
      check(z.positions[mm.actor]===mm.from,e.id+" actual origin "+mm.actor);
      check(z.positionDays[mm.actor]<=mm.depart&&mm.depart>=s.day&&mm.arrive>=mm.depart&&mm.arrive<=e.day,e.id+" actor time");
      if(site(mm.from)===site(mm.to)){
         check(local.has(mm.from+"/"+mm.to)&&mm.depart===mm.arrive,e.id+" local adjacency");
         if(mm.to==="ST-C"||mm.from==="ST-C")check(discovered,e.id+" no C teleport");
      }else{
         check(map[site(mm.from)+"/"+site(mm.to)]===mm.arrive-mm.depart,e.id+" canonical road/day distance");
         check(!mm.from.startsWith("ST-")||mm.from==="ST-O",e.id+" no geographic exit from inner hall");
         check(!mm.to.startsWith("ST-")||mm.to==="ST-O",e.id+" no geographic entry into inner hall");
      }
      z.positions[mm.actor]=mm.to;z.positionDays[mm.actor]=mm.arrive;
   }
   for(const j of p.join||[]){
     check(j.actor===M&&!Object.hasOwn(z.positions,M)&&!Object.hasOwn(z.lastSeenPositions,M)&&j.site==="LOC-01"&&j.day===10&&e.id==="ST-DE016",e.id+" only visible new mason encounter");
     check(z.positions[R]===j.site&&z.positions[S]===j.site,e.id+" physical co-location");
     z.positions[j.actor]=j.site;z.positionDays[j.actor]=j.day;z.join_events.push(j)
   }
   for(const j of p.reacquire||[]){
     check(e.id==="ST-DE017"&&[V,N,F].includes(j.actor)&&j.site==="ST-W"&&j.day===11&&z.lastSeenPositions[j.actor]?.site==="ST-W",e.id+" explicit same-site independent resighting");
     check(!Object.hasOwn(z.positions,j.actor),e.id+" not current previously");
     z.positions[j.actor]=j.site;z.positionDays[j.actor]=j.day;delete z.lastSeenPositions[j.actor];z.reacquire_events.push(j)
   }
   check(e.day===Math.max(s.day,...e.moves.map(v=>v.arrive),...(p.join||[]).map(x=>x.day),...(p.reacquire||[]).map(x=>x.day)),e.id+" day from events");
   for(const a of p.lastSeen||[]){
     check(Object.hasOwn(z.positions,a),e.id+" last seen existing actor");
     const explicit=p.partyLastSeen?.[a];if(explicit)check(explicit.site===z.positions[a]&&explicit.day===s.day&&e.id==="ST-DE020",e.id+" dated separated actor");
     const last=explicit?.day??(p.orest==="unidentified_captive_last_seen_W_T9"&&[V,N,F].includes(a)?9:Math.max(s.day,z.positionDays[a]));
     check(last>=0&&last<=e.day,e.id+" no future observation");z.lastSeenPositions[a]={site:z.positions[a],day:last};delete z.positions[a];delete z.positionDays[a]
   }
   for(const q of e.knowledge){check(q.day>=s.day&&q.day<=e.day&&q.fact.length>10,e.id+" dated knowledge");check(Object.hasOwn(s.positions,q.observer)||Object.hasOwn(z.positions,q.observer)||Object.hasOwn(z.lastSeenPositions,q.observer),e.id+" observer physically located")}
   for(const q of e.obs){check(q.day>=s.day&&q.day<=e.day,e.id+" dated known Orest");check(Object.hasOwn(s.positions,q.observer)||Object.hasOwn(z.positions,q.observer),e.id+" present witness")}
   delete p.join;delete p.reacquire;delete p.lastSeen;delete p.partyLastSeen;
   if(p.access){z.access={...z.access,...p.access};delete p.access}
   z={...z,...p,day:e.day,focus:e.focus,knowledge_events:[...z.knowledge_events,...e.knowledge],orest_observations:[...z.orest_observations,...e.obs]};
   for(const a of Object.keys(z.positions))z.positionDays[a]=e.day;
   check(z.gate==="not_opened"&&z.practice==="not_demonstrated",e.id+" no activated magic");
   check(same(z.plate,s.plate)&&z.plate.holder==="unverified"&&!z.plate.verified,e.id+" no plate transfer or fabrication");
   check(Object.values(z.author_unknown).every(x=>x==="not_established_after_T0"),e.id+" no foreign route events");
   check(Object.keys(z.positions).every(a=>!Object.hasOwn(z.lastSeenPositions,a)),e.id+" current and dated positions separate");
   check(Object.hasOwn(z.positions,z.focus),e.id+" actual focal person");
   return z
 }
 let all=new Set(),cpaths=[],endCandidates=[];
 function dfs(entry,id,state,pathN,pathE){
   if(ex[id]){
     const e=ex[id],m=man[id];check(!all.has(id),id+" unique trace");all.add(id);
     check(same(state,e.state)&&same(state,m.state),id+" exact leaf state");
     check(e.entry===entry.id&&e.focus===state.focus&&e.day===state.day,id+" entry/day/focus");
     check(same(m.origin_manifest,m0[entry.id]),id+" exact prior manifest");
     check(same(m.node_path,pathN)&&same(m.edge_path,pathE),id+" full path");
     const trace=pathE.map(x=>edges[x]);check(same(m.moves,trace.flatMap(e=>e.moves))&&same(m.knowledge_events,trace.flatMap(e=>e.knowledge)),id+" physical trace and knowledge");
     check(e.next==="8.4а.2б.5"&&e.terminal===false&&m.terminal===false,id+" interface");
     const routeC=m.moves.some(m=>[R,S].includes(m.actor)&&m.to==="ST-C");
     check(routeC===state.access.C.startsWith("physically_")||routeC&&state.access.C==="reached_under_guard",id+" actual protagonist C entry");
     if(routeC)cpaths.push(id);
     if(e.candidate_ending){endCandidates.push(id);check(id==="ST-DX001"&&e.candidate_ending==="END-10",id+" existing candidate only");
        const end=catalog.endings.find(x=>x.id==="END-10"),co=foundation.contracts.find(x=>x.id==="ST-C03");
        check(end.status==="candidate"&&end.family==="FAM-03",id+" catalogue candidate");
        check(same(Object.keys(state.proof).sort(),[...co.required].sort()),id+" all ST-C03 fields assessed");
        for(const [key,v] of Object.entries(state.proof))check(["observed","candidate_scene_demonstrated","partial","missing"].includes(v.status)&&v.evidence.length>25,id+" concrete bounded evidence "+key);
        check(state.proof.both_modes_unavailable_verified.status==="missing"&&state.proof.uniqueness_demonstrated.status==="partial"&&state.proof.no_prepared_equivalent.status==="partial"&&state.proof.irreversible_anchor_damage_confirmed.status==="partial",id+" honesty on unproved magic");
        check(state.inner_anchor==="candidate_common_root_physically_severed_not_magically_verified",id+" only actual physical damage");
        check([R,S,H].every(x=>state.positions[x]==="LOC-01")&&state.lastSeenPositions[N]?.site==="ST-P"&&state.lastSeenPositions[N]?.day===10&&!Object.hasOwn(state.positions,N),id+" escape not Orest rescue");
        check(e.status==="incomplete_END10_contract_pending_physical_proof_and_story_resolution",id+" no activated ending");
     }else check(e.status==="pending_deep_continuation",id+" pending ordinary continuation");
     return;
   }
   const n=nodes[id];check(!!n&&!pathN.includes(id),id+" acyclic visit");check(n.entry===entry.id&&same(n.state,state)&&n.day===state.day&&n.focus===state.focus,id+" exact decision state");
   for(const e of from[id])dfs(entry,e.to,replay(state,e),[...pathN,id],[...pathE,e.id])
 }
 for(const en of d.entries){
   const a=exits0[en.id],root=nodes[en.root],s=root.state;
   check(same(en.prior_exit,a)&&same(en.prior_route_manifest,m0[en.id]),en.id+" exact upstream exit and manifest");
   check(root.day===a.day&&root.focus===a.focus&&s.focus===a.focus,en.id+" date and focus");
   for(const [id,loc] of Object.entries(a.positions))check(s.positions[id]===loc,en.id+" inherited position "+id);
   check(Object.keys(s.positions).length===Object.keys(a.positions).length+3,en.id+" only 3 staged existing figures");
   for(const a of [V,N,F])check(s.positions[a]==="ST-W",en.id+" concrete author W staging");
   check(same(s.plate,a.plate)&&same(s.condition,a.condition)&&same(s.kit,a.kit)&&same(s.known_orest_inherited,a.known_orest)&&same(s.source_knowledge_inherited,a.knowledge),en.id+" exact item, condition and knowledge origin");
   check(s.orest_observations.length===1&&s.orest_observations[0].day===0&&s.orest_observations[0].kind==="inherited_report_not_identification",en.id+" no initial identity");
   check(s.physical_door_P_C==="not_located_or_opened"&&s.access.C==="unverified",en.id+" no imported C");
   dfs(en,en.root,s,[],[])
 }
 check(all.size===12,"all 12 traces");
 check(same(cpaths,["ST-DX001","ST-DX002","ST-DX007"]),"exact 3 protagonist C traces");
 check(same(endCandidates,["ST-DX001"]),"one incomplete END-10 only");
 const trip=ex["ST-DX012"],trav=man["ST-DX012"].moves.filter(x=>x.actor===S&&x.depart>=10);
 check(trip.day===17&&trip.focus===S&&trip.state.positions[S]==="LOC-05"&&trip.state.sourceOwner===S&&trip.state.sourceSite==="LOC-05","actual arrival of archivist");
 check(trip.state.lastSeenPositions[R]?.site==="LOC-01"&&trip.state.lastSeenPositions[R]?.day===10&&!Object.hasOwn(trip.state.positions,R),"Ruta not magically known at T17");
 check(trav.some(x=>x.from==="LOC-04"&&x.to==="LOC-05"&&x.arrive===17),"physical last leg of long road");
 const witness=ex["ST-DX011"];check(witness.state.positions[M]==="ST-O"&&witness.state.positions[H]==="ST-O"&&witness.state.positions[R]==="ST-W"&&witness.state.positions[S]==="ST-W","voluntary outer helpers not coerced into W");
 check(same(d.stats,{entries:2,nodes:10,edges:20,paths:12,interfaces:12,physical_C_paths:3,incomplete_END10_contracts:1,activated_END:0,remaining_early_upstream:10}),"reported counts");
 return count
}
const count=verify(json('03_Граф/Підграф підземних Сходів IIа.json'),json('03_Граф/Підграф ранніх Сходів.json'),json('03_Граф/Підграф підземних Сходів I.json'),json('03_Граф/Передумови Сходів.json'),json('02_Драматургія/Модель фіналів.json'),json('01_Канон/Факти.json'),read('01_Канон/Карта локацій.md'));
console.log(`PASS: ${count} checks; two upstream snapshots, 12 replayed nonterminal paths, three physical C visits, one incomplete END-10 contract, zero activated endings.`);
