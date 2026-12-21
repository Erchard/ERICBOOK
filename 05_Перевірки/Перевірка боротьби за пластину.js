'use strict';
// Мінімальне середовище — Node.js, без зовнішніх пакетів.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8')),clone=x=>JSON.parse(JSON.stringify(x)),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x),'utf8').digest('hex');
let checked=0;const eq=(a,b,m)=>{assert.deepStrictEqual(a,b,m);checked++;},ok=(v,m)=>{assert.ok(v,m);checked++;};
const G='03_Граф/',d=read(G+'Підграф боротьби за пластину.json'),audit=read(G+'Реєстр ранніх кульмінацій.json'),previous=read(G+'Підграф внутрішньої зали I.json'),old=read(G+'Підграф підземних Сходів IV.json');
const R='CH-01',S='CH-05',I='ST-PER-01',V='ANT-01',Q='NPC-11',F='OP-WARDEN-01',T='BG-PER-01',O='ST-O',W='ST-W',Gg='ST-G',P='ST-P',C='ST-C',L='LOC-01',A='LOC-05';
const actors=new Set([R,S,I,V,Q,F,T]),entryIds=['ST-JX005','ST-JX008'];
eq(d.entries.map(x=>x.id),entryIds);eq(audit.packages.find(p=>p.id==='8.4а.2б.5в').members,entryIds);
eq(d.stats,{entries:2,nodes:2,edges:4,exits:4,open_interfaces:3,conditional_local:1,activated_endings:0,activated_crossings:0,canon_facts:61});
eq(read('01_Канон/Факти.json').facts.length,61);eq(read('02_Драматургія/Модель фіналів.json').endings.length,25);
eq(d.nodes.length,2);eq(d.edges.length,4);eq(d.exits.length,4);eq(d.route_manifest.length,4);
const ids=[...d.nodes,...d.edges,...d.exits].map(x=>x.id);
eq(new Set(ids).size,ids.length,'new ID uniqueness');
for(const p of fs.readdirSync(path.join(root,G)).filter(n=>n.startsWith('Підграф')&&n.endsWith('.json')&&n!=='Підграф боротьби за пластину.json')){
 const z=read(G+p),past=new Set([...(z.nodes||[]),...(z.edges||[]),...(z.exits||[])].map(x=>x.id));ok(ids.every(id=>!past.has(id)),p+' collision');
}
const geom=new Map([['ST-O|ST-W',0],['ST-W|ST-G',0],['ST-G|ST-P',0],['ST-P|ST-C',0],['LOC-01|ST-O',1],['LOC-01|LOC-02',1],['LOC-02|LOC-03',2],['LOC-03|LOC-04',2],['LOC-04|LOC-05',2]]);
const allowed=new Set(['condition','restraint','access','inner_anchor','outer_anchor','throat','physical_door_P_C','orest','alert','enemy_plate_awareness','resources','possible_crossing','local_outcome']);
const loc=(p,site,day)=>{p.site=site.startsWith('ST-')?'LOC-09':site;p.zone=site;p.last_proven_day=day;};
function replay(initial,edge){
 const s=clone(initial);let now=s.day,blocked=false;
 for(const ev of edge.events){
  if(ev.type==='move'){
   ok(Number.isInteger(ev.depart)&&Number.isInteger(ev.arrive)&&ev.depart>=now&&ev.arrive>=ev.depart,edge.id+' calendar');
   const dist=geom.get(ev.from+'|'+ev.to)??geom.get(ev.to+'|'+ev.from);
   ok(dist!==undefined,edge.id+' actual road');
   if(ev.actors.includes(Q)&&ev.from===O&&ev.to===L){eq(ev.arrive-ev.depart,2,'exhausted rescue journey');ok(ev.why.includes('перепочинок'));eq(s.restraint[Q],'free_wrists_and_post_in_W');}
   else eq(ev.arrive-ev.depart,dist,edge.id+' nominal actual duration');
   if(blocked)ok(ev.from!==Gg&&ev.to!==Gg,edge.id+' never cross confirmed rockfall');
   ok(ev.actors.length>0&&new Set(ev.actors).size===ev.actors.length);
   for(const p of ev.actors){
    ok(actors.has(p));eq(s.positions[p],ev.from,edge.id+' movement start '+p);eq(s.positionDays[p],ev.depart,edge.id+' fresh actor start '+p);
    if(p===Q)ok(!s.restraint[Q].includes('fastened_to_post'),'no movement while tethered');
    s.positions[p]=ev.to;s.positionDays[p]=ev.arrive;
   }
   if(ev.actors.includes(s.plate.holder)){ok(ev.actors.includes(s.plate.box_holder),'box and actual plate move together');eq(s.plate.placement,'closed_box_in_custody');loc(s.plate,ev.to,ev.arrive);}
   now=ev.arrive;ok(ev.why.length>12);
  }else if(ev.type==='author_frame'){
   ok(ev.day>=now&&ev.why.length>15);
   for(const p of ev.actors){ok(actors.has(p));eq(s.positions[p]??s.prior_last_seen[p]?.site,ev.site,'fresh independently shown site');s.positions[p]=ev.site;s.positionDays[p]=ev.day;}
   if(ev.actors.includes(s.plate.holder))loc(s.plate,ev.site,ev.day);now=ev.day;
  }else if(ev.type==='knowledge'){
   ok(ev.day>=now&&ev.fact.length>15&&ev.source.length>8);
   ok(actors.has(ev.observer));eq(s.positions[ev.observer],ev.site,'witness present');
   if(ev.from_actor){ok(actors.has(ev.from_actor));eq(s.positions[ev.from_actor],ev.site,'speaker present');s.positionDays[ev.from_actor]=ev.day;}
   s.positionDays[ev.observer]=ev.day;s.knowledge_events.push(clone(ev));now=ev.day;
  }else if(ev.type==='change'){
   const keys=ev.path.split('.');ok(allowed.has(keys[0])&&ev.why.length>12,edge.id+' supported physical change');
   let p=s;for(const k of keys.slice(0,-1)){ok(Object.hasOwn(p,k),edge.id+' state path');p=p[k];}p[keys.at(-1)]=clone(ev.value);
   if(ev.path==='throat'&&ev.value.includes('blocked_by_rockfall')){blocked=true;ok(s.evidence.some(x=>x.topic==='rockfall'),'rockfall witnessed before block');eq(s.positions[V],P);eq(s.positions[F],P);}
  }else if(ev.type==='enemy'||ev.type==='evidence'){
   ok(ev.day>=now&&ev.fact.length>15);s[ev.type==='enemy'?'enemy_progress':'evidence'].push(clone(ev));now=ev.day;
  }else if(ev.type==='plate_transfer'){
   ok(ev.day>=now&&ev.why.length>20);eq(s.plate.holder,ev.from);eq(s.plate.box_holder,ev.from);eq(s.plate.placement,'closed_box_in_custody');
   for(const p of [ev.from,ev.to]){eq(s.positions[p],ev.site);eq(s.positionDays[p],ev.day);}
   if(ev.to===S){eq(ev.from,R);eq(ev.permission,'safe_withdrawal_only');eq(ev.site,O);eq(s.plate.permission,'research_and_safe_withdrawal_only');}
   else {eq(ev.to,T);ok([R,S].includes(ev.from));eq(ev.site,A);eq(ev.permission,'owner_custody_after_return');eq(ev.day,22);}
   s.plate.holder=ev.to;s.plate.box_holder=ev.to;s.plate.permission=ev.permission;s.plate.scope=ev.scope;loc(s.plate,ev.site,ev.day);s.plate_custody_events.push(clone(ev));now=ev.day;
  }else if(ev.type==='plate_view'){
   ok(ev.day>=now&&ev.why.length>20);eq(s.plate.holder,ev.actor);eq(s.plate.box_holder,ev.actor);eq(s.positions[ev.actor],ev.site);eq(s.positionDays[ev.actor],ev.day);ok(['open','close'].includes(ev.action));
   eq(s.plate.placement,ev.action==='open'?'closed_box_in_custody':'open_box_in_custody_not_seated');
   s.plate.placement=ev.action==='open'?'open_box_in_custody_not_seated':'closed_box_in_custody';loc(s.plate,ev.site,ev.day);s.plate_custody_events.push(clone(ev));now=ev.day;
  }else throw Error('unhandled event '+ev.type);
  eq(s.plate.legal_owner,T,'never transfer legal ownership');eq(s.plate.verified,true);eq(s.gate,'not_opened');eq(s.practice,'not_demonstrated');
 }
 ok(now<=edge.day);s.day=edge.day;s.focus=edge.focus;s.choices.push({edge:edge.id,price:edge.price});return s;
}
const reached=new Set();
for(const entry of d.entries){
 const x=old.exits.find(x=>x.id===entry.id),m=old.route_manifest.find(x=>x.route===entry.id),r=audit.routes.find(x=>x.id===entry.id),s=x.state,z=entry.initial_state;
 eq(entry.source_file,G+'Підграф підземних Сходів IV.json');
 eq(entry.source_exit,x,'exact parent, including knowledge and permission');eq(entry.source_manifest_sha256,hash(m));eq(entry.audit_state_sha256,hash(s));eq(entry.audit_state_sha256,r.source.state_sha256);
 for(const k of ['positions','positionDays','condition','restraint','plate','access','gate','inner_anchor','outer_anchor','throat','physical_door_P_C','core','practice','orest','kit_inherited','alert','enemy_plate_awareness'])eq(z[k],s[k],entry.id+' initial '+k);
 eq(z.prior_last_seen[T].day,5);eq(z.prior_last_seen[T].site,A);ok(s.source_knowledge_inherited.some(t=>t.includes('Талем→Рута T5')));
 const rootNode=d.nodes.find(n=>n.id===entry.start);eq(rootNode.state,z);eq(rootNode.day,z.day);eq(rootNode.focus,z.focus);ok(rootNode.scene.length>250);
 const options=d.edges.filter(e=>e.from===rootNode.id);eq(options.length,2);ok(options[0].label!==options[1].label);
 for(const e of options){
  eq(e.entry,entry.id);eq(e.terminal,false);ok(e.action.length>500&&e.price.length>60);
  const end=d.exits.find(x=>x.id===e.to),manifest=d.route_manifest.find(x=>x.route===e.to);ok(end&&!reached.has(end.id));reached.add(end.id);
  const result=replay(z,e);eq(end.state,result,e.id+' independent replay');eq(end.entry,entry.id);eq(end.day,result.day);eq(end.focus,result.focus);eq(end.terminal,false);eq(end.active_ending,null);eq(end.active_crossing,null);ok(end.remaining_requirements.length>=3);
  eq(manifest,{route:end.id,entry:entry.id,origin_manifest_sha256:entry.source_manifest_sha256,origin_state_sha256:entry.audit_state_sha256,node_path:[rootNode.id],edge_path:[e.id],day:end.day,state:result,terminal:false,candidate_ending:end.candidate_ending});
  eq(result.core,s.core,'no invented core');eq(result.plate.legal_owner,T);eq(result.plate.placement,'closed_box_in_custody');ok(Object.values(result.positionDays).every(t=>t<=end.day));
 }
}
eq(reached.size,4);
// Талемова пряма згода на аварійне вивезення — не вивід з назви поля.
const early=read(G+'Підграф ранніх Сходів.json'),ax=early.route_manifest.find(x=>x.route==='ST-AX016');
ok(ax,'exact inherited ST-AX016 manifest');
const earlyPath=early.edges.filter(e=>ax.edge_path.includes(e.id));
ok(earlyPath.some(e=>JSON.stringify(e).includes('Сейрі')&&JSON.stringify(e).includes('вивезення')),'permission in originating path');
const st=id=>d.exits.find(x=>x.id===id).state,ex=id=>d.exits.find(x=>x.id===id);
let x=st('ST-LX001');eq(x.day,22);eq(x.positions[R],A);eq(x.positions[S],A);eq(x.positions[T],A);eq(x.plate.holder,T);eq(x.plate.zone,A);eq(x.plate.permission,'owner_custody_after_return');eq(x.plate_custody_events.filter(e=>e.type==='plate_transfer').map(e=>[e.from,e.to]),[[R,T]]);
eq(x.positionDays[I],15);eq(x.positionDays[Q],14);eq(x.positions[Q],C);eq(x.restraint[R],'free');ok(!x.knowledge_events.some(e=>e.observer===V&&e.day>14),'Varek cannot know actual destination');
let y=st('ST-LX002');eq(y.day,22);eq(y.positions[R],W);eq(y.positionDays[R],14);eq(y.positions[Q],W);eq(y.restraint[R],'detained_W_by_Varek_and_form');eq(y.positions[S],A);eq(y.positionDays[I],15);
eq(y.plate.holder,T);eq(y.plate.permission,'owner_custody_after_return');eq(y.plate_custody_events.filter(e=>e.type==='plate_transfer').map(e=>[e.from,e.to,e.site,e.day]),[[R,S,O,14],[S,T,A,22]]);
ok(!y.knowledge_events.some(e=>e.observer===S&&e.fact.includes('Орест у W')),'Seyra does not know author/Ruta W');
const er=d.edges.find(e=>e.id==='ST-LE003'),es=d.edges.find(e=>e.id==='ST-LE004');
// Незалежні події Варека однакові; подорож героїнь не спричиняє обвал.
for(const type of ['enemy','evidence','plate_view']){
 eq(er.events.filter(e=>e.type===type),es.events.filter(e=>e.type===type),'independent '+type);
}
const antagonistMoves=e=>e.events.filter(e=>e.type==='move'&&(e.actors.includes(V)||e.actors.includes(F)));
eq(antagonistMoves(er),antagonistMoves(es),'independent physical progress');
for(const id of ['ST-LX003','ST-LX004']){
 const t=st(id);eq(t.plate.holder,V);eq(t.plate.box_holder,V);eq(t.plate.zone,P);eq(t.plate.site,'LOC-09');eq(t.plate.last_proven_day,16);eq(t.plate.permission,'forcible_no_permission');
 eq(t.positions[V],P);eq(t.positions[F],P);eq(t.positionDays[V],16);eq(t.positionDays[F],16);
 eq(t.physical_door_P_C,'ordinary_latch_discovered_opened_by_Varek_T15_author_only');eq(t.throat,'G_known_passage_blocked_by_rockfall_T16_no_immediate_safe_crossing');
 eq(t.access.G,[]);eq(t.access.P,[]);eq(t.access.C,[]);eq(t.inner_anchor,'candidate_visible_common_base_author_T15_not_proven_unique');
 ok(t.knowledge_events.every(k=>!(k.observer===R||k.observer===S)||k.site!==C),'no heroine in C');
 eq(t.plate_custody_events.map(e=>[e.action,e.actor,e.site,e.day]),[['open',V,C,15],['close',V,C,15]],'actual physical inspection only');
}
x=st('ST-LX003');eq(x.day,22);eq(x.positions[R],A);eq(x.positions[S],A);eq(x.positions[Q],W);eq(x.positionDays[Q],16);eq(x.restraint[Q],'bound_wrists_fastened_to_post_W');eq(x.access.W,[]);
ok(!x.knowledge_events.some(e=>[R,S,T,I].includes(e.observer)&&e.day>=16&&/G засип|обвал|T16 на P/.test(e.fact)),'no remote rockfall knowledge');ok(!x.plate_custody_events.some(e=>e.type==='plate_transfer'));
y=st('ST-LX004');eq(y.day,18);for(const p of [R,S,I,Q]){eq(y.positions[p],L);eq(y.positionDays[p],18);}
eq(y.restraint[Q],'free_wrists_and_post_in_W');eq(y.condition[Q],'exhausted_sore_wrists_can_walk_with_support');eq(y.orest,'rescued_safe_LOC01_T18');eq(y.access.W,[R,S]);eq(y.access.P,[]);eq(y.access.C,[]);
ok(y.knowledge_events.some(e=>e.observer===R&&e.day===18&&e.from_actor===Q&&/не знає долі Варека/i.test(e.fact)));
const c=ex('ST-LX004'),req=read(G+'Передумови Сходів.json').contracts.find(x=>x.id==='ST-C04').required;
eq(c.kind,'conditional_local_ending');eq(c.candidate_ending,'END-11');eq(c.contract,'ST-C04');eq(Object.keys(c.proof).sort(),req.slice().sort());eq(c.status,'conditional_pending_contract_and_length_review');
for(const v of Object.values(c.proof)){ok(v.status.startsWith('candidate_scene_demonstrated'));ok(v.evidence.length>60);}
eq(d.exits.filter(e=>e.kind==='interface').length,3);eq(d.exits.filter(e=>e.kind==='conditional_local_ending').length,1);
eq(d.exits.filter(e=>e.state.possible_crossing?.startsWith('X-06')).length,3);
eq(new Set(d.route_manifest.map(m=>hash(m.state))).size,4);
eq(d.frontier_balance.open_before,previous.frontier_balance.open_frontier);
eq(d.frontier_balance.open_frontier,d.frontier_balance.open_before-2+d.stats.open_interfaces);
eq(d.frontier_balance,{open_before:67,original_open_developed:2,original_open_remaining:53,prior_new_open:12,new_open:3,open_frontier:68,prior_conditional_local:1,new_conditional_local:1,conditional_local_total:2});
console.log('PASS: '+checked+' assertions; 2 exact audited inputs, 4 replayed trajectories; 2 material returns, 1 actual rescue, 3 open interfaces and 1 conditional END-11; no active ending, crossing or magical opening.');
