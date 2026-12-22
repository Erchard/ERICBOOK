'use strict';
// JS-04а. Звірка звичайних запусків і спостереження за копією PS1 без запису D21.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {compareRuns} = require('./Парні запуски.js');
const {validate} = require('./Перевірка визволення.js');
const repo = path.resolve(__dirname,'../..');
const ps = '05_Перевірки/Перевірка визволення.ps1';
const js = path.relative(repo,path.join(__dirname,'Перевірка визволення.js'));
const files = {
  g:'03_Граф/Підграф визволення.json',
  prior:'03_Граф/Підграф переслідування.json',
  end:'02_Драматургія/Модель фіналів.json',
  canon:'01_Канон/Факти.json',
};

function trace(reference,{roots,invoke,temp}) {
  // Додаємо журнал після обчислення, не підміняючи жодного предиката.
  let source = fs.readFileSync(path.join(roots[0],ps),'utf8');
  function after(marker,expr) {
    assert.equal(source.split(marker).length,2,marker);
    source = source.replace(marker, () => marker +
      '\n  [Console]::Error.WriteLine((ConvertTo-Json -Depth 50 -Compress -InputObject @(' + expr + ')))');
  }
  after('$script:checks++',"'check',[bool]$ok,$why");
  after('$visited[$id]=$true',"'dfs',$id,$stack");
  after('$last[$m.actor]=$m.arrive',"'move',$m.actor,$m.from,$m.to,$m.depart,$m.arrive,$min,$max");
  after('$sorted=@($manifest|Sort-Object route)',"'manifest',$sorted");
  const debug = '05_Перевірки/trace.ps1';
  fs.writeFileSync(path.join(roots[0],debug),source);
  const old = invoke(roots[0],debug,temp,[]);
  assert.equal(old.code,reference.code,old.err.slice(-600));
  assert.equal(old.out,reference.out);
  const rows = [], out = [];
  validate(roots[1],line => out.push(line),row => rows.push(row));
  assert.equal(out.join('\n')+'\n',reference.out);
  const expected = old.err.trimEnd().split('\n');
  assert.equal(rows.length,expected.length);
  for (const [i,row] of rows.entries()) {
    const ref = JSON.parse(expected[i]);
    assert.deepEqual(row,ref,'Розбіжність у записі ' + (i+1));
    if (row[0] === 'manifest') assert.equal(JSON.stringify(row),expected[i],'Порядок, регістр або тип полів');
  }
  const checks = rows.filter(r => r[0] === 'check').length;
  const moves = rows.filter(r => r[0] === 'move').length;
  const manifests = rows.filter(r => r[0] === 'manifest');
  const dfs = rows.filter(r => r[0] === 'dfs').length;
  assert.deepEqual([checks,dfs,moves,manifests.length],[2058,104,209,1]);
  const paths = manifests[0][1];
  assert.equal(paths.length,24);
  for (let i=0;i<12;i++) {
    const pair = paths.slice(2*i,2*i+2);
    const id = String(i+1).padStart(3,'0');
    assert.deepEqual(pair.map(p=>p.route),['CA-'+id+'A','CA-'+id+'B']);
    assert.ok(pair.every(p=>p.entry==='RX-'+id && p.opening_entry===['EX-001','EX-002','EX-004'][Math.floor(i/4)]));
    assert.deepEqual(pair[0].contact_positions,pair[1].contact_positions);
  }
  const totals = ['inherited_tags','contact_positions','refuge_positions','final_positions']
    .map(k => paths.flatMap(p => p[k] ?? []).length);
  assert.deepEqual(totals,[620,216,198,198]);
  // У №07 не передаємо PS1 жодних параметрів. Неточні прапорці не повинні викликати запис.
  const data = path.join(roots[1],files.g);
  const before = fs.readFileSync(data);
  for (const flag of ['-UpdateManifest','--UpdateManifest','-U','-ProjectRoot','-UpdateManifest:false']) {
    const result = invoke(roots[1],js,temp,[flag]);
    assert.equal(result.code,1);
    assert.equal(result.out,'');
    assert.match(result.err,/лише читання/);
    assert.deepEqual(fs.readFileSync(data),before);
  }
  // Прибрати еталон лише з тестових копій. Обидва обходи мають видати
  // ті самі 24 паспорти і лише потім відмовити за кількістю.
  const empty = change(g => g.route_manifest=[]).g;
  for (const root of roots) fs.writeFileSync(path.join(root,files.g),empty);
  const missing = invoke(roots[0],debug,temp,[]);
  assert.equal(missing.code,1);
  assert.match(missing.err,/FAIL: manifest count/);
  const found = missing.err.split('\n').find(s => s.startsWith('["manifest",'));
  assert.equal(found,JSON.stringify(manifests[0]));
  const replay = [];
  assert.throws(() => validate(roots[1],()=>{},row => {
    if (row[0] === 'manifest') replay.push(row);
  }),/^Error: FAIL: manifest count$/);
  assert.deepEqual(replay,manifests);
  for (const root of roots) assert.equal(fs.readFileSync(path.join(root,files.g),'utf8'),empty);
  return {checks,dfs,moves,paths:paths.length,totals};
}

