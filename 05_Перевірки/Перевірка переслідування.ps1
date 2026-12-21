param([switch]$UpdateManifest)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$root=Split-Path -Parent $PSScriptRoot
$path=Join-Path $root '03_Граф\Підграф переслідування.json'
$g=Get-Content -Raw -Encoding UTF8 -LiteralPath $path | ConvertFrom-Json
$op=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root "03_Граф\Підграф зав'язки.json") | ConvertFrom-Json
$f=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root '01_Канон\Факти.json') | ConvertFrom-Json
$script:checks=0
function Assert($ok,[string]$message) {
  $script:checks++
  if(-not $ok){throw "FAIL: $message"}
}
function Copy-Map($h) {
  $r=@{}; foreach($k in $h.Keys){$r[$k]=$h[$k]}; return $r
}
$loc=@{}
$l=@(
  @('LOC-01','LOC-02',1),@('LOC-02','LOC-03',2),@('LOC-03','LOC-04',2),
  @('LOC-04','LOC-05',2),@('LOC-05','LOC-06',1),@('LOC-06','LOC-07',2),
  @('LOC-07','LOC-08',1),@('LOC-01','LOC-09',1),@('LOC-04','LOC-10',1),@('LOC-05','LOC-10',3)
)
foreach($v in $l){$loc["$($v[0])/$($v[1])"]=$v[2];$loc["$($v[1])/$($v[0])"]=$v[2]}
$init=@{};foreach($p in $g.initial_positions.PSObject.Properties){$init[$p.Name]=$p.Value}
function Move-Actors($moves,$pos,$last,$tracked,$minDay,$maxDay) {
 foreach($m in @($moves)){
  Assert ($init.ContainsKey($m.actor)) "actor $($m.actor)"
  Assert ($pos[$m.actor] -eq $m.from) "origin $($m.actor) $($m.from)"
  Assert ($m.depart -ge $last[$m.actor] -and $m.depart -ge $minDay -and $m.arrive -le $maxDay) "calendar $($m.actor)"
  $key="$($m.from)/$($m.to)"
  Assert ($loc.ContainsKey($key)) "map $key"
  Assert ($m.arrive-$m.depart -ge $loc[$key]) "duration $key"
  $pos[$m.actor]=$m.to; $last[$m.actor]=$m.arrive; $tracked[$m.actor]=$true
 }
}
$ids=@($g.nodes.id)+@($g.edges.id)+@($g.exits.id)+@($g.candidate_entities.id)
Assert (($ids | Sort-Object -Unique).Count -eq $ids.Count) 'unique IDs'
Assert ($g.family -eq 'FAM-01' -and $g.nodes.Count -eq 9 -and $g.exits.Count -eq 12 -and $g.edges.Count -eq 18) 'counts'
Assert ($f.facts.Count -eq 61) 'canon count including MAG-011'
Assert (($g.entries.exit | Sort-Object) -join ',' -eq 'EX-001,EX-002,EX-004') 'three exact entry IDs'
$nodeIndex=@{};$exitIndex=@{};foreach($n in $g.nodes){$nodeIndex[$n.id]=$n};foreach($x in $g.exits){$exitIndex[$x.id]=$x;Assert (-not $x.terminal -and $x.status -eq 'pending_8.3a-2') "exit $($x.id) partial"}
foreach($n in $g.nodes){
 $out=@($g.edges|Where-Object from -eq $n.id)
 Assert ($out.Count -eq 2) "two choices $($n.id)"
 Assert (($out.label|Sort-Object -Unique).Count -eq 2) "distinct labels $($n.id)"
 Assert (@($g.edges|Where-Object to -eq $n.id).Count+@($g.entries|Where-Object to -eq $n.id).Count -eq 1) "unique parent $($n.id)"
}
foreach($e in $g.edges){
 Assert ($nodeIndex.ContainsKey($e.from)) "source $($e.id)"
 Assert ($nodeIndex.ContainsKey($e.to) -or $exitIndex.ContainsKey($e.to)) "target $($e.id)"
 Assert ($nodeIndex[$e.from].focus -eq $e.actor) "decision holder $($e.id)"
 Assert ($e.scene.Length -gt 20) "concrete consequence $($e.id)"
 if($exitIndex.ContainsKey($e.to)){Assert ($exitIndex[$e.to].from -eq $e.from) "exit parent $($e.to)"}
}
$manifest=[Collections.Generic.List[object]]::new()
$visitNodes=@{};$visitEdges=@{};$visitExit=@{}
function Walk($id,$tags,$pos,$last,$tracked,$day,$entry,$blockPath,$edgePath,$knowledge) {
 Assert ($id -notin $blockPath -and $day -le $nodeIndex[$id].day) "acyclic chronological $id"
 $n=$nodeIndex[$id]; $visitNodes[$id]=$true
 foreach($req in $n.requires){Assert ($tags.ContainsKey($req)) "$id requires $req"}
 $t=Copy-Map $tags;foreach($a in $n.adds){Assert (-not $t.ContainsKey($a)) "duplicate addition $a";$t[$a]=$id}
 $p=Copy-Map $pos;$d=Copy-Map $last;$tr=Copy-Map $tracked
 Move-Actors $n.moves $p $d $tr $day $n.day
 $commonPosition=Copy-Map $init;$commonLast=@{};foreach($a in $init.Keys){$commonLast[$a]=0}
 $commonTracked=@{};Move-Actors @($g.common_moves|Where-Object arrive -le $n.day) $commonPosition $commonLast $commonTracked 0 $n.day
 if($n.focus -eq 'NPC-11'){Assert ($commonPosition[$n.focus] -eq $n.site) "$id prisoner focus placement"}
 else{Assert ($p[$n.focus] -eq $n.site) "$id focus placement";$tr[$n.focus]=$true}
 $bp=@($blockPath)+@($id);$k=@($knowledge)+@($n.evidence|ForEach-Object { [pscustomobject]@{source_id=$id;who=$_.who;claim=$_.claim;source=$_.source} })
 foreach($e in @($g.edges|Where-Object from -eq $id)){
  $visitEdges[$e.id]=$true
  foreach($req in $e.requires){Assert ($t.ContainsKey($req)) "$($e.id) requires $req"}
  $et=Copy-Map $t;foreach($a in $e.adds){Assert (-not $et.ContainsKey($a)) "duplicate edge addition $a";$et[$a]=$e.id}
  $ep=Copy-Map $p;$ed=Copy-Map $d;$etr=Copy-Map $tr;$ek=@($k)+@($e.evidence|ForEach-Object { [pscustomobject]@{source_id=$e.id;who=$_.who;claim=$_.claim;source=$_.source} })
  $pathE=@($edgePath)+@($e.id)
  if($nodeIndex.ContainsKey($e.to)){
    Move-Actors $e.moves $ep $ed $etr $n.day $nodeIndex[$e.to].day
    Walk $e.to $et $ep $ed $etr $n.day $entry $bp $pathE $ek
  }else{
    $x=$exitIndex[$e.to]; Assert ($x.day -ge $n.day -and $x.day -le 6) "exit calendar $($x.id)"
    Assert (-not $visitExit.ContainsKey($x.id)) "single route to $($x.id)"
    $visitExit[$x.id]=$true
    Move-Actors $e.moves $ep $ed $etr $n.day $x.day
    $cp=Copy-Map $init;$cd=@{};foreach($a in $init.Keys){$cd[$a]=0};$ct=@{}
    Move-Actors @($g.common_moves|Where-Object arrive -le $x.day) $cp $cd $ct 0 $x.day
    if($x.focus -eq 'NPC-11'){Assert ($cp[$x.focus] -eq $x.site) "exit prisoner location $($x.id)"}else{Assert ($ep[$x.focus] -eq $x.site) "exit focus location $($x.id)"}
    Assert ($cp['NPC-11'] -eq 'LOC-09' -and $cp['ANT-01'] -eq 'LOC-09') 'enemy and captive in outer complex'
    Assert ($cp['RS-PER-03'] -eq 'LOC-09' -and $cp['RS-PER-07'] -eq 'LOC-09' -and $cp['RS-PER-01'] -eq 'LOC-01') 'workers and driver locations'
    Assert ($et.ContainsKey('MSG01_SENT') -eq ($entry -eq 'EX-002')) 'MSG01 provenance'
    Assert ($et.ContainsKey('MSG02_SENT') -eq ($entry -eq 'EX-004')) 'MSG02 provenance'
    Assert ($et.ContainsKey('T_ISARA_CONFESSED_PART') -eq ($entry -eq 'EX-004')) 'Isara confession scope'
    if($entry -eq 'EX-002'){Assert (-not $et.ContainsKey('T_STAIRS_WORD_HEARD') -and $et.ContainsKey('T_STAIRS_NEW_WITNESS')) 'new source not inherited overhearing'}
    Assert (-not ($et.ContainsKey('O_MARTA_WORK_PAIR') -and $et.ContainsKey('O_SEPARATED_FROM_WORKERS'))) 'two prisoner modes exclusive'
    Assert (-not ($et.ContainsKey('I_GUARD_CONFESSION') -and $et.ContainsKey('I_NOT_CONFESSED_TO_GUARD'))) 'two confession modes exclusive'
    if($et.ContainsKey('O_MARTA_WORK_PAIR') -or $et.ContainsKey('O_DANKO_REST_GRANTED')){Assert (-not $et.ContainsKey('T_MIRON_WITNESS')) 'prisoner perspective not transmitted'}
    $positions=@(foreach($a in ($etr.Keys|Sort-Object)){[pscustomobject]@{actor=$a;site=$ep[$a];last_arrival=$ed[$a]}})
    $enemy=@(foreach($a in ($ct.Keys|Sort-Object)){[pscustomobject]@{actor=$a;site=$cp[$a];last_arrival=$cd[$a]}})
    $tagsWithSource=@(foreach($a in ($et.Keys|Sort-Object)){[pscustomobject]@{tag=$a;source=$et[$a]}})
    $manifest.Add([pscustomobject]@{exit=$x.id;entry=$entry;day=$x.day;block_path=$bp;edge_path=$pathE;tags=$tagsWithSource;tracked_positions=$positions;common_enemy_positions=$enemy;new_knowledge=$ek;world='Orеst alive in custody; Marta, Danko coerced; full tuning absent; gate not opened; no plate confirmed';status='partial_not_terminal'})
  }
 }
}
foreach($en in $g.entries){
 $origin=@($op.exit_manifest|Where-Object exit -eq $en.exit)
 Assert ($origin.Count -eq 1 -and $origin[0].port -eq 'IN-01') "original exit $($en.exit)"
 $tags=@{};foreach($a in $origin[0].state_tags){$tags[$a]=$en.exit}
 $last=@{};foreach($a in $init.Keys){$last[$a]=0};$tracked=@{'CH-02'=$true}
 Walk $en.to $tags (Copy-Map $init) $last $tracked 0 $en.exit @() @() @()
}
Assert ($visitNodes.Count -eq $g.nodes.Count -and $visitEdges.Count -eq $g.edges.Count -and $visitExit.Count -eq $g.exits.Count) 'coverage'
foreach($e in $g.entries){Assert (@($manifest|Where-Object entry -eq $e.exit).Count -eq 4) "four paths $($e.exit)"}
$sorted=@($manifest|Sort-Object exit)
if($UpdateManifest){
 $g|Add-Member -NotePropertyName exit_manifest -NotePropertyValue $sorted -Force
 $g|Add-Member -NotePropertyName stats -NotePropertyValue ([pscustomobject]@{nodes=$g.nodes.Count;choices=$g.edges.Count;exits=$g.exits.Count;partial_paths=$sorted.Count;terminals=0}) -Force
 [IO.File]::WriteAllText($path,($g|ConvertTo-Json -Depth 50),[Text.UTF8Encoding]::new($false))
}else{
 Assert ($g.exit_manifest.Count -eq $sorted.Count) 'stored manifest count'
 Assert ((ConvertTo-Json $g.exit_manifest -Depth 50 -Compress) -ceq (ConvertTo-Json $sorted -Depth 50 -Compress)) 'stored manifest exact reproduction'
 Assert ($g.stats.partial_paths -eq 12 -and $g.stats.terminals -eq 0) 'stored statistics'
}
"PASS: $($script:checks) assertions; $($g.entries.Count) entry ports; $($visitNodes.Count) nodes; $($visitEdges.Count) choices; $($visitExit.Count) nonterminal paths; 0 END."
