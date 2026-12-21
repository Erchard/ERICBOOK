'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex'),copy=v=>JSON.parse(JSON.stringify(v));
let count=0;const eq=(a,b,why)=>{assert.deepStrictEqual(a,b,why);count++;},ok=(v,why)=>{assert.ok(v,why);count++;};
const G='03_Граф/',d=read(G+'Підграф внутрішньої зали I.json'),audit=read(G+'Реєстр ранніх кульмінацій.json');
const R='CH-01',S='CH-05',I='ST-PER-01',V='ANT-01',Q='NPC-11',F='OP-WARDEN-01',O='ST-O',W='ST-W',Gg='ST-G',P='ST-P',C='ST-C',L='LOC-01',A='LOC-05';
const actors=[R,S,I,V,Q,F],ids=['ST-DX001','ST-DX002','ST-DX007','ST-JX006'];
eq(d.entries.map(e=>e.id),ids,'exact four audited origins');
eq(audit.packages.find(p=>p.id==='8.4а.2б.5б').members,ids,'audited package');
eq(d.stats,{entries:4,nodes:8,edges:16,exits:12,open_interfaces:12,activated_endings:0,activated_crossings:0,canon_facts:61},'package size');
eq(read('01_Канон/Факти.json').facts.length,61,'canon count');
eq(read('02_Драматургія/Модель фіналів.json').endings.length,25,'candidate ending count');
eq(d.entries.length,4);eq(d.nodes.length,8);eq(d.edges.length,16);eq(d.exits.length,12);eq(d.route_manifest.length,12);
const newIds=[...d.nodes,...d.edges,...d.exits].map(x=>x.id);
eq(new Set(newIds).size,newIds.length,'no duplicate graph IDs');
for(const name of fs.readdirSync(path.join(root,G)).filter(x=>x.startsWith('Підграф')&&x.endsWith('.json')&&x!=='Підграф внутрішньої зали I.json')){
 const older=read(G+name),past=new Set([...(older.nodes||[]),...(older.edges||[]),...(older.exits||[])].map(z=>z.id));
 ok(newIds.every(z=>!past.has(z)),name+' no ID collisions');
}
const map=new Map([...d.nodes,...d.exits].map(z=>[z.id,z]));
const reachedNodes=new Set(),reachedEdges=new Set(),reachedExits=new Set();
const geom=new Map([['ST-O|ST-W',0],['ST-W|ST-G',0],['ST-G|ST-P',0],['ST-P|ST-C',0],['LOC-01|ST-O',1],['LOC-01|LOC-02',1],['LOC-02|LOC-03',2],['LOC-03|LOC-04',2],['LOC-04|LOC-05',2]]);
const distance=(a,b)=>geom.get(a+'|'+b)??geom.get(b+'|'+a);
const changeAllowed=new Set(['outer_anchor','inner_anchor','physical_door_P_C','throat','orest','gate','practice','access','plate','core','resources','condition','restraint','possible_crossing']);
function applyEdge(state,edge){
 const z=copy(state);let clock=z.day;
 for(const ev of edge.events){
  if(ev.type==='move'){
   ok(Number.isInteger(ev.depart)&&Number.isInteger(ev.arrive)&&ev.depart>=clock&&ev.arrive>=ev.depart,edge.id+' calendar');
   eq(ev.arrive-ev.depart,distance(ev.from,ev.to),edge.id+' known physical route');
   ok(ev.actors.length>0&&new Set(ev.actors).size===ev.actors.length,edge.id+' physical actors');
   for(const who of ev.actors){ok(actors.includes(who));eq(z.positions[who],ev.from,edge.id+' physical origin '+who);eq(z.positionDays[who],ev.depart,edge.id+' current physical start '+who);z.positions[who]=ev.to;z.positionDays[who]=ev.arrive;}
   ok(ev.reason.length>8);clock=ev.arrive;
  }else if(ev.type==='author_frame'){
   ok(ev.day>=clock&&ev.why.length>15,edge.id+' independent frame');
   for(const who of ev.actors){ok(actors.includes(who));eq(z.positions[who]??z.prior_last_seen[who]?.site,ev.site,edge.id+' fresh camera location');z.positions[who]=ev.site;z.positionDays[who]=ev.day;}
   clock=ev.day;
  }else if(ev.type==='knowledge'){
   ok(ev.day>=clock&&ev.fact.length>12&&ev.source.length>8,edge.id+' dated knowledge');
   ok(actors.includes(ev.observer));eq(z.positions[ev.observer],ev.site,edge.id+' present witness');
   if(ev.from_actor){ok(actors.includes(ev.from_actor));eq(z.positions[ev.from_actor],ev.site,edge.id+' real speaker');z.positionDays[ev.from_actor]=ev.day;}
   z.positionDays[ev.observer]=ev.day;z.knowledge_events.push(copy(ev));clock=ev.day;
  }else if(ev.type==='change'){
   const keys=ev.path.split('.');ok(changeAllowed.has(keys[0])&&ev.evidence.length>10,edge.id+' supported change');
   ok(!['gate','practice','inner_anchor','outer_anchor','throat'].includes(keys[0]),edge.id+' no invented magical/structural state');
   let object=z;for(const key of keys.slice(0,-1)){ok(Object.hasOwn(object,key),edge.id+' state path');object=object[key];}
   object[keys.at(-1)]=copy(ev.value);
  }else if(ev.type==='enemy'||ev.type==='evidence'){
   ok(ev.day>=clock&&ev.fact.length>15,edge.id+' dated action or proof');
   z[ev.type==='enemy'?'enemy_progress':'evidence'].push(copy(ev));clock=ev.day;
  }else throw Error('Unexpected event '+ev.type);
 }
 ok(clock<=edge.day,edge.id+' endpoint calendar');z.day=edge.day;z.focus=edge.focus;z.choices.push({edge:edge.id,price:edge.price});return z;
}
function walk(entry,id,state,nodes,edges){
 const item=map.get(id);ok(item,id+' exists');eq(item.entry,entry.id,id+' separate tree');
 eq(item.day,state.day,id+' date');eq(item.focus,state.focus,id+' focus');
 eq(item.state,state,id+' independently replayed state');eq(state.gate,'not_opened',id+' no opening');eq(state.practice,'not_demonstrated',id+' no competency');
 ok(Object.values(state.positionDays).every(day=>day<=state.day),id+' no future knowledge');
 if(item.kind==='decision'){
  ok(!reachedNodes.has(id),id+' no cyclic or merged state');reachedNodes.add(id);
  ok(item.scene.length>160,id+' dramatized decision');
  const out=d.edges.filter(e=>e.from===id);eq(out.length,2,id+' two visible alternatives');ok(out[0].label!==out[1].label,id+' distinct choices');
  for(const e of out){eq(e.entry,entry.id,e.id+' no cross branch');ok(!reachedEdges.has(e.id),e.id+' unique');reachedEdges.add(e.id);ok(e.action.length>200&&e.price.length>30,e.id+' scene and cost');eq(e.terminal,false,e.id+' not terminal');walk(entry,e.to,applyEdge(state,e),[...nodes,id],[...edges,e.id]);}
 }else{
  ok(!reachedExits.has(id),id+' unique exit');reachedExits.add(id);
  eq(item.terminal,false);eq(item.active_ending,null);eq(item.active_crossing,null);
  ok(item.remaining_requirements.length>=3&&item.objective.length>30,id+' exact remaining work');
  const m=d.route_manifest.find(x=>x.route===id);
  eq(m,{route:id,entry:entry.id,origin_manifest_sha256:entry.source_manifest_sha256,origin_state_sha256:entry.audit_state_sha256,node_path:nodes,edge_path:edges,day:state.day,state,terminal:false},id+' manifest reconstructed');
  eq(state.proof,entry.source_exit.state.proof||{},id+' no upgrade of inherited ST-C03 proof');
 }
}
for(const entry of d.entries){
 const src=read(entry.source_file),origin=src.exits.find(x=>x.id===entry.id),manifest=src.route_manifest.find(x=>x.route===entry.id),record=audit.routes.find(x=>x.id===entry.id),z=entry.initial_state,s=origin.state;
 eq(entry.source_exit,origin,entry.id+' exact originating exit including all history');
 eq(entry.source_manifest_sha256,hash(manifest),entry.id+' provenance');eq(entry.audit_state_sha256,hash(s),entry.id+' exact audited state');eq(entry.audit_state_sha256,record.source.state_sha256,entry.id+' audit');
 for(const key of ['positions','positionDays','condition','plate','inner_anchor','outer_anchor','access','physical_door_P_C','throat','gate','practice','orest'])eq(z[key],s[key],entry.id+' preserve '+key);
 eq(z.prior_last_seen,s.lastSeenPositions||s.last_seen_positions||{});eq(z.kit_inherited,s.kit||s.kit_inherited);eq(z.proof,s.proof||{});
 eq(z.day,origin.day);eq(z.focus,origin.focus);eq(z.entry,entry.id);
 for(const key of ['knowledge_events','evidence','choices','enemy_progress'])eq(z[key],[],entry.id+' only new '+key);
 if(s.restraint)eq(z.restraint,s.restraint,entry.id+' preserve restraint');
 if(entry.id==='ST-DX001'){eq(Object.keys(z.positions).sort(),[R,S,I].sort(),'no fresh enemy state inserted');eq(z.prior_last_seen[V],{site:C,day:10});}
 if(entry.id==='ST-DX007')eq(z.restraint[R],'under_guard_C_exit_not_free','Ruta access not freedom');
 walk(entry,entry.start,z,[],[]);
}
eq(reachedNodes.size,8);eq(reachedEdges.size,16);eq(reachedExits.size,12);
const st=id=>map.get('ST-'+id).state,ex=id=>map.get('ST-'+id);
const dates={KX001:18,KX002:12,KX003:12,KX004:18,KX005:10,KX006:10,KX007:9,KX008:9,KX009:10,KX010:14,KX011:15,KX012:15};
for(const [id,day] of Object.entries(dates))eq(st(id).day,day,id+' precise date');
eq(st('KX001').positions[S],A);eq(st('KX001').positionDays[R],11);eq(st('KX001').positionDays[Q],11);eq(st('KX001').positionDays[I],11);
ok(st('KX001').knowledge_events.every(k=>!(k.observer===S&&/Орест живий T11/.test(k.fact))),'no author-frame leak');
eq(st('KX004').positions[R],A);eq(st('KX004').positions[S],A);eq(st('KX004').positionDays[I],11);
eq(st('KX001').inner_anchor,'candidate_common_root_physically_severed_not_magically_verified');eq(st('KX004').inner_anchor,'candidate_common_root_intact_cracked_unverified');
eq(st('KX002').positions[R],W);eq(st('KX002').positions[Q],W);eq(st('KX002').positions[S],O);
eq(st('KX002').resources.probe,'Varek_confiscated_Ruta_probe_T12');eq(st('KX002').proof.both_modes_unavailable_verified.status,'missing');
eq(st('KX002').proof.irreversible_anchor_damage_confirmed.status,'partial');eq(st('KX002').proof.uniqueness_demonstrated.status,'partial');
eq(st('KX003').restraint[Q],'bound_wrists_guarded_W');eq(st('KX003').possible_crossing,'X-02_candidate_late_rescue_contact_not_feasibility_proven');
eq(st('KX005').restraint[Q],'one_hand_free_other_restrained_guarded_W');eq(st('KX005').positions[S],W);eq(st('KX005').positions[R],O);eq(st('KX005').positions[I],L);
eq(st('KX006').resources.comparison_record,'Varek_seized_separate_written_comparison_T10');eq(st('KX006').resources.archive_copy,'Seyra_retained_archive_copy');
eq(st('KX007').positions[Q],C);eq(st('KX007').positions[R],C);eq(st('KX007').positions[S],O);ok(!st('KX007').knowledge_events.some(k=>k.observer===S||k.observer===I));
eq(st('KX008').possible_crossing,'X-02_candidate_contact_not_feasibility_proven');ok(st('KX008').knowledge_events.some(k=>k.observer===S&&k.source.includes('особиста розмова')));
eq(st('KX009').positionDays[Q],9);eq(st('KX009').positions[R],L);eq(st('KX009').positions[S],L);eq(st('KX009').positions[I],L);
eq(st('KX010').plate.holder,V);eq(st('KX010').plate.box_holder,V);eq(st('KX010').plate.zone,W);eq(st('KX010').plate.placement,'closed_box_in_enemy_custody');
eq(st('KX010').condition[R],'painful_wrist_after_Varek_grip_function_limited');eq(st('KX010').positions[I],O);
for(const id of ['KX010','KX011','KX012']){eq(st(id).plate.legal_owner,'BG-PER-01');eq(st(id).plate.permission,'forcible_no_permission');eq(st(id).plate.verified,true);}
eq(st('KX011').plate.holder,F);eq(st('KX011').plate.zone,C);eq(st('KX011').plate.box_holder,R);eq(st('KX011').plate.placement,'mechanically_nested_unlatched_unverified');
eq(st('KX011').core,'candidate_fragment_with_Varek_P_not_seated_not_verified');eq(st('KX011').positions[Q],P);eq(st('KX011').positions[R],C);eq(st('KX011').positions[V],P);eq(st('KX011').positions[F],C);
eq(st('KX011').positions[S],L);eq(st('KX011').positions[I],L);ok(!st('KX011').knowledge_events.some(k=>k.observer===S&&k.day===15&&k.fact.includes('Орест на P')));
eq(st('KX012').positions[S],O);eq(st('KX012').positions[I],L);eq(st('KX012').positionDays[Q],14);
eq(st('KX012').plate.plate_holder,undefined);eq(st('KX012').plate.holder,V);eq(st('KX012').plate.zone,C);eq(st('KX012').resources.comparison_record,'Orysia_carries_Seyra_dated_C_report_T14');
ok(!st('KX012').knowledge_events.some(k=>k.observer===S&&k.day===15),'no instant news');
for(const id of ['KX001','KX004']){eq(ex(id).development_target,'X-06_candidate_archive_entry');eq(st(id).possible_crossing,'X-06_candidate_new_archive_investigation');}
eq(d.exits.filter(x=>x.state.possible_crossing==='X-06_candidate_new_archive_investigation').length,2);
eq(d.exits.filter(x=>x.state.possible_crossing?.startsWith('X-02')).length,2);
eq(new Set(d.route_manifest.map(m=>hash(m.state))).size,12,'distinct physical and dramatic end states');
eq(d.frontier_balance,{audited_open_before:59,audited_open_developed:4,original_open_remaining:55,new_open:12,open_frontier:67,separate_conditional_local:1},'actual frontier balance');
eq(d.frontier_balance.open_frontier,d.frontier_balance.audited_open_before-d.frontier_balance.audited_open_developed+d.frontier_balance.new_open,'no hiding increased frontier');
eq(d.contract_review.map(x=>x.entry),ids,'one review per origin');
const required=read(G+'Передумови Сходів.json').contracts.find(x=>x.id==='ST-C03').required;
const review=d.contract_review[0];
eq([...review.proved_in_candidate_scene,...review.partial,...review.missing].sort(),required.slice().sort(),'ST-C03 requirements separated');
eq(review.status,'incomplete_not_activated');eq(review.missing,['both_modes_unavailable_verified']);
for(const c of d.contract_review) {
 ok(c.closure.length>100&&c.route_specific.length===3,c.entry+' concrete closure');
 eq(c.route_specific.map(v=>v.split(':')[0]).sort(),d.exits.filter(x=>x.entry===c.entry).map(x=>x.id).sort(),c.entry+' all three tracked');
}
console.log('PASS: '+count+' assertions; 4 exact audited inputs, 8 decision blocks, 16 transitions, 12 replayed candidate continuations; no active endings, crossings, opening or confirmed live alignment.');
