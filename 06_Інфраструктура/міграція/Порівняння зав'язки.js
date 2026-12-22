'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {compareRuns} = require('./Парні запуски.js');
const {validate} = require("./Перевірка зав'язки.js");

const repo = path.resolve(__dirname, '../..');
const ps = "05_Перевірки/Перевірка зав'язки.ps1";
const js = path.relative(repo, path.join(__dirname, "Перевірка зав'язки.js"));
const files = {
  g: "03_Граф/Підграф зав'язки.json",
  f: '03_Граф/Передумови макрографа.json',
  c: '01_Канон/Персонажі.json',
  v: '02_Драматургія/Нова модель подій.json',
  canon: '01_Канон/Факти.json',
  map: '01_Канон/Карта локацій.md',
};

// У PowerShell порядок Keys хеш-таблиці різний у різних процесах.
// Канонізуємо лише набори тегів та суміжні успішні перевірки minDay одного стану.
function normalize(rows) {
  const result = [];
  let group = [];
  function flush() {
    result.push(...group.sort((a,b) => a[2].localeCompare(b[2])));
    group = [];
  }
  for (const row of rows) {
    if (row[0] === 'state' || row[0] === 'route') row.at(-1).sort();
    if (row[0] === 'check' && row[1] && row[2].startsWith('premature arrival ')) {
      if (group.length) assert.equal(row[2].split(' at ').pop(),group[0][2].split(' at ').pop());
      group.push(row);
    } else {
      flush();
      result.push(row);
    }
  }
  flush();
  return result;
}

function trace(reference, {roots, invoke, temp}) {
  // Точки спостереження в тимчасовій копії, без зміни умов і переходів.
  let source = fs.readFileSync(path.join(roots[0], ps), 'utf8');
  function after(marker, data) {
    assert.equal(source.split(marker).length, 2, marker);
    source = source.replace(marker, () => marker +
      '\n    [Console]::Error.WriteLine((ConvertTo-Json -Compress -InputObject @(' + data + ')))');
  }
  after('function Assert([bool]$condition, [string]$message) {', "'check',$condition,$message");
  after('"empty scene $($n.id)"', "'node',$n.id,$n.pov,$n.location,$n.start_order,$n.end_order,$n.day_start,$n.day_end");
  after('"exit source mismatch $($e.id)"}', "'edge',$e.id,$e.from,$e.to,$e.kind,$e.actor");
  after('function Validate-Knowledge([hashtable]$state,[int]$day,[string]$where) {', "'state',$where,$day,@($state.Keys)");
  after('Validate-Knowledge $state $p.day $id',
    "'route',$id,$p.port,$p.focus,$p.location,$p.day,$path,$edgePath,@($state.Keys)");
  after('$links["$b|$a"]=$value', "'road',$a,$b,$value");
  after('"message route missing map leg $key"', "'leg',$key,$a.day,$b.day,$links[$key]");
  after("'Lada travel too fast'", "'Lada',$nodes['OP-009'].day_end,$nodes['OP-012'].day_start,$links['LOC-06|LOC-07']");
  const debug = '05_Перевірки/trace.ps1';
  fs.writeFileSync(path.join(roots[0],debug),source);
  const old = invoke(roots[0],debug,temp,[]);
  assert.equal(old.code,reference.code,old.err.slice(-1000));
  assert.equal(old.out,reference.out);
  const output = [], rows = [];
  validate(roots[1], line => output.push(line), row => rows.push(row));
  assert.equal(output.join('\n')+'\n',old.out);
  const expected = normalize(old.err.trimEnd().split('\n').map(line => JSON.parse(line)));
  const actual = normalize(rows);
  assert.equal(actual.length,expected.length);
  for (const [i,row] of expected.entries()) assert.deepEqual(actual[i],row,'Спостереження ' + (i+1));
  const counts = {};
  for (const [kind] of rows) counts[kind] = (counts[kind] ?? 0) + 1;
  assert.deepEqual(counts,{check:1366,node:14,edge:31,state:63,route:18,road:10,leg:4,Lada:1});
  return counts;
}

