param([switch]$UpdateManifest)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$root=Split-Path -Parent $PSScriptRoot
$p=Join-Path $root '03_Граф\Підграф угоди.json'
$g=Get-Content -Raw -Encoding UTF8 -LiteralPath $p|ConvertFrom-Json
$prev=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root '03_Граф\Підграф визволення.json')|ConvertFrom-Json
$canon=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root '01_Канон\Факти.json')|ConvertFrom-Json
$audit=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root '03_Граф\Передумови макрографа.json')|ConvertFrom-Json
$script:checks=0
function Assert($ok,[string]$why){$script:checks++;if(-not $ok){throw "FAIL: $why"}}
function Copy-Map($h){$r=@{};foreach($k in $h.Keys){$r[$k]=$h[$k]};return $r}
function Snapshot($pos,$last){return @(foreach($a in ($pos.Keys|Sort-Object)){[pscustomobject]@{actor=$a;site=$pos[$a];last_arrival=$last[$a]}})}
$map=@{'LOC-09/LOC-01'=1;'LOC-01/LOC-09'=1;'LOC-01/LOC-02'=1;'LOC-02/LOC-01'=1;'LOC-02/LOC-03'=2;'LOC-03/LOC-02'=2;'LOC-03/LOC-04'=2;'LOC-04/LOC-03'=2;'LOC-04/LOC-05'=2;'LOC-05/LOC-04'=2}
function Moves($moves,$pos,$last,$min,$max){
 foreach($m in @($moves)){
  Assert ($pos.ContainsKey($m.actor) -and $pos[$m.actor] -eq $m.from) "origin $($m.actor): $($m.from)"
  Assert ($m.depart -ge $min -and $m.depart -ge $last[$m.actor] -and $m.arrive -le $max) "chronology $($m.actor)"
  $key="$($m.from)/$($m.to)"
  Assert ($map.ContainsKey($key) -and $m.arrive-$m.depart -ge $map[$key]) "canonical map $key"
  $pos[$m.actor]=$m.to;$last[$m.actor]=$m.arrive
 }
}
# Calculate actor's location at an event time without pretending that a road trip
# has already finished. A transfer may occur only while both people are present.
function At-Day($actor,$day,$pos,$moves){
 $site=$pos[$actor]
 foreach($m in @($moves|Where-Object actor -eq $actor|Sort-Object depart,arrive)){
  if($day -lt $m.depart){return $site}
  if($day -eq $m.depart){return $m.from}
  if($day -lt $m.arrive){return 'IN_TRANSIT'}
  $site=$m.to
 }
 return $site
}
$fact=@($canon.facts|Where-Object id -eq 'MAG-011')
Assert ($canon.facts.Count -eq 60 -and $fact.Count -eq 1 -and $fact[0].status -eq 'approved' -and $fact[0].source -match 'DEC-029') 'approved principle MAG-011'
Assert ($g.approved_principle.decision -eq 'DEC-029' -and $g.approved_principle.actual_test -match 'OPEN-013') 'detail remains candidate'
Assert ($g.nodes.Count -eq 10 -and $g.edges.Count -eq 20 -and $g.exits.Count -eq 10 -and $g.ends.Count -eq 2) 'graph sizes'
$idx=@{};$out=@{};$endIdx=@{}
foreach($n in $g.nodes){Assert (-not $idx.ContainsKey($n.id)) "unique node $($n.id)";$idx[$n.id]=$n}
foreach($x in $g.exits){Assert (-not $out.ContainsKey($x.id) -and -not $x.terminal) "unique crossing $($x.id)";$out[$x.id]=$x; $c=@($audit.crossing_audit|Where-Object id -eq $x.crossing); Assert ($c.Count -eq 1 -and $c[0].from -eq 'FAM-01' -and $c[0].to -eq $x.to -and $x.status -eq 'pending_8.6') "crossing contract $($x.id)"}
foreach($x in $g.ends){Assert (-not $endIdx.ContainsKey($x.id)) "unique ending path $($x.id)";$endIdx[$x.id]=$x}
$ids=@($g.nodes.id)+@($g.edges.id)+@($g.exits.id)+@($g.ends.id);Assert (($ids|Sort-Object -Unique).Count -eq $ids.Count) 'all IDs unique'
foreach($node in $g.nodes){
 $choices=@($g.edges|Where-Object from -eq $node.id)
 Assert ($choices.Count -eq 2 -and ($choices.label|Sort-Object -Unique).Count -eq 2) "two meaningful decisions $($node.id)"
 Assert (@($g.edges|Where-Object to -eq $node.id).Count+@($g.entries|Where-Object to -eq $node.id).Count -eq 1) "unique parent $($node.id)"
 foreach($e in $choices){Assert ($e.actor -eq $node.focus -and ($idx.ContainsKey($e.to) -or $out.ContainsKey($e.to) -or $endIdx.ContainsKey($e.to))) "decision actor/target $($e.id)"}
}
$visitN=@{};$visitE=@{};$visitX=@{};$manifest=[Collections.Generic.List[object]]::new()
function Walk($id,$source,$pos,$last,$holder,$knowledge,$flags,$path,$custody,$time){
 Assert ($id -notin $path) "cycle $id"
 $node=$idx[$id];$visitN[$id]=$true
 Assert ($node.day -ge $time -and $pos[$node.focus] -eq $node.site) "focus at contact $id"
 Assert ($node.plate -eq $holder -or ($node.day -eq 7 -and $node.plate -eq 'not_confirmed' -and $holder -eq 'BG-PER-01')) "plate state $id"
 $k=@($knowledge)+@([pscustomobject]@{scene=$id;focus=$node.focus;information=$node.knowledge})
 foreach($e in @($g.edges|Where-Object from -eq $id)){
  $visitE[$e.id]=$true
  $next=if($idx.ContainsKey($e.to)){$idx[$e.to]}elseif($out.ContainsKey($e.to)){$out[$e.to]}else{$endIdx[$e.to]}
  Assert ($next.day -ge $node.day) "next day $($e.id)"
  $np=Copy-Map $pos;$nl=Copy-Map $last
  Moves $e.moves $np $nl $node.day $next.day
  $nh=$holder;$ct=@($custody)
  if($e.plate.kind -eq 'identification_not_transfer'){
   Assert ($holder -eq 'BG-PER-01' -and $e.plate.to -eq $holder) 'identification not transfer'
   $ct+= [pscustomobject]@{event=$e.id;day=$next.day;from=$holder;to=$holder;kind='identification'}
  }elseif($e.plate.events){
   foreach($tr in $e.plate.events){
    Assert ($nh -eq $tr.from) "plate source $($e.id)"
    Assert ((At-Day $tr.from $tr.day $pos $e.moves) -eq $tr.at -and (At-Day $tr.to $tr.day $pos $e.moves) -eq $tr.at) "actual plate handover $($e.id) day $($tr.day)"
    $nh=$tr.to;$ct+= [pscustomobject]@{event=$e.id;day=$tr.day;from=$tr.from;to=$tr.to;kind=$tr.authority}
   }
   Assert ($nh -eq $e.plate.to) 'two physical custody changes'
  }else{
   Assert ($e.plate.from -eq $holder) "plate conserved $($e.id)"
   if($e.plate.to -ne $holder){
    $transferDay=if($e.plate.day){$e.plate.day}else{$next.day}
    $a=At-Day $holder $transferDay $pos $e.moves;$b=At-Day $e.plate.to $transferDay $pos $e.moves
    Assert ($a -eq $b -and $a -ne 'IN_TRANSIT') "physical co-location at transfer $($e.id)"
    $ct+= [pscustomobject]@{event=$e.id;day=$transferDay;from=$holder;to=$e.plate.to;kind=if($e.plate.unauthorized){'unauthorized_exchange'}else{'return'}}
    $nh=$e.plate.to
   }
  }
  $nf=@($flags)+@($e.flags)
  $npth=@($path)+@($id,$e.id)
  if($idx.ContainsKey($e.to)){Walk $e.to $source $np $nl $nh $k $nf $npth $ct $next.day;continue}
  Assert (-not $visitX.ContainsKey($e.to)) "unique leaf $($e.to)"
  $visitX[$e.to]=$true
  Assert ($source.interface -eq $next.source) "no merging incompatible CX states"
  if($out.ContainsKey($e.to)){
   Assert ($next.plate -eq $nh -and $nh -ne 'ANT-01') "no plate handed to V on crossing"
   Assert ($np['CH-02'] -eq $next.site -and $np['NPC-11'] -eq 'LOC-09') 'Teren and Orest physically separate'
   Assert ($next.crossing -in 'X-01','X-03' -and $next.day -in 16,18,27) 'late crossing'
   if($next.day -eq 27){Assert ($np['RS-PER-03'] -eq 'LOC-02' -and $np['RS-PER-07'] -eq 'LOC-02' -and $nh -eq 'CH-01') 'workers released and plate returned'}
   else{Assert ($np['RS-PER-03'] -eq 'LOC-09' -and $np['RS-PER-07'] -eq 'LOC-09') 'no premature release'}
   $status='crossing_pending'
  }else{
   Assert ($next.ending -eq 'END-04' -and $next.status -eq 'candidate_terminal_approved_principle_exact_test_pending' -and $next.canon -eq $false) 'scope'
   foreach($flag in 'T_betrayal','I_practical_test_passed_candidate','workers_released','plate_physically_transferred','Orest_release_physical','V_real_resource_gain','gate_not_opened'){Assert ($flag -in $nf) "END-04 requires $flag"}
   Assert ($nh -eq 'ANT-01' -and $np['ANT-01'] -eq 'LOC-09' -and $np['ANT-02'] -eq 'LOC-09') 'V resource and I present'
   Assert ($np['NPC-11'] -eq 'LOC-02' -and $np['CH-02'] -eq 'LOC-02' -and $next.orest.free -and $next.orest.alive -and $next.orest.chooses_leave -and -not $next.orest.agrees_with_price) 'Orest actual agency and safe location'
   Assert ($np['RS-PER-03'] -eq 'LOC-02' -and $np['RS-PER-07'] -eq 'LOC-02' -and $next.marta_danko.free) 'workers physically safe'
   Assert ($next.plate.transfer_day -eq 25 -and $next.replacement.test_day -eq 21 -and $next.replacement.verified_with_plate_day -eq 25 -and $next.gate -eq 'not_opened' -and -not $next.replacement.full_gate) 'test precedes exchange; not whole Gate'
   $status='END04_candidate_exact_test_pending'
  }
  $manifest.Add([pscustomobject]@{source=$source.interface;prior_route=$source.route;opening_entry=$source.opening_entry;path=@($npth)+@($e.to);facts=$nf;plate_custody=$ct;focus_knowledge=$k;positions=(Snapshot $np $nl);target=$e.to;status=$status;state=$next})
 }
}
foreach($en in $g.entries){
 $source=@($prev.route_manifest|Where-Object interface -eq $en.from)
 Assert ($source.Count -eq 1 -and $source[0].last_state.deal -eq 'proposal_only' -and $source[0].last_state.plate -eq 'not_confirmed') "source $($en.from)"
 $s=$source[0];$pos=@{};$last=@{}
 foreach($a in $s.contact_positions){$pos[$a.actor]=$a.site;$last[$a.actor]=$a.last_arrival}
 # Independent T0-T4 physical channels and established southern positions.
 foreach($a in 'CH-01','CH-05','BG-PER-01'){$pos[$a]='LOC-05';$last[$a]=0}
 $pos['ANT-03']='LOC-04';$last['ANT-03']=0
 $pos['RS-PER-08']='LOC-03';$last['RS-PER-08']=0
 Moves $g.common_moves $pos $last 0 4
 Assert ($pos['RS-PER-08'] -eq 'LOC-05') 'V envoy physically arrived'
 Walk $en.to $s $pos $last 'BG-PER-01' @() @() @() @([pscustomobject]@{event='city_T4';day=4;from='BG-PER-01';to='BG-PER-01';kind='physical_observation'}) 7
}
Assert ($visitN.Count -eq 10 -and $visitE.Count -eq 20 -and $visitX.Count -eq 12 -and $manifest.Count -eq 12) 'all paths reached, no dead ends except named interfaces'
Assert (@($manifest|Where-Object status -eq 'crossing_pending').Count -eq 10 -and @($manifest|Where-Object status -eq 'END04_candidate_exact_test_pending').Count -eq 2) '10 crossings and two END04 variants'
$priorLocal=@($prev.route_manifest|Where-Object status -ne 'interface_pending')
Assert ($priorLocal.Count -eq 22 -and @($prev.route_manifest|Where-Object status -eq 'interface_pending').Count -eq 2) 'replace exactly two CX'
Assert ($priorLocal.Count+$manifest.Count -eq 34) 'FAM-01 macro route total'
Assert (@($prev.branches|Where-Object ending -eq 'END-01').Count -eq 12 -and @($prev.branches|Where-Object ending -eq 'END-03').Count -eq 8 -and @($prev.branches|Where-Object ending -eq 'END-02').Count -eq 2) 'prior outcomes retained'
$revision=[pscustomobject]@{paths=34;END01_candidates=12;END02_conditional=2;END03_candidates=8;END04_candidates_exact_test_pending=2;crossing_interfaces=10;X01=8;X03=2;canon_facts=60;unresolved='OPEN-012; exact details OPEN-013; FAM-02/FAM-03 and 8.6 integration; 9-11 material verification and length'}
$sorted=@($manifest|Sort-Object target)
if($UpdateManifest){
 $g|Add-Member -NotePropertyName route_manifest -NotePropertyValue $sorted -Force
 $g|Add-Member -NotePropertyName family_revision -NotePropertyValue $revision -Force
 [IO.File]::WriteAllText($p,($g|ConvertTo-Json -Depth 60),[Text.UTF8Encoding]::new($false))
}else{
 Assert ((ConvertTo-Json $g.route_manifest -Depth 60 -Compress) -ceq (ConvertTo-Json $sorted -Depth 60 -Compress)) 'manifest reproducible'
 Assert ((ConvertTo-Json $g.family_revision -Compress) -ceq (ConvertTo-Json $revision -Compress)) 'family stats reproducible'
}
"PASS: $script:checks assertions; 10 decision blocks, 20 choices, 12 reachable paths (2 END-04 macro candidates; 10 late crossing interfaces). FAM-01: 34 route variants; 24 candidate/conditional local endings; 10 crossing interfaces; 0 unclassified leaves."
"LIMIT: exact practice/plate test and END-02 material frame not yet verified, crossings target future packages, word/page counts unverified."
