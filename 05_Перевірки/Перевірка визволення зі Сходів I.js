'use strict';
// Незалежне відтворення переходів: Node.js, без генератора та зовнішніх бібліотек.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8')),clone=x=>JSON.parse(JSON.stringify(x)),digest=x=>crypto.createHash('sha256').update(JSON.stringify(x),'utf8').digest('hex');
let checks=0;const eq=(x,y,m)=>{assert.deepStrictEqual(x,y,m);checks++},ok=(x,m)=>{assert.ok(x,m);checks++};
const G='03_Граф/',name='Підграф визволення зі Сходів I.json',d=read(G+name),audit=read(G+'Реєстр ранніх кульмінацій.json'),old=read(G+'Підграф підземних Сходів I.json'),prior=read(G+'Підграф боротьби за пластину.json');
const T='CH-02',Q='NPC-11',I='ST-PER-01',V='ANT-01',F='OP-WARDEN-01',A='BG-PER-01',H='ST-PER-03',O='ST-O',W='ST-W',L='LOC-01',K='LOC-02',B='LOC-03',D='LOC-04',C='LOC-05';
const allowedActors=new Set([T,Q,I,V,F,A,H]),entries=['ST-BX001','ST-BX007'],next=['ST-BX008','ST-EX010'];
eq(d.stage,'8.4а.2б.5г.1');eq(d.entries.map(e=>e.id),entries);
eq(audit.packages.find(p=>p.id==='8.4а.2б.5г').members,[...entries,...next]);
eq(d.stats,{entries:2,nodes:2,edges:4,exits:4,open_interfaces:4,conditional_local:0,activated_endings:0,activated_crossings:0,canon_facts:61});
eq(read('01_Канон/Факти.json').facts.length,61);eq(read('02_Драматургія/Модель фіналів.json').endings.length,25);
eq([d.nodes.length,d.edges.length,d.exits.length,d.route_manifest.length],[2,4,4,4]);
eq(d.entities.map(x=>x.id),[H]);eq(d.entities[0].status,'branch_local_candidate_not_canon');eq(d.entities[0].scope,['ST-MX003']);
const all=[...d.nodes,...d.edges,...d.exits].map(x=>x.id);eq(new Set(all).size,all.length,'unique new IDs');
for(const p of fs.readdirSync(path.join(root,G)).filter(x=>x.startsWith('Підграф')&&x.endsWith('.json')&&x!==name)){
 const z=read(G+p),ids=new Set([...(z.nodes||[]),...(z.edges||[]),...(z.exits||[])].map(x=>x.id));ok(all.every(x=>!ids.has(x)),p+' IDs do not collide');ok(!JSON.stringify(z).includes(H),p+' new branch-local witness not already defined');
}
const base=new Map([[O+'|'+W,0],[L+'|'+O,1],[L+'|'+K,1],[K+'|'+B,2],[B+'|'+D,2],[D+'|'+C,2]]);
const mutable=new Set(['condition','restraint','orest','teren','guide','alert','resources','possible_crossing','local_outcome']);
function independentlyReplay(initial,edge){
 const s=clone(initial);let day=s.day;const moments=[];
 for(const e of edge.events){
  if(e.type==='move'){
   ok(e.actors.length>0&&new Set(e.actors).size===e.actors.length,'nonempty unique movement group');ok(Number.isInteger(e.depart)&&Number.isInteger(e.arrive)&&e.depart>=day&&e.arrive>=e.depart,'chronological travel');
   const min=base.get(e.from+'|'+e.to)??base.get(e.to+'|'+e.from);ok(min!==undefined,'only known physical edges');ok(e.arrive-e.depart>=min,'canonical travel lower bound');
   if(e.arrive-e.depart>min)ok(e.actors.includes(Q)||e.actors.includes(T)&&e.from===O,'extra days justified by weaker traveler');
   ok(e.why.length>15);for(const a of e.actors){ok(allowedActors.has(a));eq(s.positions[a],e.from,'physical departure '+a);eq(s.positionDays[a],e.depart,'fresh departure '+a);
    if(a===Q)ok(!s.restraint[Q].startsWith('bound'),'no travel while bound to bench');
    if(a===T&&s.restraint[T].startsWith('detained'))ok(e.actors.includes(V)&&e.from===W&&e.to===O&&edge.id==='ST-ME004','guarded transfer before actual release');
    s.positions[a]=e.to;s.positionDays[a]=e.arrive;
   }moments.push({actors:e.actors,from:e.from,to:e.to,depart:e.depart,arrive:e.arrive});day=e.arrive;
  }else if(e.type==='frame'){
   ok(Number.isInteger(e.day)&&e.day>=day&&e.why.length>20);
   for(const a of e.actors){ok(allowedActors.has(a));eq(s.positions[a],e.site,'frame cannot teleport');ok(s.positionDays[a]<=e.day);s.positionDays[a]=e.day;}day=e.day;
  }else if(e.type==='appear'){
   ok(Number.isInteger(e.day)&&e.day>=day&&e.why.length>30);ok([A,H].includes(e.actor),'only independently met source/helper');ok(!Object.hasOwn(s.positions,e.actor),'not a relocation');
   eq(e.site,e.actor===A?C:K);ok(Object.entries(s.positions).some(([a,p])=>[Q,T].includes(a)&&p===e.site&&s.positionDays[a]===e.day),'actual focal witness present');s.positions[e.actor]=e.site;s.positionDays[e.actor]=e.day;day=e.day;
  }else if(e.type==='knowledge'){
   ok(e.day>=day&&e.fact.length>15&&e.source.length>8);ok(allowedActors.has(e.observer));eq(s.positions[e.observer],e.site);eq(s.positionDays[e.observer],e.day,'witness dated');
   if(e.from_actor){ok(allowedActors.has(e.from_actor));eq(s.positions[e.from_actor],e.site);eq(s.positionDays[e.from_actor],e.day,'physical speaker contact');}
   s.knowledge_events.push(clone(e));day=e.day;
  }else if(e.type==='enemy'||e.type==='evidence'){
   ok(e.day>=day&&e.fact.length>20);if(e.type==='enemy'){eq(s.positions[V],W);eq(s.positionDays[V],e.day);s.enemy_progress.push(clone(e));}else s.evidence.push(clone(e));day=e.day;
  }else if(e.type==='change'){
   const parts=e.path.split('.');ok(mutable.has(parts[0])&&e.why.length>20);let p=s;for(const key of parts.slice(0,-1)){ok(Object.hasOwn(p,key));p=p[key];}
   if(e.path==='resources.witness_sketch'){
    const x=e.value;eq(x.kind,'partial_memory_mark_not_working_plate');eq(x.day,day);eq(s.positions[x.holder],L);eq(s.positionDays[x.holder],day);if(x.holder===T){eq(p[parts.at(-1)].holder,Q);eq(s.positions[Q],L);eq(s.positionDays[Q],day);ok(s.evidence.some(v=>v.topic==='sketch_transfer'));}else{eq(x.holder,Q);ok(s.evidence.some(v=>v.topic==='limited_source'));}
   }
   if(e.path==='resources.support'&&typeof e.value==='object'){for(const a of e.value.actors){eq(s.positions[a],e.value.site);eq(s.positionDays[a],e.value.day);}ok(e.value.scope.includes('only'));}
   if(e.path==='restraint.CH-02'){eq(s.positions[T],O);eq(s.positions[Q],O);eq(s.positions[V],O);eq(e.value,'free_after_actual_exchange');}
   if(e.path==='restraint.NPC-11'){eq(s.positions[Q],W);eq(s.positions[V],W);eq(s.positions[F],W);ok(s.evidence.some(v=>v.topic==='retether'));eq(e.value,'bound_to_bench_W');}
   p[parts.at(-1)]=clone(e.value);
  }else assert.fail('unexpected event '+e.type);
 }
 // An explicitly separate dated author frame may occur DURING a focal actor's multiday movement.
 for(const f of edge.parallel_frames||[]){
  eq(edge.id,'ST-ME003');eq(f.day,6);eq(f.site,W);eq(f.actors,[T,V,F]);ok(f.fact.length>60);
  const qMove=moments.find(m=>m.actors.includes(Q)&&m.from===O&&m.to===L);ok(qMove&&qMove.depart<f.day&&qMove.arrive>f.day);
  for(const a of f.actors){eq(initial.positions[a],W);ok(!moments.some(m=>m.actors.includes(a)));eq(s.positions[a],W);eq(initial.positionDays[a],5);s.positionDays[a]=f.day;}
  s.enemy_progress.push({type:'parallel_frame',...clone(f)});s.alert='Varek_holds_Teren_as_leverage_last_T6';
 }
 s.day=day;s.focus=edge.focus;s.choices.push({edge:edge.id,price:edge.price});return s;
}
for(const en of d.entries){
 const rec=audit.routes.find(x=>x.id===en.id),src=old.exits.find(x=>x.id===en.id),manifest=old.route_manifest.find(x=>x.route===en.id);
 eq(en.source_exit,src);eq(en.source_file,rec.source.file);eq(digest(src),rec.source.exit_sha256);eq(digest(src.state),en.audit_state_sha256);eq(en.audit_state_sha256,rec.source.state_sha256);eq(digest(manifest),en.source_manifest_sha256);eq(en.source_manifest_sha256,rec.source.manifest_sha256);
 const s=en.initial_state;
 for(const k of ['day','positions','plate','access','gate','inner_anchor','outer_anchor','throat','practice','C_access','author_unknown','orest','teren','guide','alert','known_orest_inherited'])eq(s[k],src.state[k],en.id+' inherit '+k);
 eq(s.positionDays,Object.fromEntries(Object.keys(s.positions).map(k=>[k,src.day])));
 for(const [k,v] of Object.entries(src.state.condition))eq(s.condition[k],v);
 if(en.id===entries[1])eq(s.condition[Q],'exhausted_can_walk_source_ST-B008');else eq(s.condition,src.state.condition);
 eq(s.restraint[Q],'free_from_prior_tether');eq(s.restraint[T],en.id===entries[0]?'free':'detained_under_guard_not_bound_confirmed');
 eq(s.focus,en.id===entries[0]?T:Q);eq(s.kit_inherited,src.state.kit);eq(s.knowledge_events,[]);eq(s.evidence,[]);eq(s.enemy_progress,[]);eq(s.choices,[]);
 const n=d.nodes.find(x=>x.id===en.start);eq(n.state,s);eq(n.entry,en.id);eq(n.day,src.day);eq(n.focus,s.focus);ok(n.scene.length>260);
 const edges=d.edges.filter(x=>x.from===n.id);eq(edges.length,2);eq(new Set(edges.map(x=>x.label)).size,2);
 for(const e of edges){
  eq(e.entry,en.id);eq(e.terminal,false);ok(e.action.length>350&&e.price.length>50);
  const out=d.exits.find(x=>x.id===e.to),m=d.route_manifest.find(x=>x.route===e.to);ok(out&&m);
  const final=independentlyReplay(s,e);eq(final,out.state,e.id+' exact replay');eq(final,m.state,e.id+' manifest');
  eq(m.entry,en.id);eq(m.origin_state_sha256,en.audit_state_sha256);eq(m.origin_manifest_sha256,en.source_manifest_sha256);eq(m.node_path,[n.id]);eq(m.edge_path,[e.id]);eq(m.day,final.day);eq(out.entry,en.id);eq(out.day,e.day);eq(out.focus,e.focus);
  for(const o of [m,out]){eq(o.terminal,false);eq(o.candidate_ending,null);}eq(out.active_ending,null);eq(out.active_crossing,null);eq(out.kind,'interface');eq(out.next,'8.4а.2б.5к.3');ok(out.remaining_requirements.length>=3);
  for(const k of ['plate','gate','inner_anchor','outer_anchor','throat','practice','C_access','access','author_unknown','kit_inherited'])eq(final[k],s[k],'unchanged '+k);
  eq(final.plate.verified,false);eq(final.gate,'not_opened');eq(final.practice,'not_demonstrated');ok(!Object.values(final.positions).some(p=>['ST-G','ST-P','ST-C'].includes(p)));
  for(const [a,p] of Object.entries(final.positions)){ok(allowedActors.has(a));ok(typeof p==='string');ok(Number.isInteger(final.positionDays[a])&&final.positionDays[a]<=out.day);}
  eq(final.possible_crossing,out.development_target);ok(final.local_outcome.length>20);ok(new Set(final.choices.map(x=>x.edge)).size===1);
 }
}
const [a,b,c,e]=d.exits.map(x=>x.state);
// Distinct source outcomes, no conflation with recovered/verified plate.
eq([a.day,b.day,c.day,e.day],[14,16,11,7]);eq(a.positions[T],C);eq(a.positions[Q],L);eq(a.positionDays[Q],7);eq(a.resources.witness_sketch.holder,T);eq(a.positions[A],C);eq(a.positionDays[A],14);
eq(b.positions[T],C);eq(b.positions[Q],C);eq(b.positionDays[Q],16);eq(b.resources.witness_sketch.holder,Q);eq(b.positions[A],C);eq(b.positionDays[A],16);
eq(a.enemy_progress,b.enemy_progress);eq(a.positionDays[V],6);eq(b.positionDays[V],6);ok(!a.knowledge_events.some(x=>x.from_actor===V));ok(!b.knowledge_events.some(x=>x.from_actor===V));
eq(a.resources.report,'indirect_Orest_T6_testimony_and_sketch_presented_Talem_T14');eq(b.resources.report,'direct_Orest_witness_and_sketch_presented_Talem_T16');
eq(a.orest,'safe_LOC01_last_T7_declined_expedition');eq(b.orest,'free_voluntary_witness_trip_only');
ok(a.knowledge_events.some(x=>x.observer===A&&x.from_actor===T&&x.day===14));ok(b.knowledge_events.some(x=>x.observer===A&&x.from_actor===Q&&x.day===16));
eq(c.positions[Q],L);eq(c.positionDays[Q],11);eq(c.positions[T],W);eq(c.positionDays[T],6);eq(c.condition[T],'rib_contusion');eq(c.restraint[T],'detained_under_guard_not_bound_confirmed');
eq(c.positions[H],L);eq(c.positionDays[H],11);eq(c.resources.support.actors,[H,I]);eq(c.resources.support.scope,'escort_and_external_recon_only');ok(!c.knowledge_events.some(x=>x.site===W));ok(!c.knowledge_events.some(x=>x.observer===I&&x.day<7));
eq(e.positions[T],L);eq(e.positionDays[T],7);eq(e.condition[T],'rib_contusion');eq(e.restraint[T],'free_after_actual_exchange');eq(e.positions[Q],W);eq(e.positionDays[Q],5);eq(e.restraint[Q],'bound_to_bench_W');
eq(e.resources.support.actors,[I]);ok(!e.knowledge_events.some(x=>x.site===W));ok(e.evidence.some(x=>x.topic==='retether'));eq(e.orest,'captive_bound_W_last_T5_voluntary_exchange_not_consent_to_magic');ok(e.knowledge_events.some(x=>x.observer===I&&x.day===7));
for(const z of [a,b,e])ok(!Object.hasOwn(z.positions,H),'helper introduced only MX003');eq(c.resources.witness_sketch,'not_created');eq(e.resources.witness_sketch,'not_created');
eq(new Set(d.exits.map(x=>digest(x.state))).size,4);eq(new Set(d.exits.map(x=>x.development_target)).size,4);
eq(d.frontier_balance.open_before,prior.frontier_balance.open_frontier);eq(d.frontier_balance.original_open_remaining,prior.frontier_balance.original_open_remaining-2);eq(d.frontier_balance.prior_new_open,prior.frontier_balance.prior_new_open+prior.frontier_balance.new_open);
eq(d.frontier_balance.open_frontier,d.frontier_balance.open_before-d.entries.length+d.exits.length);eq(d.frontier_balance.open_frontier,d.frontier_balance.original_open_remaining+d.frontier_balance.prior_new_open+d.frontier_balance.new_open);eq(d.frontier_balance.conditional_local_total,prior.frontier_balance.conditional_local_total);
console.log('PASS: '+checks+' assertions; 2 exact audited inputs, 4 independently replayed open routes; two distinct source contacts, two distinct real safe exits/dependent captive states; no active ending, crossing or magic.');
