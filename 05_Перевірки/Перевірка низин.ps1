$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$root=Split-Path -Parent $PSScriptRoot
function Read-Json($p){Get-Content -Raw -LiteralPath (Join-Path $root $p) -Encoding UTF8|ConvertFrom-Json}
$g=Read-Json '03_Граф\Підграф низин.json'
$op=Read-Json "03_Граф\Підграф зав'язки.json"
$ol=Read-Json '03_Граф\Підграф Олвіра.json'
$bg=Read-Json '03_Граф\Підграф угоди.json'
$canon=Read-Json '01_Канон\Факти.json'
$end=Read-Json '02_Драматургія\Модель фіналів.json'
$audit=Read-Json '03_Граф\Передумови макрографа.json'
$emo=Read-Json '02_Драматургія\Емоційна модель.json'
$script:checks=0
function Assert($ok,[string]$reason){$script:checks++;if(-not $ok){throw "FAIL: $reason"}}
function Same($a,$b){($a|ConvertTo-Json -Depth 35 -Compress) -ceq ($b|ConvertTo-Json -Depth 35 -Compress)}
function Copy-Map($map){$r=@{};foreach($k in $map.Keys){$r[$k]=$map[$k]};return $r}
$dist=@{'LOC-01/LOC-02'=1;'LOC-02/LOC-03'=2;'LOC-03/LOC-04'=2;'LOC-04/LOC-05'=2;'LOC-05/LOC-06'=1;'LOC-06/LOC-07'=2;'LOC-07/LOC-08'=1;'LOC-01/LOC-09'=1;'LOC-04/LOC-10'=1;'LOC-10/LOC-05'=3}
foreach($k in @($dist.Keys)){$a,$b=$k.Split('/');$dist["$b/$a"]=$dist[$k]}
function Check-Schedule($moves,[int]$day){
 foreach($group in @($moves|Group-Object actor)){
  $last=$null
  foreach($m in @($group.Group|Sort-Object depart,arrive)){
   $key="$($m.from)/$($m.to)"
   Assert ($dist.ContainsKey($key) -and $m.arrive-$m.depart -ge $dist[$key]) "road $($m.actor): $key"
   Assert ($m.depart -ge 0 -and $m.arrive -le $day -and $m.arrive -gt $m.depart) "actual dates $($m.actor)"
   if($null -ne $last){Assert ($last.to -eq $m.from -and $last.arrive -le $m.depart) "physical continuity $($m.actor)"}
   $last=$m
  }
 }
}
function Location-At($actor,[int]$day,$moves){
 $trips=@($moves|Where-Object actor -eq $actor|Sort-Object depart,arrive)
 if($trips.Count -eq 0){return $null}
 $site=$trips[0].from
 foreach($m in $trips){
  if($day -le $m.depart){return $site}
  if($day -lt $m.arrive){return 'IN_TRANSIT'}
  $site=$m.to
 }
 return $site
}
Assert ($canon.facts.Count -eq 61 -and @($canon.facts|Where-Object {$_.id -eq 'MAG-011' -and $_.status -eq 'approved'}).Count -eq 1) 'current approved canon count'
Assert ($g.status -eq 'candidate_macrograph_8.3b.2' -and $g.family -eq 'FAM-02') 'candidate packet'
Assert ($g.nodes.Count -eq 12 -and $g.edges.Count -eq 24 -and $g.outcomes.Count -eq 15 -and $g.entries.Count -eq 3) 'graph size'
Assert ($end.endings.Count -eq 25 -and $end.coverage_check.count -eq 25 -and $audit.end_audit.Count -eq 25) 'catalog and audit revised'
Assert (@($end.endings|Where-Object family -eq 'FAM-02').Count -eq 5) 'FAM-02 has five candidate types'
Assert (@($end.endings|Where-Object id -eq 'END-25').Count -eq 1 -and @($audit.end_audit|Where-Object ending -eq 'END-25').Count -eq 1) 'new type singular'
Assert (@($emo.romances|Where-Object id -eq 'ROM-02').Count -eq 1 -and @($emo.losses|Where-Object id -eq 'LOSS-02').Count -eq 1) 'emotional foundations'
$idx=@{};$out=@{};$edx=@{}
foreach($n in $g.nodes){Assert (-not $idx.ContainsKey($n.id) -and -not $n.terminal) "unique node $($n.id)";$idx[$n.id]=$n}
foreach($t in $g.outcomes){Assert (-not $idx.ContainsKey($t.id) -and -not $out.ContainsKey($t.id) -and $t.terminal) "unique candidate outcome $($t.id)";$out[$t.id]=$t}
foreach($e in $g.edges){
 Assert (-not $edx.ContainsKey($e.id) -and $idx.ContainsKey($e.from) -and ($idx.ContainsKey($e.to) -or $out.ContainsKey($e.to))) "edge $($e.id)"
 $edx[$e.id]=$e;$a=$idx[$e.from];$b=if($idx.ContainsKey($e.to)){$idx[$e.to]}else{$out[$e.to]}
 Assert ($a.entry -eq $b.entry -and $a.day -lt $b.day) "lineage and time $($e.id)"
 Assert (-not [string]::IsNullOrWhiteSpace($e.choice) -and -not [string]::IsNullOrWhiteSpace($e.action)) "meaningful consequence $($e.id)"
 foreach($m in $e.moves){Assert ($m.depart -ge $a.day -and $m.arrive -le $b.day) "edge move duration $($e.id)/$($m.actor)"}
}
foreach($n in $g.nodes){
 $c=@($g.edges|Where-Object from -eq $n.id)
 Assert ($c.Count -eq 2 -and @($c.choice|Sort-Object -Unique).Count -eq 2) "two choices $($n.id)"
 Assert (@($g.edges|Where-Object to -eq $n.id).Count+@($g.entries|Where-Object root -eq $n.id).Count -eq 1) "no accidental merge $($n.id)"
 Assert ($n.positions.PSObject.Properties[$n.focus].Value -eq $n.site -and $n.beats.Count -ge 1) "present focus, emotional preparation $($n.id)"
 Assert (-not [string]::IsNullOrWhiteSpace($n.knowledge)) "knowledge explicit $($n.id)"
}
foreach($i in $g.entries){
 $src=@($op.exits|Where-Object id -eq $i.id);$pm=@($op.exit_manifest|Where-Object exit -eq $i.id);$n=$idx[$i.root]
 Assert ($src.Count -eq 1 -and $src[0].port -eq 'IN-02' -and $src[0].day -eq $i.day -and $src[0].location -eq $i.site -and $src[0].focus -eq $i.focus) "persisted upstream interface $($i.id)"
 Assert ($pm.Count -eq 1 -and (Same $pm[0] $i.prior_manifest)) "upstream passport equality $($i.id)"
 Assert ($n.entry -eq $i.id -and $n.day -eq $i.day -and $n.site -eq $i.site -and $n.focus -eq $i.focus) "root matches $($i.id)"
}
Assert ((@($g.entries.id|Sort-Object)-join ',') -eq (@($ol.pending.entry|Sort-Object)-join ',')) 'exact lowland ports from Olvir packet'
Assert ($g.transport.capacity.boat_passengers -eq 6 -and $g.transport.capacity.boat_crew -eq 2 -and $g.transport.capacity.port_cart_nonmobile -eq 2) 'transport capacity'
Assert ($g.transport.staged_port.early+$g.transport.staged_port.late -eq 16 -and $g.transport.staged_port.includes_mill -eq 4 -and $g.transport.staged_port.includes_nonmobile -eq 2) 'subgroup included, not extra'
foreach($t in $g.outcomes){
 Assert (@($g.edges|Where-Object to -eq $t.id).Count -eq 1 -and @($g.edges|Where-Object from -eq $t.id).Count -eq 0) "one leaf $($t.id)"
 $cat=@($end.endings|Where-Object id -eq $t.type)
 Assert ($cat.Count -eq 1 -and $cat[0].family -eq 'FAM-02' -and $t.type -in @('END-06','END-07','END-08','END-25')) "catalog type $($t.id)"
 Assert ($t.plate -eq 'BG-PER-01@LOC-05:OD-S02' -and $t.plate_knowledge -eq 'author_only_not_known_to_focus' -and $t.gate -eq 'not_opened') "MAG-011, custody, separate knowledge $($t.id)"
 Assert ($t.protected+$t.unresolved -eq $t.group -and $t.group -eq $(if($t.entry -eq 'EX-009'){12}else{16})) "group conservation $($t.id)"
 Assert ($t.teren -eq 'alive' -and $t.lada -eq 'alive' -and $t.proof.Count -gt 0 -and -not [string]::IsNullOrWhiteSpace($t.price)) "people and consequence $($t.id)"
 if($t.entry -eq 'EX-009'){Assert ($t.boren -eq 'not_confirmed_to_focus' -and $t.romance -eq 'not_established') "no imported meeting $($t.id)"}
}
$script:actual=[System.Collections.Generic.List[object]]::new()
function Traverse($entry,$id,$visited,$es,$state,$moves){
 Assert ($id -notin $visited) "acyclic $id"
 $path=@($visited)+@($id)
 if($out.ContainsKey($id)){
  $t=$out[$id];$mm=@($g.route_manifest|Where-Object {$_.entry -eq $entry.id -and $_.outcome -eq $id})
  Assert ($mm.Count -eq 1) "one exact manifest $id";$m=$mm[0]
  Assert (($m.path-join ',') -eq ($path-join ',') -and ($m.edges-join ',') -eq ($es-join ',')) "replay $id"
  Assert ($m.day -eq $t.day -and $m.site -eq $t.site -and $m.type -eq $t.type -and $m.boren -eq $t.boren -and $m.romance -eq $t.romance -and $m.group_state -eq $t.group_status -and $m.protected -eq $t.protected -and $m.unresolved -eq $t.unresolved -and $m.plate -eq $t.plate -and $m.gate -eq $t.gate -and $m.terminal) "exact terminal state $id"
  Assert (Same @($m.moves) @($moves)) "route moves $id"
  foreach($k in $state.Keys){Assert ($m.changes.PSObject.Properties[$k].Value -ceq $state[$k]) "replay state $k $id"}
  Assert (@($m.changes.PSObject.Properties).Count -eq $state.Count) "no fabricated state $id"
  $all=@($g.common_moves)+@($g.per_entry_moves.PSObject.Properties[$entry.id].Value)+@($moves)
  $all=@($all|Where-Object {$_.arrive -le $t.day})
  Check-Schedule $all $t.day
  Assert ((Location-At 'ANT-01' 4 $all) -eq 'LOC-09' -and (Location-At 'RS-PER-08' 4 $all) -eq 'LOC-05' -and (Location-At 'OD-PER-02' 15 $all) -eq 'LOC-05') "independent enemy and couriers $id"
  Assert ((Location-At 'OD-PER-06' 18 $all) -eq $(if($entry.id -eq 'EX-009'){'LOC-06'}else{'LOC-07'})) "Sevran cannot occupy two points $id"
  foreach($nid in $visited){
   $n=$idx[$nid]
   foreach($p in $n.positions.PSObject.Properties){
    $actualSite=Location-At $p.Name $n.day $all
    if($null -ne $actualSite){Assert ($actualSite -eq $p.Value) "scene actor $($p.Name) at $($n.id)"}
   }
  }
  foreach($actor in @($all.actor|Sort-Object -Unique)){
   $loc=Location-At $actor $t.day $all
   Assert ($m.positions.PSObject.Properties[$actor].Value -eq $loc) "terminal last physical location $actor $id"
  }
  Assert ($m.positions.'BG-PER-01' -eq 'LOC-05' -and $m.positions.'NPC-11' -eq 'LOC-09' -and $m.actor_state.ANT02 -eq 'not_established') "offstage not imported $id"
  Assert ($m.positions.'CH-02' -eq $t.site -and $m.positions.'CH-03' -eq $t.site) "friends at endpoint $id"
  if($entry.id -ne 'EX-009'){Assert ($m.positions.'CH-04' -eq $t.site) "Boren endpoint $id"}
  if($state.ContainsKey('boat_passengers')){Assert ($state.boat_passengers -le $g.transport.capacity.boat_passengers -and $state.boat_crew -le $g.transport.capacity.boat_crew) "bounded actual boat trip $id"}
  if($t.type -eq 'END-25'){
   Assert ($t.protected -eq $t.group -and $t.enemy -like 'withdrawn_*' -and $t.freedom -eq 'independent_local_passage_restored' -and 'local_passage_reopened' -in $t.proof -and $t.boren -notlike 'dead*') "free crossing and no forced death $id"
  }
  if($t.type -eq 'END-06'){
   Assert ($state.prep -eq 'fixed_access_repaired' -and -not $state.backup_pilot -and $state.reunited -and $state.material_failure -and $state.active_coercion -and $state.rescue_attempted -and $state.death_confirmed -and $state.freed_mill -eq 4 -and $t.protected -eq 16) 'tragic causal chain, real rescue'
   Assert ($t.boren -eq 'dead_confirmed_T19' -and $t.romance -eq 'not_established' -and 'death_certified_Lada_Teren' -in $t.proof -and $t.material_review -like 'required_step9*') 'death confirmed, not romance penalty, physics not claimed proven'
  }else{Assert ($t.boren -notlike 'dead*' -and -not $state.ContainsKey('death_confirmed')) "no death imported $id"}
  if($t.type -eq 'END-07'){
   Assert ($state.refuge_verified -and $state.evacuated -eq $t.protected -and $t.property -match 'lost' -and $t.enemy -match '^holds_' -and $t.freedom -eq 'territory_lost_refuge_confirmed') "evacuation with actual loss $id"
   if($t.site -eq 'LOC-08'){Assert (@($moves|Where-Object {$_.actor -eq 'CH-03' -and $_.to -eq 'LOC-08'}).Count -eq 1) "physical port arrival $id"}
   if($t.unresolved -gt 0){Assert ($t.unresolved -eq 4 -and $t.boren -eq 'alive' -and '4_not_rescued_no_death_claim' -in $t.proof) 'unknown four not dead'}
  }
  if($t.type -eq 'END-08'){
   Assert ($state.temporary_terms -and $state.local_passage_lost -and $state.freed -eq 2 -and $t.enemy -eq 'coercive_control_by_Korvin_delegate' -and 'restricted_passage' -in $t.proof) "real short benefit then coercion $id"
  }
  if($t.romance -eq 'mutual_courtship'){Assert ($state.romance_seed -and $state.romance_context_ready -and $state.consent_lada -and $state.consent_boren -and $t.boren -eq 'alive' -and $t.type -eq 'END-25') 'separate voluntary consent after safety'}
  if($t.romance -eq 'friendship_preserved'){Assert ($state.romance_context_ready -and -not $state.consent_lada -and 'refusal_respected' -in $t.proof -and $t.type -eq 'END-25') 'declining romance not penalized'}
  $script:actual.Add([pscustomobject]@{entry=$entry.id;type=$t.type;id=$id})
  return
 }
 $n=$idx[$id];Assert ($null -ne $n) "reachable node $id"
 foreach($e in @($g.edges|Where-Object from -eq $id)){
  $s=Copy-Map $state;foreach($p in $e.changes.PSObject.Properties){$s[$p.Name]=$p.Value}
  Traverse $entry $e.to $path (@($es)+@($e.id)) $s (@($moves)+@($e.moves))
 }
}
foreach($i in $g.entries){Traverse $i $i.root @() @() @{} @()}
Assert ($actual.Count -eq 15 -and @($actual.id|Sort-Object -Unique).Count -eq 15 -and $g.route_manifest.Count -eq 15) 'all 15 routes exactly once'
foreach($i in $g.entries){Assert (@($actual|Where-Object entry -eq $i.id).Count -eq 5) "five unique paths $($i.id)"}
foreach($k in @('END-06','END-07','END-08','END-25')){Assert (@($actual|Where-Object type -eq $k).Count -eq $g.stats.by_type.PSObject.Properties[$k].Value) "packet count $k"}
# Entire family: independent entry passports, not an assertion of global integration.
$familyPorts=@($ol.entries.id)+@($g.entries.id)
$expectedPorts=@($op.exits|Where-Object port -eq 'IN-02'|ForEach-Object id)+@($bg.exits|Where-Object crossing -eq 'X-03'|ForEach-Object id)
Assert (($familyPorts|Sort-Object)-join ',' -eq ($expectedPorts|Sort-Object)-join ',') 'all seven family ports'
Assert (($familyPorts|Sort-Object)-join ',' -eq ($g.family_revision.entries|Sort-Object)-join ',') 'family manifest ports'
$allTypes=@($ol.outcomes.type)+@($actual.type)
Assert ($allTypes.Count -eq 31 -and $g.family_revision.total_paths -eq 31 -and $g.family_revision.local_candidate_paths -eq 28 -and $g.family_revision.crossings -eq 3) '31 family paths, 28 local, 3 pending'
foreach($k in @('END-05','END-06','END-07','END-08','END-25','X-04')){
 Assert (@($allTypes|Where-Object {$_ -eq $k}).Count -eq $g.family_revision.by_type.PSObject.Properties[$k].Value) "family count $k"
}
Assert (@($ol.outcomes|Where-Object {$_.type -eq 'X-04' -and -not $_.terminal -and $_.status -eq 'crossing_pending_8.4a_8.6'}).Count -eq 3) 'X-04 remain nonterminal pending'
Write-Output "OK: $script:checks assertions; 15 lowland routes, 31 FAM-02 partial/local routes; 28 local candidate endings, 3 X-04 pending. Canon unchanged. END-06 material causality and all prose lengths still require review."