const bytes = Object.fromEntries(Object.entries(files).map(([k,file]) => [k,fs.readFileSync(path.join(repo,file))]));
const raw = bytes.g.toString('utf8').replace(/^\uFEFF/,'');
const map = bytes.map.toString('utf8');
function mutate(k, edit) {
  const obj = JSON.parse(bytes[k].toString('utf8').replace(/^\uFEFF/,''));
  edit(obj);
  return {[k]:JSON.stringify(obj)};
}
const change = fn => mutate('g',fn);
const node = (i,fn) => change(g => fn(g.nodes[i-1]));
const edge = (i,fn) => change(g => fn(g.edges[i-1]));
const exit = fn => change(g => fn(g.exits[0]));
const route = fn => change(g => fn(g.exit_manifest[0]));
const stop = fn => change(g => fn(g.messages[0].stops));
const road = '| LOC-03 | LOC-04 | 2 |';
assert.ok(map.includes(road));

const cases = [
  ['типовий корінь', {}, null, 'default'],
  ['від’єднаний цикл за локально чинних ступенів', change(g=>{
    g.edges[7].from='OP-007';g.nodes[6].start_order=g.nodes[6].end_order;
  }), 'disconnected opening nodes or exits'],
  ['порівняння дробового часу', node(2,n=>n.end_order='oops'), 'DOUBLE'],
  ['однакова кількість підмінених подій', change(g=>g.fixed_world_events[1].event=g.fixed_world_events[0].event), 'fixed world events values mismatch'],
  ['порожній список', change(g=>g.nodes=[]), 'duplicate ID'],
  ['нульова вимога', node(1,n=>n.requires=[null]), 'KEY'],
  ['порожній об’єкт графа', {g:'{}'}, 'duplicate ID'],
  ['ушкоджений байт у статусі', {g:Buffer.concat([Buffer.from(raw.split('candidate_opening_subgraph_8_2')[0]),
    Buffer.of(255),Buffer.from(raw.split('candidate_opening_subgraph_8_2')[1])])}, 'start/status'],
  ['рядок порядку', node(1,n=>n.start_order='0')],
  ['хибний час', node(1,n=>n.end_order='oops'), 'LONG'],
  ['масив порядку', node(1,n=>n.start_order=[0.01]), 'FLOOR'],
  ['масив часу доставки', stop(s=>s[1].day=[2]), 'SUB'],
  ['порожня дата на початку', stop(s=>s[0].day=null)],
  ['порядок видалення й вставки в блоці', node(2,n=>{n.removes=['T_NAME_HEARD'];n.adds.push('T_NAME_HEARD');})],
  ['вимога Ісари', edge(17,e=>e.adds.shift()), 'missing I_DISCLOSED_ROLE at OE-017 / T_KNOWS_ISARA_CLAIM'],
  ['слово Сходи', node(1,n=>n.adds.push('T_STAIRS_WORD_HEARD')), 'missing T_CHOICE_SHADOW at OP-001 / T_STAIRS_WORD_HEARD'],
  ['передача до порятунку', node(3,n=>n.adds.shift()), 'missing T_LOCAL_GROUP_HELPED at OP-003 / MSG01_SENT'],
  ['друга звістка', node(5,n=>n.adds.shift()), 'missing T_SHADOW_LOST at OP-005 / MSG02_SENT'],
  ['Ілар не знає', node(6,n=>n.adds.shift()), 'missing MSG01_AT_LOC04 at OP-006 / ILAR_REPORT_KNOWN'],
  ['Борен не знає', node(1,n=>n.adds.push('BOREN_REPORT_KNOWN')), 'missing MSG01_AT_LOC07 at OP-001 / BOREN_REPORT_KNOWN'],
  ['звістка до Олвіра', node(1,n=>n.adds.push('R_S_REPORT_KNOWN')), 'missing MSG01_AT_LOC05 at OP-001 / R_S_REPORT_KNOWN'],
  ['передача обов’язків Лади', edge(20,e=>e.removes=['LADA_HANDOFF_AVAILABLE']), 'missing LADA_HANDOFF_AVAILABLE at OP-012 / LADA_AT_LOC07'],
  ['рання естафета LOC-04', node(3,n=>n.adds.push('MSG01_AT_LOC04_RELAY')), 'premature arrival MSG01_AT_LOC04_RELAY at OP-003'],
  ['рання естафета LOC-05', node(6,n=>n.adds.push('MSG01_AT_LOC05_RELAY')), 'premature arrival MSG01_AT_LOC05_RELAY at OP-006'],
  ['рано в Олвірі', node(6,n=>n.adds.push('MSG01_AT_LOC05')), 'premature arrival MSG01_AT_LOC05 at OP-006'],
  ['рано на LOC-06', node(9,n=>{n.start_order=4.5;n.day_start=4;}), 'premature arrival MSG01_AT_LOC06 at OE-014'],
  ['рано на LOC-07', node(12,n=>{n.start_order=6.8;n.day_start=6;}), 'premature arrival MSG01_AT_LOC07 at OE-020'],
  ['прибуття Лади перевірено на ребрі', change(g=>{
    g.nodes[11].start_order=7.9;g.nodes[11].day_start=7;g.edges[19].adds.push('LADA_AT_LOC07');
  }), 'premature arrival LADA_AT_LOC07 at OE-020'],
  ['паспорт з однаковим виходом', change(g=>g.exit_manifest.push(g.exit_manifest[0])), 'manifest block path mismatch EX-001'],
  ['зміна регістру в маршруті', route(r=>{r.block_path[0]='op-001';r.edge_path[0]='oe-001';r.state_tags[0]=r.state_tags[0].toLowerCase();})],
  ['відсутня умова в паспорті', route(r=>delete r.state_tags), 'manifest state EX-001 count mismatch'],
  ['невідомий напрямок', stop(s=>s[1].site='LOC-99'), 'message route missing map leg LOC-03|LOC-99'],
  ['зміна регістру відрізка', stop(s=>s[1].site='loc-04')],
  ['явний корінь', {}, null, 'absolute'],
  ['відносний корінь', {}, null, 'relative'],
  ['позиційний корінь', {}, null, 'positional'],
  ['BOM і CRLF', Object.fromEntries(Object.entries(bytes).map(([k,b]) =>
    [k,'\uFEFF'+b.toString('utf8').replace(/\r?\n/g,'\r\n')]))],
  ['UTF-16 і BOM', {g:Buffer.from('\uFEFF'+raw,'utf16le')}],
  ['синтаксис', {g:'{"nodes":]'}, 'JSON'],
  ['порожній файл', {g:''}, 'duplicate ID'],
  ['дубль ключа', {g:'{"status":"x",'+raw.slice(1)}],
  ['колізія назв', {g:'{"STATUS":"x",'+raw.slice(1)}, 'CASE'],
  ['коментар, кома', {g:'/* // */'+raw.trimEnd().slice(0,-1)+',}'}],
  ['немає джерела', {c:null}, 'ENOENT'],
  ['немає карти', {map:null}, 'ENOENT'],
  ['глобальний дублікат', edge(1,e=>e.id='op-001'), 'duplicate ID'],
  ['відсутній ID', node(1,n=>delete n.id), 'duplicate ID'],
  ['кількість', change(g=>g.edges.pop()), 'unexpected counts'],
  ['кілька помилок', change(g=>{g.start='OP-002';g.nodes[0].id=null;g.edges.pop();}), 'duplicate ID'],
  ['старт', change(g=>g.start='OP-002'), 'start/status'],
  ['статус', change(g=>g.status='other'), 'start/status'],
  ['фінал', change(g=>g.stats.complete_endings=1), 'opening must not invent complete endings'],
  ['числовий рядок', change(g=>g.stats.complete_endings='0')],
  ['масив у лічильнику', change(g=>g.stats.complete_endings=[0]), 'BOOL'],
  ['немає події', change(g=>g.fixed_world_events.pop()), 'fixed world events count mismatch'],
  ['заміна події', change(g=>g.fixed_world_events[0].event='NEW-EV-04'), 'fixed world events values mismatch'],
  ['перестановка подій', change(g=>g.fixed_world_events.reverse())],
  ['інший актор', mutate('c',c=>c.characters=c.characters.filter(x=>x.id!=='CH-02')), 'unknown person/location OP-001'],
  ['джерело другорядних', mutate('v',v=>v.supporting=[]), 'unknown person/location OP-004'],
  ['подія в контексті', mutate('v',v=>v.events.shift()), 'unknown event NEW-EV-01'],
  ['схожа кирилична С', node(1,n=>n.location='LOС-03'), 'unknown person/location OP-001'],
  ['припустимий шаблон', node(1,n=>n.location='loc-999')],
  ['порядок у блоці', node(1,n=>n.start_order=0.05), 'invalid day/order OP-001'],
  ['день початку', node(1,n=>n.day_start=1), 'invalid day/order OP-001'],
  ['день завершення', node(1,n=>n.day_end=1), 'invalid day/order OP-001'],
  ['порожня сцена', node(1,n=>n.scene=[false]), 'empty scene OP-001'],
  ['масив із двох елементів', node(1,n=>n.boundary=[false,false])],
  ['пробіл та Unicode', node(1,n=>{n.emotion=' ';n.scene='Дощ 💧 // ,}';})],
  ['невідомий порт', mutate('f',f=>f.entry_ports.shift()), 'bad early entry port EX-001'],
  ['передчасний TIME', exit(p=>p.port='IN-06'), 'bad early entry port EX-001'],
  ['рядок false', exit(p=>p.terminal='false'), 'exit presented as ending EX-001'],
  ['хибний статус виходу', exit(p=>p.status='end'), 'exit presented as ending EX-001'],
  ['фокус', exit(p=>p.focus='reader'), 'exit actor/source EX-001'],
  ['місце', exit(p=>p.location='LOC-04'), 'exit location/day changed EX-001'],
  ['день', exit(p=>p.day=1), 'exit location/day changed EX-001'],
  ['порожній вихід', exit(p=>p.requires=[]), 'empty exit EX-001'],
  ['менше сімейств', change(g=>{for(const p of g.exits) if(p.port==='IN-05')p.port='IN-04';}), 'five early ports count mismatch'],
  ['відсутня ціль', edge(1,e=>e.to='EX-999'), 'unresolved edge OE-001'],
  ['null ключ', edge(1,e=>e.from=null), 'KEY'],
  ['роль', edge(1,e=>e.kind='choice'), 'bad edge kind OE-001'],
  ['читач замість діяча', edge(1,e=>e.actor='reader'), 'decision actor differs from current focus OE-001'],
  ['перспектива', edge(3,e=>e.actor='CH-02'), 'perspective actor OE-003'],
  ['зміна погляду після дії', edge(15,e=>e.actor='CH-05'), 'decision actor differs from current focus OE-015'],
  ['причина вибору', edge(1,e=>e.reason=null), 'missing reader choice OE-001'],
  ['умовна підказка', edge(1,e=>e.label='Далі, ЯКЩО ОБРАЛИ його'), 'conditional reader choice OE-001'],
  ['інший умовний зворот', edge(1,e=>e.label='Якщо хмари розійдуться')],
  ['межа часу', node(2,n=>n.start_order=0.039), 'chronology reversal OE-001'],
  ['джерело виходу', edge(4,e=>e.from='OP-001'), 'exit source mismatch OE-004'],
  ['приховане злиття', edge(1,e=>e.to='OP-003'), 'opening joins/orphan OP-002'],
  ['чотири вибори', edge(5,e=>e.from='OP-001'), 'invalid choice count OP-001'],
  ['подвійний вихід', edge(11,e=>e.to='EX-005'), 'unreachable or merged exit EX-004'],
  ['порядок обходу', change(g=>{g.edges.reverse();g.nodes.reverse();g.exit_manifest.reverse();})],
  ['вимога вузла', node(2,n=>n.requires.push('X')), 'missing X at OP-002'],
  ['вимога ребра', edge(1,e=>e.requires.push('X')), 'missing X at OE-001'],
  ['вимога виходу', exit(p=>p.requires.push('X')), 'missing X at EX-001'],
  ['порожній ключ', node(1,n=>n.adds.push(null)), 'KEY'],
  ['зняття відсутнього', node(14,n=>n.removes.push('X')), 'cannot remove absent X at OP-014'],
  ['зняти перед додаванням', edge(1,e=>{e.removes=['T_NAME_HEARD'];e.adds.push('T_NAME_HEARD');})],
  ['регістр тегів і посилань', change(g=>{
    g.start='op-001';g.edges[0].requires[0]='t_captive_seen';g.edges[0].kind='ACTION';
    g.nodes[0].POV='ch-02';delete g.nodes[0].pov;g.nodes[0].adds[0]='t_captive_seen';
  })],
  ['повтор тегу', edge(1,e=>e.adds.push('t_name_heard')), 'duplicated state event t_name_heard at OE-001'],
  ['вибір Терена', edge(1,e=>e.adds.push('T_CHOICE_RESCUE')), 'mutually exclusive flags T_CHOICE_SHADOW, T_CHOICE_RESCUE at OE-001'],
  ['чернетка', node(14,n=>n.removes=[]), 'mutually exclusive flags DRAFT_SHARED_LATER, DRAFT_NOT_YET_SHARED at OP-014'],
  ['обидві звістки', node(5,n=>n.adds.push('MSG01_SENT')), 'mutually exclusive flags MSG01_SENT, MSG02_SENT at OP-005'],
  ['Ісара', edge(17,e=>e.adds.push('I_ROLE_WITHHELD')), 'mutually exclusive flags I_DISCLOSED_ROLE, I_ROLE_WITHHELD at OE-017'],
  ['зайве знання й підроблений паспорт', change(g=>{
    g.edges[3].adds.push('LADA_REPORT_KNOWN');g.exit_manifest[0].state_tags.push('LADA_REPORT_KNOWN');
  }), 'missing MSG01_AT_LOC06 at OE-004 / LADA_REPORT_KNOWN'],
  ['пропущена ланка естафети', edge(14,e=>e.adds.shift()), 'missing MSG01_AT_LOC05_RELAY at OE-014 / MSG01_AT_LOC06'],
  ['непідготовлене джерело', node(10,n=>n.adds.splice(2,1)), 'missing SOURCE01_SEEN at OP-010 / R_S_STAIRS_CLUE'],
  ['пропуск передачі', edge(20,e=>e.adds.splice(1,1)), 'missing LADA_TRAVEL_FROM_LOC06 at OP-012'],
  ['занадто раннє прибуття', edge(1,e=>e.adds.push('MSG01_AT_LOC04')), 'premature arrival MSG01_AT_LOC04 at OE-001'],
  ['передчасний свідок', node(1,n=>n.adds.push('REFUGEE_WITNESS_AT_LOC06')), 'premature arrival REFUGEE_WITNESS_AT_LOC06 at OP-001'],
  ['немає паспорта', change(g=>g.exit_manifest.shift()), 'manifest missing EX-001'],
  ['підміна порту', route(r=>r.port='IN-04'), 'manifest missing EX-001'],
  ['зміна порядку блоків', route(r=>r.block_path.reverse()), 'manifest block path mismatch EX-001'],
  ['зміна порядку ребер', route(r=>r.edge_path.reverse()), 'manifest edge path mismatch EX-001'],
  ['перестановка тегів', route(r=>r.state_tags.reverse())],
  ['зайвий тег', route(r=>r.state_tags.push('X')), 'manifest state EX-001 count mismatch'],
  ['дубль тегу замість іншого', route(r=>r.state_tags[0]=r.state_tags[1]), 'manifest state EX-001 values mismatch'],
  ['зайвий паспорт', change(g=>g.exit_manifest.push({exit:'EX-999'})), 'partial path count'],
  ['відсутній відрізок', {map:map.replace(road,'')}, 'message route missing map leg LOC-03|LOC-04'],
  ['надто швидко', stop(s=>s[1].day=0), 'message travels too quickly LOC-03|LOC-04'],
  ['вага змінилася', {map:map.replace(road,road.replace('2','3'))}, 'message travels too quickly LOC-03|LOC-04'],
  ['останній запис і зворотне ребро', {map:map+'\n| LOC-04 | LOC-03 | 1 |',...stop(s=>s[1].day=1)}],
  ['переповнення', {map:map.replace(road,road.replace('2','2147483648'))}, 'INT'],
  ['рядок днів', stop(s=>s[1].day='2')],
  ['довший шлях', stop(s=>s[4].day=9)],
  ['Лада окремо від звістки', {map:map.replace('| LOC-06 | LOC-07 | 2 |','| LOC-06 | LOC-07 | 3 |'),...stop(s=>s[4].day=8)}, 'Lada travel too fast'],
  ['немає MSG-01', change(g=>g.messages.shift())],
  ['канон', mutate('canon',c=>c.facts.pop()), 'canonical fact count'],
];

compareRuns({repo,ps,js,files,cases,trace}).then(counts => console.log('PASS: №09', counts));
