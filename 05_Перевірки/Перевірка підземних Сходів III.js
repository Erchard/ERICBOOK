'use strict';
// ERICBOOK 8.4а.2б.3: independent replay; Node.js, no dependencies.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8').replace(/^\uFEFF/,'');
const json=p=>JSON.parse(read(p)),g=json('03_Граф/Підграф підземних Сходів III.json'),u=json('03_Граф/Підграф ранніх Сходів.json');
const prev=['I','IIа','IIб'].map(t=>json('03_Граф/Підграф підземних Сходів '+t+'.json'));
const canon=json('01_Канон/Факти.json'),catalog=json('02_Драматургія/Модель фіналів.json');
const map=read('01_Канон/Карта локацій.md'),md=read('03_Граф/Макрограф підземних Сходів III.md');
const T='CH-02',R='CH-01',S='CH-05',H='ST-PER-01',V='ANT-01',N='NPC-11',F='OP-WARDEN-01';
const O='ST-O',W='ST-W',G='ST-G',P='ST-P',L='LOC-01';
let count=0;
const check=(ok,msg)=>{count++;if(!ok)throw Error('FAIL ['+count+'] '+msg)};
const clone=x=>JSON.parse(JSON.stringify(x));
const norm=x=>Array.isArray(x)?x.map(norm):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,norm(x[k])])):x;
const eq=(a,b,msg)=>check(JSON.stringify(norm(a))===JSON.stringify(norm(b)),msg);
const uniq=(a,msg)=>check(new Set(a).size===a.length,msg);
const by=(arr,key='id')=>Object.fromEntries(arr.map(x=>[x[key],x]));
const U=by(u.exits),UM=by(u.route_manifest,'route'),B=by(g.nodes),X=by(g.exits),M=by(g.route_manifest,'route');
const inputs=['ST-AX003','ST-AX004','ST-AX013','ST-AX014'];
const partition=g.partition.flatMap(x=>x.inputs);
eq(g.partition,prev[2].partition,'same input partition as IIб');
uniq(partition,'partition unique');
eq([...partition].sort(),Object.keys(U).sort(),'partition covers all 16 inputs');
eq(g.entries.map(x=>x.id),inputs,'four exact independent entries');
const consumed=prev.flatMap(x=>x.entries.map(y=>y.id)).concat(inputs);
uniq(consumed,'no previous input repeated');
eq(Object.keys(U).filter(x=>!consumed.includes(x)).sort(),['ST-AX015','ST-AX016'],'two remaining real-plate inputs');
check(canon.facts.length===61&&g.canon_facts_at_build===61,'canonical count');
check(catalog.endings.length===25,'ending catalogue count');
for(const id of ['MAG-011','MAG-012'])check(canon.facts.some(x=>x.id===id&&x.status==='approved'),'approved mechanism '+id);
check(map.includes('LOC-01')&&map.includes('LOC-09'),'canonical road sites');
for(const p of g.sources)check(fs.existsSync(path.join(root,p)),'source exists '+p);
const all=[...g.nodes,...g.edges,...g.exits].map(x=>x.id);
uniq(all,'IDs unique in package');
const priorIds=new Set([u,...prev].flatMap(p=>[...p.nodes,...p.edges,...p.exits].map(x=>x.id)));
check(all.every(x=>!priorIds.has(x)),'no old ID overwritten');
check(g.entries.length===4&&g.nodes.length===8&&g.edges.length===16&&g.exits.length===12&&g.route_manifest.length===12,'package size');
uniq(g.route_manifest.map(x=>x.route),'one manifest per exit');
for(const n of g.nodes){check(!n.terminal&&g.edges.filter(e=>e.from===n.id).length===2,'exactly 2 choices '+n.id);check(md.includes(n.id+' — '+n.title),'node represented in prose '+n.id)}
for(const e of g.edges){check(B[e.from]&&(B[e.to]||X[e.to])&&!e.terminal&&e.label&&e.action,'edge reference '+e.id);check(md.includes(e.id+' — '+e.label+' → '+e.to)&&md.includes(e.action),'choice represented in prose '+e.id)}
for(const x of g.exits){check(!x.terminal&&x.candidate_ending===null&&x.kind==='interface'&&x.price&&x.next,'interface '+x.id);check(g.edges.filter(e=>e.to===x.id).length===1&&!g.edges.some(e=>e.from===x.id),'no artificial convergence '+x.id)}
const actors=[T,R,S,H,V,N,F],localPairs=new Set(['ST-O|ST-W','ST-W|ST-O','ST-W|ST-G','ST-G|ST-W','ST-G|ST-P','ST-P|ST-G']);
const roadPairs=new Set(['ST-O|LOC-01','LOC-01|ST-O']);
function invariants(s,en,at){
 const p=U[en.id];
 eq(s.plate,p.plate,at+' exact dated plate observation');
 check(s.plate.holder==='BG-PER-01'&&s.plate.site==='LOC-05'&&s.plate.scope==='last_confirmed_observation_not_current'&&s.plate.permission==='observed_not_transferred',at+' no item in group');
 check(s.plate.last_proven_day===(en.id==='ST-AX003'||en.id==='ST-AX004'?5:4),at+' correct plate observation day');
 eq(s.source_knowledge_inherited,p.knowledge,at+' inherited knowledge');
 eq(s.known_orest_inherited,p.known_orest,at+' inherited observation');
 eq(s.offstage_last_seen,p.offstage_last_seen,at+' offstage unchanged');
 eq(s.kit_inherited,p.kit,at+' source gear preserved');
 check(s.gate==='not_opened'&&s.inner_anchor==='unverified'&&s.practice==='not_demonstrated',at+' no magic');
 check(s.access.C.length===0&&Object.values(s.positions).every(p=>p!=='ST-C'),at+' no C');
 check(Object.keys(s.positions).every(a=>actors.includes(a))&&s.positions[N]&&s.positions[V]&&s.positions[F],at+' actors only');
 check(!s.author_unknown.isara.startsWith('LOC')&&!s.author_unknown.master_workers.startsWith('LOC')&&!s.author_unknown.other_forms.startsWith('LOC'),at+' no imported people');
 check(Object.keys(s.resources).length===2&&Object.keys(s.resources).every(k=>['archive_copy','probe'].includes(k)),at+' only mundane gear');
 check(s.resources.archive_copy.condition==='working_copy_not_plate'&&[S,R].includes(s.resources.archive_copy.holder)&&[R,V].includes(s.resources.probe.holder),at+' physical mundane custody');
 check(s.resources.probe.condition===(s.resources.probe.holder===R?'ordinary_basic_probe':'ordinary_probe_confiscated'),at+' probe status matches custody');
 check(s.access.P.length===0||en.id==='ST-AX004',at+' P not imported');
 if(s.access.P.length){eq(s.access.P,[R,S],at+' only actually admitted party saw P');eq(s.access.G,[R,S],at+' passed G before P');check(s.outer_anchor==='material_candidate_external_frame_seen_P_not_magically_verified',at+' ordinary external support only')}
 else{check(s.outer_anchor==='unverified'&&s.frame==='unverified',at+' cannot know frame without P')}
 if(s.condition[T])check(en.id==='ST-AX003'&&s.condition[T]==='painful_forearm_contusion_grip_limited',at+' no healed/imported injury');
 check(Object.keys(s.condition).every(a=>a===T),at+' no injuries imported from IIб');
 check(s.restraint[N].startsWith('bound_wrists')&&s.orest.startsWith('captive'),at+' Orest remains captive');
 for(const [a,v] of Object.entries(s.restraint)){
  if(v.includes('detained_W'))check(s.positions[a]===W,at+' captive in W '+a);
  if(v.includes('held_by_form_O'))check(s.positions[a]===O&&s.positions[F]===O,at+' guide held at O');
 }
 check(s.guide==='free_outer_guide_only'||en.id==='ST-AX014',at+' guide capture only 014');
}
function exactRoot(en){
 const p=U[en.id],s=B[en.root].state;
 eq(en.prior_exit,p,'exact upstream exit '+en.id);
 eq(en.prior_route_manifest,UM[en.id],'exact upstream route '+en.id);
 check(s.day===p.day&&s.focus===p.focus,'root day/focus');
 eq(s.positions,{...p.positions,[V]:W,[N]:W,[F]:W},'root only staged enemy/hostage');
 eq(s.positionDays,Object.fromEntries(Object.keys(s.positions).map(a=>[a,p.day])),'root dated positions');
 eq(s.condition,p.condition,'root injuries');
 eq(s.resources,{archive_copy:{holder:S,condition:'working_copy_not_plate'},probe:{holder:R,condition:'ordinary_basic_probe'}},'root explicitly allocated shared mundane gear');
 eq(s.access,{W:[],G:[],P:[],C:[]},'root access cannot be imported');
 eq(s.knowledge_events,[],'no new root knowledge');
 eq(s.orest_observations,[],'no new root observations');
 eq(s.resource_events,[],'no root resource transfer from unrelated branch');
 eq(s.author_unknown,{isara:p.author_state.isara,master_workers:p.author_state.master_workers,other_forms:p.author_state.other_forms},'offstage limits');
 check(s.orest==='captive_W_author_bound_wrists'&&s.frame==='unverified'&&s.throat==='unverified'&&s.alert===p.enemy,'root state constraints');
 check(!g.edges.some(x=>x.to===en.root),'root independent');
 return clone(s);
}
const seenN=new Set(),seenE=new Set(),seenX=new Set(),derived=[];
function walk(en,id,s,np=[],ep=[],moves=[],knowledge=[],resources=[],injuries=[],access=[]){
 check(!np.includes(id)&&!seenN.has(id),'no cycle/convergence '+id);seenN.add(id);
 const n=B[id];check(n.entry===en.id&&n.day===s.day&&n.focus===s.focus,'node identity '+id);
 eq(n.state,s,'node replay '+id);invariants(s,en,id);
 for(const e of g.edges.filter(x=>x.from===id)){
  check(!seenE.has(e.id),'edge unique '+e.id);seenE.add(e.id);
  check(e.day>=s.day,'nondecreasing time '+e.id);
  const z=clone(s),dates=Object.fromEntries(Object.keys(z.positions).map(a=>[a,s.day])),visits=[];
  const occupy=(a,p,lo,hi)=>{for(let t=lo;t<=hi;t++)visits.push({a,p,t})};
  const was=(actor,site,day)=>visits.some(x=>x.a===actor&&x.p===site&&x.t===day);
  for(let i=0;i<=e.moves.length;i++){
   for(const r of e.resource_events.filter(q=>q.after_moves===i)){
    check(r.day>=s.day&&r.day<=e.day,'item date');
    check(z.resources[r.resource]?.holder===r.from,'item holder continuity '+e.id);
    check(z.positions[r.from]===r.site&&z.positions[r.to]===r.site&&dates[r.from]<=r.day&&dates[r.to]<=r.day,'item co-location '+e.id);
    check(!e.moves.slice(i).some(m=>[r.from,r.to].includes(m.actor)&&m.depart<r.day),'item before future departure');
    z.resources[r.resource]={holder:r.to,condition:r.condition};z.resource_events.push(r);
   }
   if(i<e.moves.length){
    const m=e.moves[i];
    check(z.positions[m.actor]===m.from,'physical origin '+e.id+' '+m.actor);
    check(dates[m.actor]<=m.depart&&m.depart<=m.arrive&&m.arrive<=e.day,'physical time '+e.id);
    let k=m.from+'|'+m.to;
    check((localPairs.has(k)&&m.arrive===m.depart)||(roadPairs.has(k)&&m.arrive===m.depart+1),'known adjacency and duration '+e.id+' '+k);
    occupy(m.actor,m.from,dates[m.actor],m.depart);z.positions[m.actor]=m.to;z.positionDays[m.actor]=m.arrive;dates[m.actor]=m.arrive;
   }
  }
  for(const a of Object.keys(z.positions))occupy(a,z.positions[a],dates[a],e.day);
  check(e.resource_events.every(q=>Number.isInteger(q.after_moves)&&q.after_moves>=0&&q.after_moves<=e.moves.length),'resource event index');
  for(const k of e.knowledge){check(was(k.observer,k.site,k.day)&&k.fact&&k.source,'dated physical witness '+e.id+' '+k.observer);}
  for(const o of e.obs){
   check(was(o.observer,o.site,o.day)&&was(N,o.site,o.day),'Orest observation co-location '+e.id);
   check(e.knowledge.some(k=>k.observer===o.observer&&k.day===o.day&&k.site===o.site),'Orest evidence provenance');
  }
  for(const a of e.access_events){
   check([R,S,T].includes(a.actor)&&['W','G','P'].includes(a.zone),'allowed hero access');
   check(e.moves.some(m=>m.actor===a.actor&&m.to==='ST-'+a.zone&&m.arrive===a.day),'actual newly entered physical zone');
   check(!z.access[a.zone].includes(a.actor),'no repeated fabricated access');z.access[a.zone].push(a.actor)
  }
  for(const i of e.injuries){check(was(i.actor,i.site,i.day)&&!z.condition[i.actor]&&i.condition,'injury physical and persistent');z.condition[i.actor]=i.condition}
  z.knowledge_events.push(...e.knowledge);z.orest_observations.push(...e.obs);
  for(const k of Object.keys(e.patch))check(['orest','alert','restraint','guide','throat','outer_anchor','frame'].includes(k),'limited patch '+k);
  Object.assign(z,clone(e.patch));z.day=e.day;z.focus=e.focus;
  invariants(z,en,e.id);
  const p=[...np,id],q=[...ep,e.id],a=[...moves,...e.moves],b=[...knowledge,...e.knowledge],c=[...resources,...e.resource_events],i=[...injuries,...e.injuries],j=[...access,...e.access_events];
  if(X[e.to]){
   const x=X[e.to],m=M[x.id];check(!seenX.has(x.id),'no merged exit');seenX.add(x.id);
   check(x.entry===en.id&&x.day===z.day&&x.focus===z.focus,'exit timing and route');
   eq(x.state,z,'exit replay '+x.id);
   eq(m.origin_manifest,en.prior_route_manifest,'full provenance '+x.id);
   eq(m.node_path,p,'node path '+x.id);eq(m.edge_path,q,'edge path '+x.id);
   eq(m.moves,a,'movement trail '+x.id);eq(m.knowledge_events,b,'knowledge trail '+x.id);
   eq(m.resource_events,c,'custody trail '+x.id);eq(m.injuries,i,'injury trail '+x.id);eq(m.access_events,j,'access trail '+x.id);
   eq(m.state,z,'manifest status '+x.id);check(m.route===x.id&&m.entry===en.id&&m.day===z.day&&!m.terminal&&m.candidate_ending===null,'manifest identity');
   derived.push(x);
  }else walk(en,e.to,z,p,q,a,b,c,i,j)
 }
}
for(const en of g.entries){walk(en,en.root,exactRoot(en));check(derived.filter(x=>x.entry===en.id).length===3,'three distinct traces '+en.id)}
check(seenN.size===8&&seenE.size===16&&seenX.size===12,'all new graph traversed');
const x=n=>X['ST-FX'+String(n).padStart(3,'0')].state;
check(x(1).condition[T]==='painful_forearm_contusion_grip_limited'&&x(1).positions[T]===O&&x(1).positions[N]===W,'003 failed release, injury, no rescue');
check(x(2).positions[T]===W&&x(2).restraint[T]==='detained_W_voluntary_entry_no_free_exit'&&[R,S,H].every(a=>x(2).positions[a]===L),'003 Teren hostage, others moved');
check([T,R,S,H].every(a=>x(3).positions[a]===L)&&x(3).orest_observations.length===0,'003 leave without new evidence');
check(x(4).frame==='ordinary_wedge_replaced_stable_under_own_weight_only'&&x(4).positions[R]===O&&x(4).positions[S]===O&&x(4).positions[N]===W,'004 mechanical work only');
check(x(5).frame==='ordinary_frame_unadjusted_unstable'&&x(5).restraint[R]==='detained_W_after_refusal'&&x(5).resources.probe.holder===V&&x(5).positions[S]===O,'004 refusal and actual confiscation');
check(x(6).access.P.length===0&&x(6).orest_observations.length===0,'004 retreat preserves weaker evidence');
check(x(7).restraint[R]==='detained_W_after_false_claim'&&x(7).resources.probe.holder===V&&x(7).practice==='not_demonstrated','013 false substitution fails');
check(x(8).restraint[R]==='free'&&x(8).positions[R]===O&&x(8).resources.probe.holder===R&&x(8).practice==='not_demonstrated','013 truthful limit');
check([R,S,H].every(a=>x(9).positions[a]===L)&&x(9).orest_observations.length===0,'013 retreat retains only inherited contact');
check(x(10).restraint[H]==='released'&&x(10).positions[H]===L&&x(10).restraint[S]==='detained_W_after_exchange'&&x(10).positions[S]===W&&x(10).resources.archive_copy.holder===R,'014 physical exchange, source not surrendered');
check(x(11).restraint[H]==='detained_W'&&x(11).resources.archive_copy.holder===R&&x(11).alert.includes('Seyra_profession'),'014 refused exchange after disclosed identity');
check(x(12).restraint[H]==='detained_W'&&x(12).resources.archive_copy.holder===S&&x(12).alert.includes('no_profession')&&x(12).orest_observations.length===0,'014 direct refusal no identity disclosure');
check(derived.filter(x=>x.state.access.P.length).length===2&&derived.every(x=>x.state.access.C.length===0&&!x.terminal),'actual P only in 2 candidate routes, no C/END');
eq(g.stats,{entries:4,nodes:8,edges:16,paths:12,interfaces:12,physical_P_paths:2,physical_C_paths:0,active_END:0,remaining_early_upstream:2},'correct statistics');
console.log('PASS: '+count+' assertions; 4 exact inputs, 8 nodes, 16 edges, 12 independently replayed nonterminal routes, 2 physical P visits, 0 C, 0 END, 2 early inputs remain. No proof of finished prose, engineering/magic or final reachability.');
