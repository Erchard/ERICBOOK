'use strict';
// ERICBOOK 8.4а.2б.4 — незалежне відтворення руху та фізичного володіння, Node.js без пакетів.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8').replace(/^\uFEFF/,'');
const json=p=>JSON.parse(read(p)),g=json('03_Граф/Підграф підземних Сходів IV.json'),u=json('03_Граф/Підграф ранніх Сходів.json');
const prior=['I','IIа','IIб','III'].map(x=>json('03_Граф/Підграф підземних Сходів '+x+'.json'));
const canon=json('01_Канон/Факти.json'),catalog=json('02_Драматургія/Модель фіналів.json'),md=read('03_Граф/Макрограф підземних Сходів IV.md'),map=read('01_Канон/Карта локацій.md');
const R='CH-01',S='CH-05',H='ST-PER-01',V='ANT-01',N='NPC-11',F='OP-WARDEN-01',O='ST-O',W='ST-W',G='ST-G',P='ST-P',C='ST-C',L='LOC-01',K='LOC-02';
const A='ST-AX015',B='ST-AX016',actors=[R,S,H,V,N,F],loc=x=>x.startsWith('ST-')?'LOC-09':x;
let checks=0;const check=(ok,msg)=>{checks++;if(!ok)throw Error('FAIL ['+checks+'] '+msg)};
const clone=x=>JSON.parse(JSON.stringify(x));
const norm=x=>Array.isArray(x)?x.map(norm):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,norm(x[k])])):x;
const eq=(a,b,msg)=>check(JSON.stringify(norm(a))===JSON.stringify(norm(b)),msg);
const uniq=(a,msg)=>check(new Set(a).size===a.length,msg),by=(a,k='id')=>Object.fromEntries(a.map(x=>[x[k],x]));
const U=by(u.exits),UM=by(u.route_manifest,'route'),D=by(g.nodes),X=by(g.exits),M=by(g.route_manifest,'route');
eq(g.partition,prior[3].partition,'partition preserved');
const inputs=prior.flatMap(x=>x.entries.map(a=>a.id)).concat(g.entries.map(x=>x.id));
uniq(inputs,'all 16 upstream IDs used once');
eq([...inputs].sort(),Object.keys(U).sort(),'no early input omitted');
eq(g.entries.map(x=>x.id),[A,B],'two exact real-plate inputs');
check(canon.facts.length===61&&g.canon_facts_at_build===61&&catalog.endings.length===25,'canon/catalog unchanged');
for(const id of ['MAG-011','MAG-012'])check(canon.facts.some(x=>x.id===id&&x.status==='approved'),'approved '+id);
for(const p of g.sources)check(fs.existsSync(path.join(root,p)),'source exists '+p);
check(map.includes('LOC-01')&&map.includes('LOC-02')&&map.includes('LOC-09'),'road location references');
check(g.entries.length===2&&g.nodes.length===6&&g.edges.length===12&&g.exits.length===8&&g.route_manifest.length===8,'exact dimensions');
const ids=[...g.nodes,...g.edges,...g.exits].map(x=>x.id);uniq(ids,'unique package identifiers');
const used=new Set([u,...prior].flatMap(p=>[...p.nodes,...p.edges,...p.exits].map(x=>x.id)));check(ids.every(x=>!used.has(x)),'previous IDs preserved');
uniq(g.route_manifest.map(p=>p.route),'one manifest per exit');
for(const n of g.nodes){check(!n.terminal&&g.edges.filter(e=>e.from===n.id).length===2,'two alternatives '+n.id);check(md.includes(n.id+' — '+n.title),'prose node '+n.id)}
for(const e of g.edges){check(D[e.from]&&(D[e.to]||X[e.to])&&!e.terminal&&e.label&&e.action,'valid edge '+e.id);check(md.includes(e.id+' — '+e.label+' → '+e.to)&&md.includes(e.action),'choice and action in human document '+e.id)}
for(const x of g.exits){check(!x.terminal&&x.kind==='interface'&&x.candidate_ending===null&&x.next&&x.price,'open exit '+x.id);check(g.edges.filter(e=>e.to===x.id).length===1&&!g.edges.some(e=>e.from===x.id),'no merged or silently extended exit')}
const local=new Set(['ST-O|ST-W','ST-W|ST-O','ST-W|ST-G','ST-G|ST-W','ST-G|ST-P','ST-P|ST-G','ST-P|ST-C','ST-C|ST-P']),road=new Set(['ST-O|LOC-01','LOC-01|ST-O','LOC-01|LOC-02','LOC-02|LOC-01']);
function inv(s,en,at){
 const p=U[en.id],z=s.plate;
 eq(s.plate_inherited,p.plate,at+' inherited plate exact');
 eq(s.source_knowledge_inherited,p.knowledge,at+' inherited knowledge exact');
 eq(s.known_orest_inherited,p.known_orest,at+' inherited Orest evidence exact');
 eq(s.offstage_last_seen,p.offstage_last_seen,at+' offstage evidence unchanged');
 eq(s.condition,p.condition,at+' no imported/healed injury');
 eq(s.kit_inherited,p.kit,at+' no invented kit transfer');
 eq(s.author_unknown,{isara:p.author_state.isara,master_workers:p.author_state.master_workers,other_forms:p.author_state.other_forms},at+' absent characters not invented');
 check(Object.keys(s.positions).length===6&&actors.every(a=>s.positions[a]),at+' only exact party and enemy actors');
 check(z.verified&&z.legal_owner==='BG-PER-01'&&[R,S,V].includes(z.holder)&&[R,S,V].includes(z.box_holder),at+' one genuine plate and physical box, lender unchanged');
 check(z.zone===s.positions[z.holder]&&z.site===loc(z.zone)&&z.last_proven_day<=s.day,at+' plate located with controller, date');
 if(z.placement==='closed_box_in_custody')check(z.box_holder===z.holder,at+' box and plate together');
 if(z.placement==='laid_in_recess_unlatched_not_verified')check(z.holder===V&&z.zone===C&&z.box_holder===R&&s.positions[R]===C,at+' rough placement distinct from ownership or box seizure');
 if(z.holder===V)check(en.id===B&&z.permission==='forcible_no_permission'&&z.scope==='enemy_physical_custody_no_ownership_transfer',at+' coercion not agreement');
 else{check(z.holder===p.plate.holder&&z.permission===p.plate.permission&&z.scope===p.plate.scope,at+' delegated rights unchanged; no invented voluntary transfer')}
 check(s.gate==='not_opened'&&s.practice==='not_demonstrated'&&['not_placed_or_verified','empty_recess_no_core_placed'].includes(s.core),at+' no gate activation, no actual core/competency');
 check(s.access.C.length===0||en.id===B,at+' C not imported to divided group');
 if(s.access.C.length){eq(s.access.C,[R,S],at+' only actual C observers');eq(s.access.P,[R,S],at+' P attained');eq(s.access.G,[R,S],at+' crossed G');check(s.physical_door_P_C==='ordinary_stone_latch_opened_and_crossed'&&s.inner_anchor==='candidate_visible_common_base_not_proven_unique',at+' ordinary door, no proved unique inner anchor')}
 else check(s.physical_door_P_C==='not_located_or_opened'&&s.inner_anchor==='unverified',at+' no inner evidence');
 check(s.orest.startsWith('captive')&&s.restraint[N].startsWith('bound_wrists'),at+' Orest not magically rescued');
 for(const a of [R,S,H])if(s.restraint[a].startsWith('detained_'))check(s.positions[a]===s.restraint[a].split('_')[1].replace('C','ST-C').replace('W','ST-W'),at+' physical detention '+a);
}
function init(en){
 const p=U[en.id],m=UM[en.id],s=D[en.root].state;
 eq(en.prior_exit,p,'exact prior exit '+en.id);eq(en.prior_route_manifest,m,'exact prior route '+en.id);
 const pos={...p.positions,[V]:W,[N]:W,[F]:W};
 eq(s.positions,pos,'root staged actor positions');
 eq(s.positionDays,Object.fromEntries(Object.keys(pos).map(a=>[a,p.day])),'root date attribution');
 eq(s.plate,{...p.plate,zone:pos[p.plate.holder],box_holder:p.plate.holder,placement:'closed_box_in_custody',legal_owner:'BG-PER-01'},'root genuine plate no transfer');
 eq(s.plate_events,[],'no invented events at root');eq(s.knowledge_events,[],'no root knowledge leak');eq(s.orest_observations,[],'no invented fresh Orest observation');
 eq(s.access,{W:[],G:[],P:[],C:[]},'zero inherited local access');
 check(s.day===p.day&&s.focus===p.focus&&s.orest==='captive_W_author_bound_wrists'&&s.alert===p.enemy,'root timing/state');
 check(!g.edges.some(e=>e.to===en.root),'root independent');
 return clone(s);
}
const seenN=new Set(),seenE=new Set(),seenX=new Set(),reached=[];
function walk(en,id,s,np=[],ep=[],ms=[],ks=[],ps=[],as=[]){
 check(!seenN.has(id)&&!np.includes(id),'disjoint acyclic '+id);seenN.add(id);const n=D[id];
 check(n.entry===en.id&&n.day===s.day&&n.focus===s.focus,'node timing '+id);eq(n.state,s,'node replay '+id);inv(s,en,id);
 for(const e of g.edges.filter(x=>x.from===id)){
  check(!seenE.has(e.id),'unique traversal '+e.id);seenE.add(e.id);check(e.day>=s.day,'time forward');
  check(e.choice_kind==='perspective'?id==='ST-J001':e.choice_kind==='character_decision','perspective versus character choice');
  const z=clone(s),clock=Object.fromEntries(Object.keys(z.positions).map(a=>[a,s.day])),vis=[];
  const addVisit=(a,p,lo,hi)=>{for(let t=lo;t<=hi;t++)vis.push({a,p,t})};
  const was=(a,p,t)=>vis.some(v=>v.a===a&&v.p===p&&v.t===t);
  for(let i=0;i<=e.moves.length;i++){
   for(const q of e.plate_events.filter(q=>q.after_moves===i)){
    const p=z.plate;
    check(q.day>=s.day&&q.day<=e.day&&clock[q.actor]<=q.day&&z.positions[q.actor]===q.site&&q.reason,'plate event physical date/site '+e.id);
    check(!e.moves.slice(i).some(m=>m.actor===q.actor&&m.depart<q.day),'event before next departure');
    if(q.kind==='seize_plate'||q.kind==='seize_box'){
     check(en.id===B&&q.actor===V&&q.from_actor===R&&p.holder===R&&z.positions[R]===q.site&&clock[R]<=q.day,'actual coercive transfer co-location');
     check(!e.moves.slice(i).some(m=>m.actor===R&&m.depart<q.day),'transfer before departure');
     check(q.kind==='seize_plate'?q.site===C&&p.placement==='exposed_held_by_custodian':q.site===O&&p.placement==='closed_box_in_custody'&&p.box_holder===R,'seizure physical type');
     p.holder=V;p.permission='forcible_no_permission';p.scope='enemy_physical_custody_no_ownership_transfer';
     if(q.kind==='seize_box')p.box_holder=V;
    }else{
     check(p.holder===q.actor,'only actual custodian handles plate');
     switch(q.kind){
      case 'confirm_closed':check(p.placement==='closed_box_in_custody'&&p.box_holder===q.actor,'confirmation of physical box only');break;
      case 'display':check(p.placement==='closed_box_in_custody'&&p.box_holder===q.actor&&[O,C].includes(q.site),'display only actual box custodian');p.placement='exposed_held_by_custodian';break;
      case 'rebox':check(p.placement==='exposed_held_by_custodian'&&p.box_holder===q.actor,'same custody rebox');p.placement='closed_box_in_custody';break;
      case 'dry_lay':check(q.actor===V&&q.site===C&&p.placement==='exposed_held_by_custodian'&&p.permission==='forcible_no_permission','real loose recess placement after seizure');p.placement='laid_in_recess_unlatched_not_verified';break;
      default:throw Error('Unknown plate event '+q.kind);
     }
    }
    p.zone=q.site;p.site=loc(q.site);p.last_proven_day=q.day;z.plate_events.push(q);
   }
   if(i<e.moves.length){
    const m=e.moves[i],key=m.from+'|'+m.to;
    check(z.positions[m.actor]===m.from&&clock[m.actor]<=m.depart&&m.depart<=m.arrive&&m.arrive<=e.day,'physical actor/calendar '+e.id+' '+m.actor);
    check((local.has(key)&&m.arrive===m.depart)||(road.has(key)&&m.arrive===m.depart+1),'physical adjacency and time '+key);
    addVisit(m.actor,m.from,clock[m.actor],m.depart);z.positions[m.actor]=m.to;z.positionDays[m.actor]=m.arrive;clock[m.actor]=m.arrive;
    if(z.plate.holder===m.actor){
     check(z.plate.placement==='closed_box_in_custody'&&z.plate.box_holder===m.actor,'no movement of unboxed/placed plate without lifting');
     z.plate.zone=m.to;z.plate.site=loc(m.to);z.plate.last_proven_day=m.arrive
    }
   }
  }
  for(const a of Object.keys(z.positions))addVisit(a,z.positions[a],clock[a],e.day);
  check(e.plate_events.every(q=>Number.isInteger(q.after_moves)&&q.after_moves>=0&&q.after_moves<=e.moves.length),'event indices');
  for(const k of e.knowledge)check(was(k.observer,k.site,k.day)&&k.fact&&k.source,'physical witness '+e.id+' '+k.observer);
  for(const q of e.obs){check(was(q.observer,q.site,q.day)&&was(N,q.site,q.day),'Orest sighting co-location');check(e.knowledge.some(k=>k.observer===q.observer&&k.day===q.day&&k.site===q.site),'explicit evidence for sighting')}
  for(const a of e.access_events){check([R,S].includes(a.actor)&&['W','G','P','C'].includes(a.zone),'access actors and zones');check(e.moves.some(m=>m.actor===a.actor&&m.to==='ST-'+a.zone&&m.arrive===a.day),'actual entered zone');check(!z.access[a.zone].includes(a.actor),'access not duplicated');z.access[a.zone].push(a.actor)}
  z.knowledge_events.push(...e.knowledge);z.orest_observations.push(...e.obs);
  for(const key of Object.keys(e.patch))check(['orest','restraint','alert','enemy_plate_awareness','inner_anchor','outer_anchor','throat','physical_door_P_C','core'].includes(key),'limited patch '+key);
  Object.assign(z,clone(e.patch));z.day=e.day;z.focus=e.focus;inv(z,en,e.id);
  const p=[...np,id],q=[...ep,e.id],m=[...ms,...e.moves],k=[...ks,...e.knowledge],r=[...ps,...e.plate_events],a=[...as,...e.access_events];
  if(X[e.to]){const x=X[e.to],manifest=M[x.id];check(!seenX.has(x.id),'no merged exit');seenX.add(x.id);check(x.entry===en.id&&x.day===z.day&&x.focus===z.focus,'exit identity/time');eq(x.state,z,'state replay '+x.id);eq(manifest.origin_manifest,en.prior_route_manifest,'full inherited manifest');eq(manifest.node_path,p,'node path');eq(manifest.edge_path,q,'edge path');eq(manifest.moves,m,'movement path');eq(manifest.knowledge_events,k,'evidence trail');eq(manifest.plate_events,r,'plate trail');eq(manifest.access_events,a,'access trail');eq(manifest.state,z,'manifest state');check(manifest.route===x.id&&manifest.entry===en.id&&manifest.day===z.day&&!manifest.terminal&&manifest.candidate_ending===null,'manifest nonterminal identity');reached.push(x)}
  else walk(en,e.to,z,p,q,m,k,r,a);
 }
}
for(const en of g.entries){walk(en,en.root,init(en));check(reached.filter(x=>x.entry===en.id).length===4,'four independent paths '+en.id)}
check(seenN.size===6&&seenE.size===12&&seenX.size===8,'complete graph replay');
const x=n=>X['ST-JX'+String(n).padStart(3,'0')].state;
check(x(1).positions[R]===L&&x(1).plate.holder===S&&x(1).plate.zone===L&&x(1).plate.last_proven_day===16&&x(1).knowledge_events.some(k=>k.observer===R&&k.day===16&&k.site===L),'015 actual reunion and dated confirmation');
check(x(2).positions[R]===W&&x(2).restraint[R]==='detained_W_after_bluff'&&x(2).plate.holder===S&&x(2).plate.zone===L&&x(2).plate_events.length===0,'015 bluff not transfer');
check(x(3).positions[R]===O&&x(3).positions[H]===O&&x(3).plate.holder===S&&x(3).plate.zone===L&&x(3).knowledge_events.some(k=>k.observer===R&&k.day===16&&k.fact.includes('T15'))&&!x(3).knowledge_events.some(k=>k.observer===S&&k.day===16),'015 real message only to Ruta, no telepathy');
check(x(4).positions[S]===K&&x(4).positions[R]===O&&x(4).plate.holder===S&&x(4).plate.zone===K&&x(4).plate.permission==='safe_withdrawal_only'&&!x(4).knowledge_events.some(k=>k.observer===R),'015 withdrawal separated and not delivered to Talem');
check(x(5).access.C.length===2&&x(5).plate.holder===R&&x(5).plate.zone===O&&x(5).positions[V]===W&&x(5).positions[N]===C&&x(5).positions[F]===C&&x(5).enemy_plate_awareness==='confirmed_seen_plate_chasing_Ruta','016 real C access then unresolved pursuit');
check(x(6).plate.holder===V&&x(6).plate.box_holder===R&&x(6).plate.zone===C&&x(6).plate.placement==='laid_in_recess_unlatched_not_verified'&&x(6).practice==='not_demonstrated'&&x(6).gate==='not_opened','016 actual forced plate-only seizure and loose placement; no magic');
check(x(7).positions[R]===L&&x(7).plate.holder===R&&x(7).plate.zone===L&&x(7).plate_events.length===0&&x(7).access.C.length===0&&x(7).enemy_plate_awareness==='unidentified_box_no_location','016 withdrawal without exposing contents');
check(x(8).plate.holder===V&&x(8).plate.box_holder===V&&x(8).plate.zone===W&&x(8).plate.placement==='closed_box_in_custody'&&[R,S,H].every(a=>x(8).positions[a]===L)&&x(8).access.C.length===0,'016 box seizure outside, not imported C');
check(reached.filter(x=>x.state.plate.holder===V).length===2&&reached.filter(x=>x.state.access.C.length).length===2,'two material losses and two C traces');
eq(g.stats,{entries:2,nodes:6,edges:12,paths:8,interfaces:8,physical_C_paths:2,enemy_plate_custody_paths:2,active_END:0,remaining_early_upstream:0},'statistics exact');
// Early inventory accounting without conflating one conditional candidate with an activated ending.
const all=prior.flatMap(p=>p.exits).concat(g.exits);check(all.length===60,'60 early partial paths');
const conditional=all.filter(x=>x.kind==='conditional_local_ending');check(conditional.length===1&&conditional[0].id==='ST-BX009'&&all.filter(x=>x.kind==='interface').length===59&&all.every(x=>!x.terminal),'59 interfaces and one conditional local trajectory, none terminal');
console.log('PASS: '+checks+' assertions; 2 exact inputs, 6 nodes, 12 edges, 8 independently replayed nonterminal paths, 2 real C paths, 2 coerced seizures, 0 activated END; all 16 early inputs expanded into 60 partial paths. This is not validation of completed magic, full prose or final reachability.');
