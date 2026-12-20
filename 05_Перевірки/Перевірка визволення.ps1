param([switch]$UpdateManifest)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$root=Split-Path -Parent $PSScriptRoot
$p=Join-Path $root '03_Граф\Підграф визволення.json'
$g=Get-Content -Raw -Encoding UTF8 -LiteralPath $p|ConvertFrom-Json
$prior=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root '03_Граф\Підграф переслідування.json')|ConvertFrom-Json
$end=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root '02_Драматургія\Модель фіналів.json')|ConvertFrom-Json
$canon=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root '01_Канон\Факти.json')|ConvertFrom-Json
$script:checks=0
function Assert($ok,[string]$why){$script:checks++;if(-not $ok){throw "FAIL: $why"}}
function Copy-Map($h){$res=@{};foreach($k in $h.Keys){$res[$k]=$h[$k]};return $res}
$map=@{'LOC-01/LOC-09'=1;'LOC-09/LOC-01'=1;'LOC-01/LOC-02'=1;'LOC-02/LOC-01'=1}
function Move-Actors($moves,$pos,$last,$min,$max){
 foreach($m in @($moves)){
  Assert ($pos.ContainsKey($m.actor)) "unknown traveler $($m.actor)"
  Assert ($pos[$m.actor] -eq $m.from) "origin $($m.actor) $($m.from)"
  Assert ($m.depart -ge $last[$m.actor] -and $m.depart -ge $min -and $m.arrive -le $max) "time $($m.actor)"
  $key="$($m.from)/$($m.to)"
  Assert ($map.ContainsKey($key)) "map $key"
  Assert ($m.arrive-$m.depart -ge $map[$key]) "duration $key"
  $pos[$m.actor]=$m.to;$last[$m.actor]=$m.arrive
 }
}
function Set-Equal($a,$b){return ((@($a)|Sort-Object)-join ',') -ceq ((@($b)|Sort-Object)-join ',')}
function Snapshot($pos,$last){return @(foreach($k in ($pos.Keys|Sort-Object)){[pscustomobject]@{actor=$k;site=$pos[$k];last_arrival=$last[$k]}})}
Assert ($canon.facts.Count -eq 60) 'canon count including MAG-011'
Assert ($g.nodes.Count -eq 12 -and $g.branches.Count -eq 24 -and $g.pending.Count -eq 2) 'package cardinality'
Assert (Set-Equal $g.nodes.entry $prior.exits.id) 'all 12 previous interfaces'
Assert (($g.nodes.id|Sort-Object -Unique).Count -eq 12 -and ($g.branches.id|Sort-Object -Unique).Count -eq 24) 'unique nodes and choices'
# Construct adjacency from every declared link; verify paths against actual adjacency.
$adj=@{};$vertex=@{}
foreach($l in $g.links){
 $vertex[$l.from]=$true;$vertex[$l.to]=$true
 if(-not $adj.ContainsKey($l.from)){$adj[$l.from]=@()}
 Assert ($l.to -notin @($adj[$l.from]|ForEach-Object to)) "duplicate link $($l.from) $($l.to)"
 $adj[$l.from]+= $l
}
$visited=@{};$leaf=@{}
function Dfs([string]$id,$stack){
 Assert ($id -notin $stack) "cycle at $id"
 $visited[$id]=$true
 if(-not $adj.ContainsKey($id)){$leaf[$id]=$true;return}
 foreach($l in $adj[$id]){Dfs $l.to (@($stack)+@($id))}
}
foreach($n in $g.nodes){Dfs $n.id @()}
Assert ($visited.Count -eq $vertex.Count -and $leaf.Count -eq 24) 'coverage of all graph vertices and leaves'
$manifest=[Collections.Generic.List[object]]::new()
foreach($n in $g.nodes){
 $source=@($prior.exit_manifest|Where-Object exit -eq $n.entry)
 Assert ($source.Count -eq 1) "unique predecessor $($n.entry)"
 $src=$source[0]
 Assert ($src.day -le $n.day -and $n.day -eq 6) "contact chronology $($n.id)"
 foreach($req in $n.requires){Assert ($req -in $src.tags.tag) "requirement $req $($n.id)"}
 $pos=@{};$last=@{}
 foreach($a in @($src.tracked_positions)+@($src.common_enemy_positions)){
  if($pos.ContainsKey($a.actor)){Assert ($pos[$a.actor] -eq $a.site) "consistent inherited actor $($a.actor)"}
  $pos[$a.actor]=$a.site;$last[$a.actor]=$a.last_arrival
 }
 # Hnat is in Rudna when not already in a tracked party, as established in the prior
 # enemy schedule and reaffirmed by Marta/Miron in the T+9 reception scene.
 if(-not $pos.ContainsKey('RS-PER-04')){$pos['RS-PER-04']='LOC-01';$last['RS-PER-04']=3}
 Move-Actors $n.advance $pos $last $src.day 6
 foreach($a in $n.team){Assert ($pos[$a] -eq 'LOC-09') "contact team location $a $($n.id)"}
 Assert ($pos[$n.focus] -eq $n.site) "focus whereabouts $($n.id)"
 foreach($a in 'NPC-11','ANT-01','OP-WARDEN-01','RS-PER-03','RS-PER-07'){Assert ($pos[$a] -eq 'LOC-09') "captor/captive whereabouts $a"}
 Assert ($n.prep.Length -gt 100 -and $n.knowledge.Length -gt 40 -and $n.motive.Length -gt 40) "scene content $($n.id)"
 $options=@($g.branches|Where-Object from -eq $n.id)
 Assert ($options.Count -eq 2 -and ($options.label|Sort-Object -Unique).Count -eq 2) "two distinct decisions $($n.id)"
 Assert (@($adj[$n.id]).Count -eq 2) "two choice links $($n.id)"
 foreach($b in $options){
  Assert ($b.focus -eq $n.focus -and $b.day -eq 7 -and $b.site -eq 'LOC-09') "decision actor and day $($b.id)"
  Assert ($b.action.Length -gt 100 -and $b.result.Length -gt 70 -and $b.reflection.Length -gt 50) "causal scenes $($b.id)"
  Assert ($b.path[0] -eq $n.id -and $b.path[-1] -in $leaf.Keys) "path endpoints $($b.id)"
  for($i=0;$i -lt $b.path.Count-1;$i++){
   $from=$b.path[$i];$to=$b.path[$i+1]
   $li=@($adj[$from]|Where-Object { $_.to -eq $to -and $_.route -eq $b.id })
   Assert ($li.Count -eq 1) "declared path link $from $to"
   if($i -eq 0){Assert ($li[0].kind -eq 'choice' -and $li[0].actor -eq $n.focus -and $li[0].label -eq $b.label) "choice wording $($b.id)"}
   else{Assert ($li[0].kind -eq 'continuation' -and @($adj[$from]).Count -eq 1) "consequence link $from"}
  }
  $bp=Copy-Map $pos;$bl=Copy-Map $last
  $contact=Snapshot $bp $bl
  if($b.kind -eq 'bargain'){
   Assert ($b.path.Count -eq 3 -and $b.interface -in $g.pending.id -and $null -eq $b.terminal) "pending bargain not terminal $($b.id)"
   Assert ($b.state.orests_status -eq 'alive_captive' -and $b.state.marta -eq 'alive_captive' -and $b.state.danko -eq 'alive_captive') 'no bargain release'
   Assert ($b.state.plate -eq 'not_confirmed' -and $b.state.replacement -eq 'not_demonstrated' -and $b.state.deal -eq 'proposal_only' -and $b.state.gate -eq 'not_opened') 'no bargain resource invented'
   Assert ($b.state.throat -eq 'not_collapsed_confirmed' -and $b.state.warden -eq 'with_varek') 'no import of rescue collapse'
   Assert ($b.status -eq 'interface_pending') 'scope'
   $manifest.Add([pscustomobject]@{route=$b.id;entry=$n.entry;opening_entry=$src.entry;prior_blocks=$src.block_path;prior_edges=$src.edge_path;inherited_tags=$src.tags;path=$b.path;contact_positions=$contact;new_contact_knowledge=$n.knowledge;result_scene=$b.result;last_state=$b.state;interface=$b.interface;status=$b.status})
   continue
  }
  Assert ($b.path.Count -eq 5 -and $b.terminal.id -eq $b.path[-1]) "terminal path $($b.id)"
  Assert ($b.ending -in $end.endings.id) "ending catalogue $($b.ending)"
  Assert ($b.crisis.day -eq 7 -and $b.flight.day -eq 9 -and $b.resolution.day -eq 11 -and $b.terminal.day -eq 11) 'explicit two-day retreat'
  Assert ($b.crisis.varek -eq 'P' -and $b.crisis.warden -eq 'P' -and $b.crisis.throat -eq 'collapsed') 'physical obstruction'
  Assert ($b.crisis.marta -eq 'O_alive' -and $b.crisis.danko -eq 'O_alive_weak') 'worker survival at crisis'
  Assert ($b.crisis.plate -eq 'not_confirmed' -and $b.crisis.tuning -eq 'not_completed' -and $b.crisis.gate -eq 'not_opened') 'no completed gate'
  $isPartial=$b.kind -eq 'partial';$isSac=$b.kind -eq 'sacrifice'
  $expected=@($n.team)+@('RS-PER-03','RS-PER-07')
  if(-not $isPartial){$expected+= 'NPC-11'}
  Assert (Set-Equal $expected $b.crisis.group_out) "exit group manifest $($b.id)"
  Assert (Set-Equal $expected $b.flight.moves.actor) "retreat group $($b.id)"
  Assert (@($b.flight.moves|Where-Object {$_.from -ne 'LOC-09' -or $_.to -ne 'LOC-01' -or $_.depart -ne 7 -or $_.arrive -ne 9}).Count -eq 0) 'first retreat leg exact'
  Move-Actors $b.flight.moves $bp $bl 7 9
  if($isSac){Assert ($bp['NPC-11'] -eq 'LOC-01' -and $b.flight.scene -match 'помирає при Теренові') 'death physically confirmed in Rudna'}
  if($isPartial){Assert ($bp['NPC-11'] -eq 'LOC-09') 'captivity not teleported'}
  $atRefuge=Snapshot $bp $bl
  $onward=@($expected|Where-Object { -not ($isSac -and $_ -eq 'NPC-11') })
  if('RS-PER-04' -notin $onward){$onward+= 'RS-PER-04'}
  Assert (Set-Equal $onward $b.resolution.moves.actor) "onward group $($b.id)"
  Assert (@($b.resolution.moves|Where-Object {$_.from -ne 'LOC-01' -or $_.to -ne 'LOC-02' -or $_.depart -ne 9 -or $_.arrive -ne 11}).Count -eq 0) 'second retreat leg exact'
  Move-Actors $b.resolution.moves $bp $bl 9 11
  $truth=$b.terminal.truth
  Assert ($bp['RS-PER-03'] -eq 'LOC-02' -and $bp['RS-PER-07'] -eq 'LOC-02' -and $bp['RS-PER-04'] -eq 'LOC-02' -and $bp['CH-02'] -eq 'LOC-02') 'safe arrival group'
  Assert ($bp['ANT-01'] -eq 'LOC-09' -and $bp['OP-WARDEN-01'] -eq 'LOC-09' -and $truth.throat -eq 'blocked_through_T11') 'enemy not teleported'
  Assert ($b.terminal.site -eq 'LOC-02' -and $b.terminal.immediate_rescue_closed -and $b.terminal.terminal_candidate) 'closed current attempt'
  Assert ($truth.gate -eq 'not_opened' -and $truth.plate -eq 'not_confirmed' -and $truth.replacement -eq 'none_demonstrated_here' -and $truth.full_tuning -eq 'not_completed') 'local outcome not global victory'
  if($isSac){
   Assert ($b.ending -eq 'END-02' -and -not $b.terminal.active -and $b.status -eq 'conditional_magic') 'magic conditional'
   Assert ($truth.orest -eq 'dead_confirmed_T9' -and $bp['NPC-11'] -eq 'LOC-01' -and $truth.frame -eq 'inaccessible_under_debris') 'death and disrupted physical access'
   Assert ($b.conditional -match 'OPEN-013') 'open mechanics'
  }elseif($isPartial){
   Assert ($b.ending -eq 'END-03' -and $b.terminal.active -and $truth.orest -eq 'alive_captive_author_T11_last_seen_alive_T7' -and $bp['NPC-11'] -eq 'LOC-09') 'partial rescue state'
   Assert ($b.terminal.character_knowledge -match 'невідомий') 'reader and character knowledge distinct'
  }else{
   Assert ($b.ending -eq 'END-01' -and $b.terminal.active -and $truth.orest -eq 'alive_safe_Kleniv' -and $bp['NPC-11'] -eq 'LOC-02') 'complete rescue state'
  }
  $manifest.Add([pscustomobject]@{route=$b.id;entry=$n.entry;opening_entry=$src.entry;prior_blocks=$src.block_path;prior_edges=$src.edge_path;inherited_tags=$src.tags;path=$b.path;contact_positions=$contact;new_contact_knowledge=$n.knowledge;crisis=$b.crisis;refuge_positions=$atRefuge;final_positions=(Snapshot $bp $bl);terminal=$b.terminal;status=$b.status})
 }
}
Assert ($manifest.Count -eq 24 -and ($manifest.route|Sort-Object -Unique).Count -eq 24) '24 unique partial/full paths'
Assert (@($manifest|Where-Object status -eq 'candidate_local_terminal').Count -eq 20) '20 local candidate terminal paths'
Assert (@($manifest|Where-Object status -eq 'conditional_magic').Count -eq 2) '2 conditional terminal paths'
Assert (@($manifest|Where-Object status -eq 'interface_pending').Count -eq 2) '2 pending interfaces'
Assert (@($g.branches|Where-Object ending -eq 'END-01').Count -eq 12 -and @($g.branches|Where-Object ending -eq 'END-03').Count -eq 8 -and @($g.branches|Where-Object ending -eq 'END-02').Count -eq 2) 'real ending counts'
$sorted=@($manifest|Sort-Object route)
if($UpdateManifest){
 $g|Add-Member -NotePropertyName route_manifest -NotePropertyValue $sorted -Force
 [IO.File]::WriteAllText($p,($g|ConvertTo-Json -Depth 50),[Text.UTF8Encoding]::new($false))
}else{
 Assert ($g.route_manifest.Count -eq 24) 'manifest count'
 Assert ((ConvertTo-Json $g.route_manifest -Depth 50 -Compress) -ceq (ConvertTo-Json $sorted -Depth 50 -Compress)) 'manifest exact reproduction'
}
"PASS: $script:checks assertions; 12 entries; 24 choices; $($vertex.Count) vertices; $($g.links.Count) links; 20 local candidate terminal paths (12 END-01, 8 END-03); 2 conditional END-02; 2 pending CX for END-04."
"LIMIT: macrograph candidate only; no proof of engineering/magic, final literary length, or complete FAM-01. END-02 inactive pending OPEN-013."
