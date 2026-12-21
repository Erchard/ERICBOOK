$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$root=Split-Path -Parent $PSScriptRoot
function Read-Json($p){Get-Content -LiteralPath (Join-Path $root $p) -Raw -Encoding UTF8|ConvertFrom-Json}
$g=Read-Json '03_Граф\Підграф Олвіра.json'
$op=Read-Json "03_Граф\Підграф зав'язки.json"
$bg=Read-Json '03_Граф\Підграф угоди.json'
$canon=Read-Json '01_Канон\Факти.json'
$fam=Read-Json '02_Драматургія\Сімейства маршрутів.json'
$end=Read-Json '02_Драматургія\Модель фіналів.json'
$script:checks=0
function Assert($ok,[string]$message){$script:checks++;if(-not $ok){throw "FAIL: $message"}}
function Same($a,$b){($a|ConvertTo-Json -Depth 40 -Compress) -ceq ($b|ConvertTo-Json -Depth 40 -Compress)}
function Copy-Map($map){$r=@{};foreach($k in $map.Keys){$r[$k]=$map[$k]};return $r}
$distance=@{'LOC-01/LOC-02'=1;'LOC-02/LOC-03'=2;'LOC-03/LOC-04'=2;'LOC-04/LOC-05'=2;'LOC-05/LOC-06'=1;'LOC-06/LOC-07'=2;'LOC-07/LOC-08'=1;'LOC-01/LOC-09'=1;'LOC-04/LOC-10'=1;'LOC-10/LOC-05'=3}
foreach($k in @($distance.Keys)){$a,$b=$k.Split('/');$distance["$b/$a"]=$distance[$k]}
function Check-Moves($moves,$pos,$arr,[int]$start,[int]$end){
 foreach($m in @($moves)){
  $key="$($m.from)/$($m.to)"
  Assert ($distance.ContainsKey($key) -and $m.arrive-$m.depart -ge $distance[$key]) "canonical road $key"
  Assert ($m.depart -ge $start -and $m.arrive -le $end -and $m.depart -lt $m.arrive) "chronology $($m.actor)"
  if($pos.ContainsKey($m.actor)){Assert ($pos[$m.actor] -eq $m.from) "origin $($m.actor)";Assert ($m.depart -ge $arr[$m.actor]) "overlap $($m.actor)"}
  $pos[$m.actor]=$m.to;$arr[$m.actor]=$m.arrive
 }
}
Assert ($canon.facts.Count -eq 61 -and @($canon.facts|Where-Object {$_.id -eq 'MAG-011' -and $_.status -eq 'approved'}).Count -eq 1) 'canonical facts, MAG-011'
Assert ($g.status -eq 'candidate_macrograph_8.3b.1' -and $g.family -eq 'FAM-02') 'candidate status'
Assert ($g.entries.Count -eq 4 -and $g.nodes.Count -eq 12 -and $g.edges.Count -eq 24 -and $g.outcomes.Count -eq 16) 'graph size'
$idx=@{};$out=@{};$edx=@{}
foreach($n in $g.nodes){Assert (-not $idx.ContainsKey($n.id) -and -not $n.terminal) "unique node $($n.id)";$idx[$n.id]=$n}
foreach($t in $g.outcomes){Assert (-not $idx.ContainsKey($t.id) -and -not $out.ContainsKey($t.id)) "unique outcome $($t.id)";$out[$t.id]=$t}
foreach($e in $g.edges){
 Assert (-not $edx.ContainsKey($e.id) -and $idx.ContainsKey($e.from) -and ($idx.ContainsKey($e.to) -or $out.ContainsKey($e.to))) "edge $($e.id)";$edx[$e.id]=$e
 $a=$idx[$e.from];$b=if($idx.ContainsKey($e.to)){$idx[$e.to]}else{$out[$e.to]}
 Assert ($a.entry -eq $b.entry -and $a.day -lt $b.day) "lineage and time $($e.id)"
 Assert (-not [string]::IsNullOrWhiteSpace($e.action)) "consequence $($e.id)"
}
foreach($n in $g.nodes){
 $c=@($g.edges|Where-Object from -eq $n.id)
 Assert ($c.Count -eq 2 -and @($c.choice|Sort-Object -Unique).Count -eq 2) "two choices $($n.id)"
 Assert (@($g.edges|Where-Object to -eq $n.id).Count+@($g.entries|Where-Object root -eq $n.id).Count -eq 1) "no hidden merge $($n.id)"
 Assert ($n.positions.PSObject.Properties[$n.focus].Value -eq $n.site) "focus location $($n.id)"
 Assert (-not [string]::IsNullOrWhiteSpace($n.knowledge)) "knowledge $($n.id)"
}
foreach($t in $g.outcomes){
 Assert (@($g.edges|Where-Object to -eq $t.id).Count -eq 1 -and @($g.edges|Where-Object from -eq $t.id).Count -eq 0) "leaf $($t.id)"
 Assert ($t.gate -eq 'not_opened' -and $t.plate -match '^BG-PER-01@LOC-(05|06):OD-S0[123]$') "custody and gate $($t.id)"
 Assert (-not [string]::IsNullOrWhiteSpace($t.price) -and -not [string]::IsNullOrWhiteSpace($t.knowledge)) "price and knowledge $($t.id)"
 if($t.terminal){
  $c=@($end.endings|Where-Object id -eq $t.type)
  Assert ($c.Count -eq 1 -and $c[0].family -eq 'FAM-02' -and $t.type -in @('END-05','END-07','END-08') -and $t.status -eq 'candidate_local_macro_end') "catalog END $($t.id)"
 }else{
  $c=@($fam.candidate_crossings|Where-Object id -eq 'X-04')
  Assert ($c.Count -eq 1 -and $c[0].from -eq 'FAM-02' -and $c[0].to -eq 'FAM-03' -and $t.type -eq 'X-04' -and $t.target_family -eq $c[0].to) "crossing $($t.id)"
  Assert ($t.status -eq 'crossing_pending_8.4a_8.6' -and $t.departure_group.Count -eq 3 -and $t.proof_day -eq 7 -and $t.day -gt $t.proof_day) "dated, pending $($t.id)"
 }
}
foreach($i in $g.entries){
 $n=$idx[$i.root]
 Assert ($n.entry -eq $i.id -and $n.site -eq $i.site -and $n.day -eq $i.day -and $n.focus -eq $i.focus) "root $($i.id)"
 if($i.id -like 'EX-*'){
  $src=@($op.exits|Where-Object id -eq $i.id);$prior=@($op.exit_manifest|Where-Object exit -eq $i.id)
  Assert ($src.Count -eq 1 -and $src[0].port -eq 'IN-02' -and $src[0].location -eq $i.site -and $src[0].day -eq $i.day -and $src[0].focus -eq $i.focus) "early port $($i.id)"
 }else{
  $src=@($bg.exits|Where-Object id -eq $i.id);$prior=@($bg.route_manifest|Where-Object target -eq $i.id)
  Assert ($src.Count -eq 1 -and $src[0].crossing -eq 'X-03' -and $src[0].to -eq 'FAM-02' -and $src[0].site -eq $i.site -and $src[0].day -eq $i.day -and $src[0].source -eq $i.from) "late port $($i.id)"
  Assert ($i.plate -eq $src[0].plate -and $i.practice -eq $src[0].practice) "inherit custody/practice $($i.id)"
  foreach($p in $prior[0].positions){if($null -ne $i.actors.PSObject.Properties[$p.actor]){Assert ($i.actors.PSObject.Properties[$p.actor].Value -eq $p.site) "inherited location $($p.actor)"}}
 }
 Assert ($prior.Count -eq 1 -and (Same $prior[0] $i.prior_manifest)) "exact prior passport $($i.id)"
}
Assert ((@($g.pending.entry|Sort-Object)-join ',') -eq 'EX-009,EX-015,EX-016') 'deferred lowland entrances'
$used=@($g.entries.id|Where-Object {$_ -like 'EX-*'})+@($g.pending.entry)
Assert ((@($used|Sort-Object)-join ',') -eq (@($op.exits|Where-Object port -eq 'IN-02'|ForEach-Object id|Sort-Object)-join ',')) 'five early entrances accounted for'
Assert ((@($g.entries.id|Where-Object {$_ -like 'BX-*'}|Sort-Object)-join ',') -eq (@($bg.exits|Where-Object crossing -eq 'X-03'|ForEach-Object id|Sort-Object)-join ',')) 'both late entrances'
$p=@{};$a=@{};Check-Moves $g.common_moves $p $a 0 15
Assert ($p['RS-PER-08'] -eq 'LOC-05' -and $a['RS-PER-08'] -eq 4 -and $p['OD-PER-02'] -eq 'LOC-05' -and $a['OD-PER-02'] -eq 15 -and $p['ANT-01'] -eq 'LOC-09' -and $a['ANT-01'] -eq 4) 'independent messengers and antagonist'
foreach($s in $g.scenarios){$p=@{};$a=@{};Check-Moves $s.moves $p $a 1 7;Assert ($p['OD-PER-01'] -eq 'LOC-05' -and $a['OD-PER-01'] -eq $s.arrival -and $s.arrival -eq $(if($s.rovan_route -eq 'direct'){5}else{7})) "mercenary route $($s.entry)"}
$script:actual=[System.Collections.Generic.List[object]]::new()
function Traverse($entry,$id,$visited,$edges,$pos,$arr,$changes,$moves){
 Assert ($id -notin $visited) "no cycle $id"
 $path=@($visited)+@($id)
 if($out.ContainsKey($id)){
  $t=$out[$id];$matches=@($g.route_manifest|Where-Object {$_.entry -eq $entry.id -and $_.outcome -eq $id})
  Assert ($matches.Count -eq 1) "one manifest $id";$m=$matches[0]
  Assert (($m.path -join ',') -eq ($path -join ',') -and ($m.edges -join ',') -eq ($edges -join ',')) "replay $id"
  Assert ($m.type -eq $t.type -and $m.site -eq $t.site -and $m.day -eq $t.day -and $m.terminal -eq $t.terminal -and $m.plate -eq $t.plate -and $m.gate -eq $t.gate) "final state $id"
  Assert (Same @($m.moves) @($moves)) "move manifest $id"
  foreach($k in $changes.Keys){Assert ($m.changes.PSObject.Properties[$k].Value -ceq $changes[$k]) "state $k $id"}
  Assert (@($m.changes.PSObject.Properties).Count -eq $changes.Count) "no undeclared state $id"
  $plateSite=$t.plate.Split('@')[1].Split(':')[0]
  if($pos.ContainsKey('BG-PER-01')){Assert ($pos['BG-PER-01'] -eq $plateSite) "custodian physical location $id"}
  Assert ($m.positions.'BG-PER-01' -eq $plateSite -and $m.author_state.gate -eq 'not_opened_missing_plate') "resource and gate $id"
  if($entry.id -like 'BX-*'){
   Assert ($m.practice -eq $entry.practice -and $m.orestate -match 'not_freed' -and $m.offstage_moves.Count -eq 2) "no fictitious rescue/skill $id"
   $pp=@{'RS-PER-03'='LOC-09';'RS-PER-07'='LOC-09'};$aa=@{'RS-PER-03'=16;'RS-PER-07'=16};Check-Moves $m.offstage_moves $pp $aa 16 $m.day
   foreach($k in $pp.Keys){Assert ($pp[$k] -eq $m.positions.PSObject.Properties[$k].Value) "offstage workers $k $id"}
  }else{Assert ($m.practice -eq 'not_established' -and $m.offstage_moves.Count -eq 0) "no imported training/release $id"}
  $s=@($g.scenarios|Where-Object {$_.entry -eq $entry.id -and ($_.condition -eq 'all' -or $_.condition -in $edges)})
  Assert ($s.Count -eq 1 -and (Same @($s[0].moves) @($m.enemy_route))) "enemy path $id"
  foreach($k in $pos.Keys){if($k -in @('RS-PER-03','RS-PER-07') -and $entry.id -like 'BX-*'){continue};Assert ($m.positions.PSObject.Properties[$k].Value -eq $pos[$k]) "reconstructed position $k $id"}
  if($t.type -eq 'END-07'){Assert ($changes.sheltered_group -eq 12 -and $moves.Count -gt 0 -and $t.site -in @('LOC-06','LOC-10')) "bounded evacuation $id"}
  if($t.type -eq 'END-08'){Assert ($changes.local_passage_lost -and $changes.freed -eq 2 -and $t.korvin -eq 'subordinate_to_Varek') 'subordination and limited relief'}
  if($t.type -eq 'X-04'){
   Assert ($changes.attack_defeated -and $changes.document_seen -and $changes.witness_current_day -eq 7 -and $t.plate -eq 'BG-PER-01@LOC-05:OD-S02') "defense secured, dated evidence $id"
   foreach($actor in $t.departure_group){Assert ($pos[$actor] -eq 'LOC-05') "expedition member present $actor $id"}
  }
  $script:actual.Add([pscustomobject]@{entry=$entry.id;type=$t.type;id=$id});return
 }
 $n=$idx[$id];Assert ($null -ne $n) "reachable node $id"
 foreach($pr in $n.positions.PSObject.Properties){if($pos.ContainsKey($pr.Name)){Assert ($pos[$pr.Name] -eq $pr.Value) "declared location $($pr.Name) $id"}else{$pos[$pr.Name]=$pr.Value;$arr[$pr.Name]=$n.day}}
 foreach($e in @($g.edges|Where-Object from -eq $id)){
  $p=Copy-Map $pos;$a=Copy-Map $arr;$c=Copy-Map $changes
  $target=if($idx.ContainsKey($e.to)){$idx[$e.to]}else{$out[$e.to]}
  Check-Moves $e.moves $p $a $n.day $target.day
  foreach($pr in $e.changes.PSObject.Properties){$c[$pr.Name]=$pr.Value}
  Traverse $entry $e.to $path (@($edges)+@($e.id)) $p $a $c (@($moves)+@($e.moves))
 }
}
foreach($i in $g.entries){$p=@{};$a=@{};foreach($pr in $i.actors.PSObject.Properties){$p[$pr.Name]=$pr.Value;$a[$pr.Name]=$i.day};Traverse $i $i.root @() @() $p $a @{} @()}
Assert ($actual.Count -eq 16 -and @($actual.id|Sort-Object -Unique).Count -eq 16 -and $g.route_manifest.Count -eq 16) 'all routes reached once'
foreach($i in $g.entries){Assert (@($actual|Where-Object entry -eq $i.id).Count -eq 4) "four paths $($i.id)"}
foreach($k in @('END-05','END-07','END-08','X-04')){Assert (@($actual|Where-Object type -eq $k).Count -eq $g.stats.by_type.PSObject.Properties[$k].Value) "count $k"}
Assert ($g.stats.terminal_macro_candidates -eq 13 -and $g.stats.crossings -eq 3) '13 candidates, 3 interfaces'
Write-Output "OK: $script:checks assertions; 16 distinct partial/local routes; 13 local candidate endings, 3 X-04 interfaces; no cycles or merges. Three lowland entrances deferred to 8.3б.2."