const bytes = Object.fromEntries(Object.entries(files).map(([k,f]) => [k,fs.readFileSync(path.join(repo,f))]));
const raw = bytes.g.toString('utf8').replace(/^\uFEFF/,'');
function mutate(k,fn) {
  const obj = JSON.parse(bytes[k].toString('utf8').replace(/^\uFEFF/,''));
  fn(obj);
  return {[k]:JSON.stringify(obj)};
}
const change = fn => mutate('g',fn);
const node = (i,fn) => change(g => fn(g.nodes[i-1]));
const branch = (i,fn) => change(g=>fn(g.branches[i-1]));
const prior = fn => mutate('prior',d=>fn(d.exit_manifest[0]));
const route = fn => change(g=>fn(g.route_manifest[0]));
const exact = 'manifest exact reproduction';
const cases = [
  ['база',{},null,'default'],
  ['робочий каталог',{},null,'repo'],
  ['відсутній маніфест',change(g=>delete g.route_manifest),'manifest count'],
  ['BOM CRLF',{g:'\uFEFF'+raw.replace(/\r?\n/g,'\r\n')}],
  ['коментар і кінцева кома',{g:'/* перевірка */'+raw.replace(/}\s*$/,',}')}],
  ['синтаксис',{g:'{"nodes":]'},'JSON'],
  ['дубль регістру',{g:'{"Nodes":1,"nodes":2}'},'CASE'],
  ['порожній ключ',{g:'{"":1}'},'EMPTY'],
  ['масив з одним об’єктом',{g:'['+raw+']'}],
  ['порожній вхід',{g:''},'package cardinality'],
  ['без D26',{prior:null},'ENOENT'],
  ['без D06',{end:null},'ENOENT'],
  ['канон',mutate('canon',c=>c.facts.pop()),'canon count including MAG-011'],
  ['кількість вузлів',change(g=>g.nodes.pop()),'package cardinality'],
  ['кількість рішень',change(g=>g.branches.pop()),'package cardinality'],
  ['кількість CX',change(g=>g.pending.pop()),'package cardinality'],
  ['підміна інтерфейсу',node(1,n=>n.entry='rx-001'),'all 12 previous interfaces'],
  ['зайвий RX',mutate('prior',d=>d.exits.push({id:'RX-013'})),'all 12 previous interfaces'],
  ['дубль CL',node(2,n=>n.id='cl-001'),'unique nodes and choices'],
  ['дубль CA',branch(2,b=>b.id='CA-001A'),'unique nodes and choices'],
  ['бракує id',branch(1,b=>delete b.id),'unique nodes and choices'],
  ['дубль ребра',change(g=>g.links.push(g.links[0])),'duplicate link CL-001 CP-001A'],
  ['цикл',change(g=>g.links[2].to='CL-001'),'cycle at CL-001'],
  ['відірвана компонента',change(g=>g.links.push({from:'X',to:'Y'})),'coverage of all graph vertices and leaves'],
  ['злиття листків',change(g=>g.links[3].to='CT-001B'),'coverage of all graph vertices and leaves'],
  ['втрата RX',prior(p=>p.exit='RX-000'),'unique predecessor RX-001'],
  ['дубль RX',mutate('prior',d=>d.exit_manifest.push(d.exit_manifest[0])),'unique predecessor RX-001'],
  ['час входу',prior(p=>p.day=7),'contact chronology CL-001'],
  ['рядок дня',node(1,n=>n.day='6')],
  ['масив дня',node(1,n=>n.day=[6]),'LONG'],
  ['пізній контакт',node(1,n=>n.day=7),'contact chronology CL-001'],
  ['новий тег',node(1,n=>n.requires.push('NO')),'requirement NO CL-001'],
  ['регістр вимоги',node(1,n=>n.requires[0]=n.requires[0].toLowerCase())],
  ['зміна джерела тегу',prior(p=>p.tags[0].source='EX-002'),exact],
  ['інший шлях до входу',prior(p=>p.edge_path.reverse()),exact],
  ['подвійна позиція',prior(p=>p.common_enemy_positions.push(p.tracked_positions[0]))],
  ['конфлікт позицій',prior(p=>p.common_enemy_positions.push({actor:'CH-02',site:'LOC-02'})),'consistent inherited actor CH-02'],
  ['немає ключа',prior(p=>delete p.tracked_positions[0].actor),'KEY'],
  ['невідомий мандрівник',node(6,n=>n.advance[0].actor='X'),'unknown traveler X'],
  ['хибна точка виходу',node(6,n=>n.advance[0].from='LOC-02'),'origin CH-02 LOC-02'],
  ['до початку',node(6,n=>n.advance[0].depart=4),'time CH-02'],
  ['запізно',node(6,n=>n.advance[0].arrive=7),'time CH-02'],
  ['немає дороги',node(6,n=>n.advance[0].to='LOC-04'),'map LOC-01/LOC-04'],
  ['нульова тривалість',node(6,n=>n.advance[0].arrive=5),'duration LOC-01/LOC-09'],
  ['мінімум шляху',node(11,n=>n.advance[0].arrive=6),exact],
  ['відсутній учасник',node(1,n=>n.team.push('X')),'contact team location X CL-001'],
  ['перспектива',node(1,n=>n.site='LOC-02'),'focus whereabouts CL-001'],
  ['вартовий',prior(p=>p.common_enemy_positions.find(a=>a.actor==='OP-WARDEN-01').site='LOC-01'),'captor/captive whereabouts OP-WARDEN-01'],
  ['межа підготовки',node(1,n=>n.prep='💧'.repeat(50)),'scene content CL-001'],
  ['один кодовий елемент понад межу',node(1,n=>n.prep='💧'.repeat(50)+'а')],
  ['межа знання',node(1,n=>n.knowledge='а'.repeat(40)),'scene content CL-001'],
  ['межа мотиву',node(1,n=>n.motive='а'.repeat(40)),'scene content CL-001'],
  ['однакові рішення',change(g=>g.branches[1].label=g.branches[0].label.toUpperCase()),'two distinct decisions CL-001'],
  ['три ребра вибору',change(g=>g.links.push({from:'CL-001',to:'CF-001A'})),'two choice links CL-001'],
  ['актор вибору',branch(1,b=>b.focus='CH-02'),'decision actor and day CA-001A'],
  ['межа дії',branch(1,b=>b.action='а'.repeat(100)),'causal scenes CA-001A'],
  ['межа наслідку',branch(1,b=>b.result='а'.repeat(70)),'causal scenes CA-001A'],
  ['межа рефлексії',branch(1,b=>b.reflection='а'.repeat(50)),'causal scenes CA-001A'],
  ['кінець шляху',branch(1,b=>b.path.pop()),'path endpoints CA-001A'],
  ['інший маршрут',change(g=>g.links[1].route='CA-001B'),'declared path link CP-001A CF-001A'],
  ['текст вибору',change(g=>g.links[0].label+='!'),'choice wording CA-001A'],
  ['розгалужене продовження',change(g=>g.links.push({from:'CP-001A',to:'CR-001A'})),'consequence link CP-001A'],
  ['порядок зв’язків',change(g=>g.links.reverse())],
  ['порядок альтернатив',change(g=>g.branches.reverse())],
  ['порядок входів',change(g=>g.nodes.reverse())],
  ['порядок RX',mutate('prior',d=>d.exit_manifest.reverse())],
  ['остаточний CX',branch(18,b=>b.terminal=false),'pending bargain not terminal CA-009B'],
  ['хибний CX',branch(22,b=>b.interface='CX-003'),'pending bargain not terminal CA-011B'],
  ['звільнення угодою',branch(18,b=>b.state.marta='free'),'no bargain release'],
  ['приписана пластина',branch(18,b=>b.state.plate='confirmed'),'no bargain resource invented'],
  ['перенесено обвал',branch(22,b=>b.state.throat='collapsed'),'no import of rescue collapse'],
  ['статус CX',branch(22,b=>b.status='candidate_local_terminal'),'scope'],
  ['останній стан CX',branch(18,b=>b.state.day=8),exact],
  ['текст CX',branch(18,b=>b.result+='!'),exact],
  ['термінальна вершина',branch(1,b=>b.terminal.id='X'),'terminal path CA-001A'],
  ['каталог',mutate('end',e=>e.endings=e.endings.filter(x=>x.id!=='END-01')),'ending catalogue END-01'],
  ['ранній прихисток',branch(1,b=>b.flight.day=8),'explicit two-day retreat'],
  ['обвал',branch(1,b=>b.crisis.warden='O'),'physical obstruction'],
  ['робітники',branch(1,b=>b.crisis.danko='O_alive'),'worker survival at crisis'],
  ['брама',branch(1,b=>b.crisis.gate='opened'),'no completed gate'],
  ['Орест серед утікачів',branch(4,b=>b.crisis.group_out.push('NPC-11')),'exit group manifest CA-002B'],
  ['регістр у групі',branch(1,b=>b.crisis.group_out[0]='ch-02'),'exit group manifest CA-001A'],
  ['дубль у групі',branch(1,b=>b.flight.moves.push(b.flight.moves[0])),'retreat group CA-001A'],
  ['час T7',branch(1,b=>b.flight.moves[0].depart=8),'first retreat leg exact'],
  ['час T9',branch(1,b=>b.flight.moves[0].arrive=8),'first retreat leg exact'],
  ['порядок руху',branch(1,b=>b.flight.moves.reverse())],
  ['свідок смерті',branch(2,b=>b.flight.scene='Без свідка'),'death physically confirmed in Rudna'],
  ['Орест після смерті',branch(2,b=>b.resolution.moves.push(b.flight.moves.at(-1))),'onward group CA-001B'],
  ['без Гната',branch(1,b=>b.resolution.moves.pop()),'onward group CA-001A'],
  ['час T11',branch(1,b=>b.resolution.moves[0].arrive=10),'second retreat leg exact'],
  ['знято перешкоду',branch(1,b=>b.terminal.truth.throat='open'),'enemy not teleported'],
  ['незакрита спроба',branch(1,b=>b.terminal.terminal_candidate=false),'closed current attempt'],
  ['глобальна перемога',branch(1,b=>b.terminal.truth.gate='opened'),'local outcome not global victory'],
  ['активовано END-02',branch(2,b=>b.terminal.active='false'),'magic conditional'],
  ['стан рами',branch(2,b=>b.terminal.truth.frame='available'),'death and disrupted physical access'],
  ['без OPEN',branch(20,b=>delete b.conditional),'open mechanics'],
  ['регістр OPEN',branch(20,b=>b.conditional='open-013')],
  ['стан T11',branch(4,b=>b.terminal.truth.orest='alive_safe_Kleniv'),'partial rescue state'],
  ['надмірне знання',branch(4,b=>b.terminal.character_knowledge='відомий'),'reader and character knowledge distinct'],
  ['активність END-01',branch(1,b=>b.terminal.active=0),'complete rescue state'],
  ['рядкова істина',branch(1,b=>b.terminal.active='false'),exact],
  ['розподіл',branch(1,b=>b.status='other'),'20 local candidate terminal paths'],
  ['порядок записів',change(g=>g.route_manifest.reverse()),exact],
  ['порядок полів',change(g=>g.route_manifest[0]=Object.fromEntries(Object.entries(g.route_manifest[0]).reverse())),exact],
  ['регістр поля',route(p=>{p.Route=p.route;delete p.route;}),exact],
  ['Double замість Int64',{g:raw.replace(/("last_arrival"\s*:\s*)4\b/,'$14.0')},exact],
  ['джерело тегу в паспорті',route(p=>p.inherited_tags[0].source='EX-004'),exact],
  ['час контакту',route(p=>p.contact_positions[0].last_arrival=9),exact],
  ['прихисток',route(p=>p.refuge_positions.pop()),exact],
  ['кінцеве місце',route(p=>p.final_positions[0].site='LOC-02'),exact],
  ['знання',route(p=>p.new_contact_knowledge+='!'),exact],
  ['спільна підміна часу',change(g=>{g.branches[0].terminal.day=10;g.route_manifest[0].terminal.day=10;}),'explicit two-day retreat'],
  ['узгоджена зміна тексту',change(g=>{
    const s = 'Свідчення // «Рудна» 💧,} '.repeat(3);
    g.nodes[0].knowledge=s;
    for (const p of g.route_manifest.slice(0,2)) p.new_contact_knowledge=s;
  })],
];
compareRuns({repo,ps,js,files,cases,trace,explicitRoot:false}).then(counts=>console.log('PASS: №07',counts));
