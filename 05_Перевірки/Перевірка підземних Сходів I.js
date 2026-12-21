// Author-side independent state replay, stage 8.4a.2b.1. Node.js, no packages.
// Executed with the same validate() body in an isolated JavaScript runtime.
// Not a test of material physics, prose length, or final reachability.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root,name),'utf8').replace(/^\uFEFF/,'');
const json = name => JSON.parse(read(name));
function validate(d,old,foundation,catalog,canon,loc){
 let count=0;const check=(c,msg)=>{count++;if(!c)throw Error("FAIL "+msg)};
 const deep=(x)=>Array.isArray(x)?x.map(deep):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,deep(x[k])])):x;
 const same=(a,b)=>JSON.stringify(deep(a))===JSON.stringify(deep(b));
 const unique=(xs,msg)=>check(new Set(xs).size===xs.length,msg);
 const actorV="ANT-01",actorN="NPC-11",actorF="OP-WARDEN-01",T="CH-02",R="CH-01",S="CH-05",H="ST-PER-01";
 const previous=Object.fromEntries(old.exits.map(x=>[x.id,x])),priorM=Object.fromEntries(old.route_manifest.map(x=>[x.route,x]));
 check(d.canon_facts_at_build===61&&canon.facts.length===61,"61 canonical facts");
 for(const id of ["MAG-011","MAG-012"])check(canon.facts.some(x=>x.id===id&&x.status==="approved"),id);
 const partition=d.partition.flatMap(x=>x.inputs);
 unique(partition,"no duplicate upstream partition");
 check(same([...partition].sort(),Object.keys(previous).sort()),"all 16 prior exits in partition");
 check(same(d.partition[0].inputs,d.entries.map(x=>x.id)),"selected 4 entries");
 const nodes=Object.fromEntries(d.nodes.map(x=>[x.id,x])),edges=Object.fromEntries(d.edges.map(x=>[x.id,x])),out=Object.fromEntries(d.exits.map(x=>[x.id,x])),m=Object.fromEntries(d.route_manifest.map(x=>[x.route,x]));
 check(Object.keys(nodes).length===d.nodes.length&&d.nodes.length===12,"12 decision nodes unique");
 check(Object.keys(edges).length===d.edges.length&&d.edges.length===24,"24 edges unique");
 check(Object.keys(out).length===d.exits.length&&d.exits.length===16,"16 exits unique");
 check(Object.keys(m).length===d.route_manifest.length&&d.route_manifest.length===16,"16 paths unique");
 unique([...Object.keys(nodes),...Object.keys(out)],"disjoint graph IDs");
 const next={},indeg={};for(const n of Object.keys(nodes))next[n]=[];
 for(const e of d.edges){
   check(nodes[e.from]!==undefined&&(nodes[e.to]||out[e.to]),e.id+" valid references");
   check(e.label.length>5&&e.action.length>40&&e.terminal===false,e.id+" action and boundary");
   (next[e.from]).push(e);indeg[e.to]=(indeg[e.to]||0)+1;
 }
 let starts=new Set(d.entries.map(x=>x.root));for(const id of Object.keys(nodes)){
   check(next[id].length===2,id+" two options");
   unique(next[id].map(e=>e.to),id+" two distinct destinations");
   unique(next[id].map(e=>e.label),id+" two distinct labels");
   check((indeg[id]||0)===(starts.has(id)?0:1),id+" no hidden merge");
   check(nodes[id].scene.length>60&&!nodes[id].terminal,id+" scene text");
 }
 for(const id of Object.keys(out))check(indeg[id]===1,id+" unmerged leaf");
 const roads={};for(const match of loc.matchAll(/^\| (LOC-\d+) \| (LOC-\d+) \| (\d+) \|/gm)){roads[match[1]+"/"+match[2]]=+match[3];roads[match[2]+"/"+match[1]]=+match[3]}
 check(Object.keys(roads).length===20,"ten canon roads");
 const geometry=foundation.geometry.map(x=>x.id);for(const x of ["ST-O","ST-W","ST-G","ST-P","ST-C"])check(geometry.includes(x),"geometry "+x);
 const local=new Set(["ST-O/ST-W","ST-W/ST-O","ST-W/ST-G","ST-G/ST-W","ST-G/ST-P","ST-P/ST-G"]);
 const site=x=>x?.startsWith("ST-")?"LOC-09":x;
 const clone=x=>JSON.parse(JSON.stringify(x));
 function replay(st,e){
   const s=clone(st),clock=Object.fromEntries(Object.keys(s.positions).map(a=>[a,s.day]));
   for(const v of e.moves){
     check(s.positions[v.actor]===v.from,e.id+" physical origin "+v.actor);
     check(clock[v.actor]<=v.depart&&v.depart>=st.day&&v.arrive<=e.day&&v.arrive>=v.depart,e.id+" time "+v.actor);
     if(site(v.from)===site(v.to)){
       check(local.has(v.from+"/"+v.to)&&v.arrive===v.depart,e.id+" verified adjacent local passage");
     }else{
       check(roads[site(v.from)+"/"+site(v.to)]===v.arrive-v.depart,e.id+" canonical road and duration");
       check(v.from==="ST-O"||v.to==="ST-O",e.id+" no road from underground");
     }
     s.positions[v.actor]=v.to;clock[v.actor]=v.arrive;
   }
   check(e.day===Math.max(st.day,e.state_patch.day??st.day,...e.moves.map(x=>x.arrive)),e.id+" date from concrete moves");
   for(const q of e.knowledge){check(q.day>=st.day&&q.day<=e.day&&q.fact.length>10,e.id+" dated knowledge");check(Object.hasOwn(st.positions,q.observer)||Object.hasOwn(s.positions,q.observer),e.id+" actual observer");}
   for(const q of e.orest_observations){check(q.day>=st.day&&q.day<=e.day,e.id+" dated Orest");check(Object.hasOwn(st.positions,q.observer),e.id+" observer exists");}
   let p=clone(e.state_patch);delete p.day;
   if(p.condition){s.condition={...s.condition,...p.condition};delete p.condition}
   if(p.access){s.access={...s.access,...p.access};delete p.access}
   const z={...s,...p,day:e.day,knowledge_events:[...s.knowledge_events,...e.knowledge],orest_observations:[...s.orest_observations,...e.orest_observations]};
   // Patch after collapse: the far side is a last observation, not guaranteed current location.
   if(z.throat==="collapsed_local_after_escape"){
      check(z.positions[actorV]==="ST-P"&&z.positions[actorF]==="ST-P",e.id+" last observation on far P");
      z.last_seen_positions={[actorV]:"ST-P",[actorF]:"ST-P"};
      delete z.positions[actorV];delete z.positions[actorF];
      if(z.orest==="trapped_last_seen_alive_P_fate_unverified"){check(z.positions[actorN]==="ST-P",e.id+" Orest last observation");z.last_seen_positions[actorN]="ST-P";delete z.positions[actorN]}
   }
   if(e.record_events?.length){
     check(e.id==="ST-BE018"&&e.record_events.length===2,"only preservation path retrieves detached carrier");
     const [r,t]=e.record_events;
     check(r.actor===R&&r.site==="ST-P"&&r.day===st.day&&st.positions[R]==="ST-P",e.id+" actual retrieval at P");
     check(t.from===R&&t.to===S&&t.site==="ST-O"&&t.day===11,e.id+" distinct physical transfer");
     check(st.positions[S]==="ST-O"&&e.moves.some(a=>a.actor===R&&a.to==="ST-O"&&a.arrive===t.day)&&e.moves.some(a=>a.actor===S&&a.from==="ST-O"&&a.depart===t.day),e.id+" co-location before departure");
     z.record_events=e.record_events;
   }
   check(z.gate==="not_opened"&&z.C_access==="not_established"&&z.inner_anchor==="unverified"&&z.practice==="not_demonstrated",e.id+" no invented magic or C access");
   check(same(z.plate,st.plate)&&z.plate.holder==="unverified"&&z.plate.verified===false,e.id+" no new plate");
   check(Object.values(z.author_unknown).every(x=>x==="not_established_after_T0"),e.id+" no imported workers/Isara/forms");
   return z
 }
 const found=new Set(),seenLocal=[];
 for(const entry of d.entries){
   const a=previous[entry.id],r=nodes[entry.root],s=r.state;
   check(same(entry.prior_exit,a),entry.id+" exact prior exit");
   check(same(entry.prior_route_manifest,priorM[entry.id]),entry.id+" exact prior trace");
   check(r.entry===entry.id&&r.day===a.day&&r.focus===a.focus&&s.focus===a.focus,entry.id+" prior day and focus");
   for(const [id,value] of Object.entries(a.positions))check(s.positions[id]===value,entry.id+" inherited position "+id);
   check(Object.keys(s.positions).length===Object.keys(a.positions).length+3,entry.id+" only staged 3 antagonist/captive actors");
   for(const x of [actorV,actorN,actorF])check(s.positions[x]==="ST-W",entry.id+" independent concrete W staging");
   check(same(s.plate,a.plate)&&same(s.condition,a.condition)&&same(s.offstage_last_seen,a.offstage_last_seen)&&same(s.kit,a.kit)&&same(s.source_knowledge_inherited,a.knowledge)&&same(s.known_orest_inherited,a.known_orest),entry.id+" exact prior kit conditions and knowledge");
   check(s.orest_observations.length===1&&s.orest_observations[0].day===a.known_orest.day,entry.id+" dated inherited captive observation");
   for(const e of next[entry.root]){
      const mid=nodes[e.to];check(!!mid&&mid.entry===entry.id,e.id+" valid middle node");
      const after=replay(s,e);check(same(after,mid.state)&&after.day===mid.day,e.id+" first state replay");
      for(const ee of next[mid.id]){
         const x=out[ee.to],mm=m[ee.to];
         check(!!x&&x.entry===entry.id&&x.focus===a.focus,ee.id+" leaf source and focus");
         check(!found.has(x.id),x.id+" unique path");found.add(x.id);
         const last=replay(after,ee);check(same(last,x.state)&&same(last,mm.state),x.id+" final state replay");
         check(x.day===last.day&&mm.day===last.day,x.id+" final day");
         check(same(mm.origin_manifest,priorM[entry.id]),x.id+" inherited path");
         check(same(mm.node_path,[entry.root,mid.id])&&same(mm.edge_path,[e.id,ee.id]),x.id+" path sequence");
         check(same(mm.moves,[...e.moves,...ee.moves])&&same(mm.knowledge_events,[...e.knowledge,...ee.knowledge]),x.id+" movement and knowledge trace");
         check(same(mm.orest_observations,last.orest_observations),x.id+" dated personal knowledge trace");
         check(last.positions[x.focus]!==undefined,x.id+" focal person not offstage");
         check(x.terminal===false&&mm.terminal===false,x.id+" no active final");
         if(last.orest==="free_with_party"){check(last.positions[actorN]==="LOC-01",x.id+" rescue to safety");check(mm.moves.some(y=>y.actor===actorN&&y.from==="ST-O"&&y.to==="LOC-01"&&y.arrive===last.day),x.id+" actual long return")}
         if(last.orest==="free_in_O_not_yet_safe"){check(last.positions[actorN]==="ST-O"&&x.ending===null,x.id+" not safe yet")}
         if(x.ending){seenLocal.push(x.id);
             const co=foundation.contracts.find(y=>y.id==="ST-C04");const final=catalog.endings.find(y=>y.id===x.ending);
             check(final.id==="END-11"&&final.status==="candidate"&&final.requires_magic_detail,x.id+" catalogue candidate not new ending");
             check(same(Object.keys(last.endContract).sort(),[...co.required].sort()),x.id+" all ST-C04 evidence fields");
             for(const q of co.required)check(typeof last.endContract[q]==="string"&&last.endContract[q].length>12,x.id+" concrete evidence "+q);
             check([R,S,H,actorN].every(id=>last.positions[id]==="LOC-01"),x.id+" party all physically at safety");
             check(last.source==="detached_record_broken_fell_inaccessible"&&last.throat==="collapsed_local_after_escape"&&last.inner_anchor==="unverified",x.id+" finite source and blocked G not inner anchor");
             check(!Object.hasOwn(last.positions,actorV)&&last.last_seen_positions[actorV]==="ST-P",x.id+" enemy fate unknown");
             check(x.status==="candidate_conditional_material_review_and_length_pending"&&x.next==="physical_and_length_review",x.id+" not active terminal");
         }else{check(x.kind==="interface"&&x.next==="8.4а.2б.5"&&last.next!=="END-11",x.id+" genuine pending continuation")}
      }
   }
 }
 check(found.size===16,"all 16 choices traced");
 check(same(seenLocal,["ST-BX009"]),"one conditional END-11 only");
 const x=d.exits.find(x=>x.id==="ST-BX010");check(x.state.sourceOwner===S&&x.state.sourceSite==="LOC-01"&&x.state.plate.verified===false,"record not a plate");
 check(x.state.orest==="trapped_last_seen_alive_P_fate_unverified"&&x.state.last_seen_positions[actorN]==="ST-P"&&!Object.hasOwn(x.state.positions,actorN)&&!x.ending,"unresolved contrary choice");
 check(d.stats.entries===4&&d.stats.nodes===12&&d.stats.edges===24&&d.stats.paths===16&&d.stats.pending_interfaces===15&&d.stats.conditional_local_endings===1&&d.stats.activated_new_END===0&&d.stats.remaining_upstream===12,"stats");
 return count;
}
const count = validate(json('03_Граф/Підграф підземних Сходів I.json'),json('03_Граф/Підграф ранніх Сходів.json'),json('03_Граф/Передумови Сходів.json'),json('02_Драматургія/Модель фіналів.json'),json('01_Канон/Факти.json'),read('01_Канон/Карта локацій.md'));
console.log(`PASS: ${count} checks; 4 exact upstream passports, 12 decision blocks, 24 edges, 16 independently replayed paths, 15 interfaces, one conditional END-11, no activated endings.`);
