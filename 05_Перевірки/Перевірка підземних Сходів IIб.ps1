# ERICBOOK 8.4а.2б.2б: незалежне відтворення підграфа, PowerShell 7.
param([string]$Root = (Split-Path $PSScriptRoot -Parent))
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$script:Checks=0
function Assert([bool]$Ok,[string]$Reason) {
    $script:Checks++
    if (!$Ok) { throw "FAIL [$script:Checks] $Reason" }
}
function ReadJson([string]$Relative) {
    Get-Content -LiteralPath (Join-Path $Root $Relative) -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable -Depth 100 -NoEnumerate
}
function Compact($Value) { ConvertTo-Json -InputObject $Value -Depth 100 -Compress }
function Equal($A,$B,[string]$Reason) { Assert ((Compact $A) -ceq (Compact $B)) $Reason }
function Clone-Json($Value) { (Compact $Value) | ConvertFrom-Json -AsHashtable -Depth 100 -NoEnumerate }
function AllowedRoad([string]$A,[string]$B,[int]$Duration) {
    $local = @('ST-O|ST-W','ST-W|ST-O','ST-W|ST-G','ST-G|ST-W')
    $road = @('LOC-01|ST-O','ST-O|LOC-01','LOC-01|LOC-02','LOC-02|LOC-01')
    if ($local -contains "$A|$B") { return $Duration -eq 0 }
    if ($road -contains "$A|$B") { return $Duration -eq 1 }
    return $false
}
$g=ReadJson '03_Граф/Підграф підземних Сходів IIб.json'
$u=ReadJson '03_Граф/Підграф ранніх Сходів.json'
$p1=ReadJson '03_Граф/Підграф підземних Сходів I.json'
$p2=ReadJson '03_Граф/Підграф підземних Сходів IIа.json'
$fact=ReadJson '01_Канон/Факти.json'
$map=Get-Content -LiteralPath (Join-Path $Root '01_Канон/Карта локацій.md') -Raw -Encoding utf8
Assert (@($fact.facts).Count -eq 61 -and $g.canon_facts_at_build -eq 61) '61 canon facts unchanged'
Assert ($map.Contains('LOC-01') -and $map.Contains('LOC-02') -and $map.Contains('LOC-09')) 'canonical location references'
Assert (@($g.entries).Count -eq 4 -and @($g.nodes).Count -eq 8 -and @($g.edges).Count -eq 16 -and @($g.exits).Count -eq 12 -and @($g.route_manifest).Count -eq 12) 'scope'
$expected=@('ST-AX007','ST-AX008','ST-AX009','ST-AX010')
Equal @($g.entries.id) $expected 'independent input IDs'
Equal $g.partition $p2.partition 'partition preserved'
$used=@($p1.entries.id)+@($p2.entries.id)+@($g.entries.id)
Assert (@($used | Sort-Object -Unique).Count -eq 10) 'disjoint consumed entries'
Assert (@($u.exits.id | Where-Object {$_ -notin $used}).Count -eq 6) 'six upstream still unexpanded'
$all=@($g.nodes.id)+@($g.edges.id)+@($g.exits.id)
$prior=@($u.nodes.id)+@($u.edges.id)+@($u.exits.id)+@($p1.nodes.id)+@($p1.edges.id)+@($p1.exits.id)+@($p2.nodes.id)+@($p2.edges.id)+@($p2.exits.id)
Assert (@($all | Sort-Object -Unique).Count -eq $all.Count) 'unique IDs in package'
Assert (@($all | Where-Object {$_ -in $prior}).Count -eq 0) 'no ID reused from earlier files'
$nodeIndex=@{}; $exitIndex=@{}; $manifestIndex=@{}; $script:SeenNodes=@{}; $script:SeenExits=@{}; $script:SeenEdges=@{}
foreach($n in $g.nodes){ $nodeIndex[$n.id]=$n; Assert (!$n.terminal) "node $($n.id) nonterminal" }
foreach($x in $g.exits){ $exitIndex[$x.id]=$x; Assert (!$x.terminal -and $null -eq $x.candidate_ending -and $x.kind -eq 'interface') "exit $($x.id) no END" }
foreach($m in $g.route_manifest){ Assert (!$manifestIndex.ContainsKey($m.route)) 'one manifest per exit'; $manifestIndex[$m.route]=$m }
foreach($e in $g.edges){ Assert ($nodeIndex.ContainsKey($e.from) -and ($nodeIndex.ContainsKey($e.to) -or $exitIndex.ContainsKey($e.to)) -and !$e.terminal) "reference $($e.id)"; Assert (![string]::IsNullOrWhiteSpace($e.label) -and ![string]::IsNullOrWhiteSpace($e.action)) "substantive action $($e.id)" }
foreach($n in $g.nodes){ Assert (@($g.edges | Where-Object from -CEQ $n.id).Count -eq 2) "two choices $($n.id)" }
foreach($x in $g.exits){ Assert (@($g.edges | Where-Object to -CEQ $x.id).Count -eq 1) "no artificial joins, $($x.id)"; Assert (@($g.edges | Where-Object from -CEQ $x.id).Count -eq 0) 'interface not secretly continued' }

$script:Actors=@('CH-01','CH-05','ST-PER-01','ANT-01','NPC-11','OP-WARDEN-01')
# Strict replay: only exact prior states, staged enemy, physical moves, explicit resources/knowledge and limited state patches.
function CheckInvariant($s,$en,[string]$At){
    Equal $s.condition $en.prior_exit.condition "$At injury persists"
    Equal $s.plate $en.prior_exit.plate "$At no plate acquisition"
    Equal $s.known_orest_inherited $en.prior_exit.known_orest "$At inherited evidence not rewritten"
    Equal $s.source_knowledge_inherited $en.prior_exit.knowledge "$At inherited knowledge not rewritten"
    Equal $s.offstage_last_seen $en.prior_exit.offstage_last_seen "$At no invented offstage meeting"
    Assert ($s.gate -eq 'not_opened' -and $s.practice -eq 'not_demonstrated' -and $s.inner_anchor -eq 'unverified' -and $s.outer_anchor -eq 'unverified') "$At no magic"
    Assert ($s.access.P -eq 'not_established' -and $s.access.C -eq 'not_established') "$At no P/C access"
    Assert (@($s.positions.Keys | Where-Object {$_ -notin $script:Actors}).Count -eq 0) "$At no imported actors"
    Assert (@($s.positions.Values | Where-Object {$_ -in @('ST-P','ST-C')}).Count -eq 0) "$At no P/C location"
    Assert ($s.author_unknown.isara -eq 'not_established_after_T0' -and $s.author_unknown.master_workers -eq 'not_established_after_T0' -and $s.author_unknown.other_forms -eq 'not_established_after_T0') "$At unknown offstage state"
    Assert ($s.positions.Contains('CH-01') -and $s.positions.Contains('NPC-11')) "$At protagonists present and captive state explicit"
}
function CheckVisit($Visit,[string]$Actor,[string]$Site,[int]$Day){
    return (@($Visit | Where-Object {$_.actor -eq $Actor -and $_.site -eq $Site -and $_.day -eq $Day}).Count -gt 0)
}
function Walk($en,[string]$Id,$State,[string[]]$NodePath,[string[]]$EdgePath,[object[]]$Moves,[object[]]$Know,[object[]]$Res) {
    Assert ($Id -notin $NodePath -and !$script:SeenNodes.ContainsKey($Id)) "acyclic disjoint node $Id"
    $script:SeenNodes[$Id]=1
    $n=$nodeIndex[$Id]
    Assert ($n.entry -eq $en.id -and $n.day -eq $State.day -and $n.focus -eq $State.focus) "$Id correct route/focus/time"
    Equal $n.state $State "$Id replayed state"
    CheckInvariant $State $en $Id
    foreach($e in @($g.edges | Where-Object from -CEQ $Id)){
        Assert (!$script:SeenEdges.ContainsKey($e.id)) 'no repeated edge'; $script:SeenEdges[$e.id]=1
        Assert ($e.day -ge $State.day) "$($e.id) time forward"
        $s=Clone-Json $State
        $visit=[Collections.Generic.List[object]]::new()
        # Build authoritative occupancy for each integer day, reflecting departure and arrival.
        $schedule=@{}
        foreach($actor in $s.positions.Keys){$schedule[$actor]=[int]$State.day}
        for($i=0;$i -le $e.moves.Count;$i++){
            foreach($r in @($e.resource_events | Where-Object after_moves -EQ $i)){
                Assert ($r.day -ge $State.day -and $r.day -le $e.day) "$($e.id) resource date"
                foreach($a in @($r.from,$r.to) | Where-Object {$_ -in $script:Actors}){
                    Assert ($s.positions.Contains($a) -and $s.positions[$a] -eq $r.site -and $schedule[$a] -le $r.day) "$($e.id) $a physically present for resource"
                    Assert (@($e.moves | Select-Object -Skip $i | Where-Object {$_.actor -eq $a -and $_.depart -lt $r.day}).Count -eq 0) "$($e.id) resource not after actor's later departure"
                }
                if($r.from -eq 'absent'){
                    Assert (!$s.resources.Contains($r.resource) -and $r.resource -eq 'partial_memory_note' -and $r.to -eq 'CH-01' -and $r.site -eq 'LOC-01') 'only limited new note'
                    Assert ($s.positions['CH-05'] -eq 'LOC-01' -and $s.positions['ST-PER-01'] -eq 'LOC-01') 'both physically present for reconstruction'
                } else {
                    Assert ($s.resources.Contains($r.resource) -and $s.resources[$r.resource].holder -eq $r.from) "$($e.id) real custody continuity"
                    if($r.from -eq 'lost_slope'){ Assert ($en.id -eq 'ST-AX009' -and $r.to -eq 'OP-WARDEN-01' -and $r.site -eq 'ST-O') 'case physically recovered only by form on 009' }
                }
                $s.resources[$r.resource]=[ordered]@{holder=$r.to;condition=$r.condition}
                $s.resource_events=@($s.resource_events)+@($r)
            }
            if($i -lt $e.moves.Count){
                $m=$e.moves[$i]
                Assert ($s.positions.Contains($m.actor) -and $s.positions[$m.actor] -eq $m.from) "$($e.id) $($m.actor) physical prior position"
                Assert ($m.depart -ge $schedule[$m.actor] -and $m.arrive -ge $m.depart -and $m.arrive -le $e.day) "$($e.id) $($m.actor) calendar"
                Assert (AllowedRoad $m.from $m.to ($m.arrive-$m.depart)) "$($e.id) known road or local adjoining zone"
                for($d=$schedule[$m.actor];$d -le $m.depart;$d++){ $visit.Add(@{actor=$m.actor;site=$m.from;day=$d}) }
                $s.positions[$m.actor]=$m.to; $s.positionDays[$m.actor]=$m.arrive; $schedule[$m.actor]=$m.arrive
            }
        }
        foreach($a in $s.positions.Keys){for($d=$schedule[$a];$d -le $e.day;$d++){ $visit.Add(@{actor=$a;site=$s.positions[$a];day=$d}) }}
        Assert (@($e.resource_events | Where-Object {$_.after_moves -lt 0 -or $_.after_moves -gt $e.moves.Count}).Count -eq 0) 'no resource events outside physical timeline'
        foreach($k in $e.knowledge){
            Assert (CheckVisit $visit $k.observer $k.site $k.day) "$($e.id) source observed at physical site/time"
            Assert (![string]::IsNullOrWhiteSpace($k.source) -and ![string]::IsNullOrWhiteSpace($k.fact)) "$($e.id) source provenance"
        }
        foreach($o in $e.obs){
            Assert (CheckVisit $visit $o.observer $o.site $o.day) "$($e.id) Orest observation physical"
            Assert (CheckVisit $visit 'NPC-11' $o.site $o.day) "$($e.id) Orest observed where physically present"
            Assert (@($e.knowledge | Where-Object {$_.observer -eq $o.observer -and $_.day -eq $o.day -and $_.site -eq $o.site}).Count -ge 1) 'explicit evidence accompanying observation'
        }
        $s.knowledge_events=@($s.knowledge_events)+@($e.knowledge); $s.orest_observations=@($s.orest_observations)+@($e.obs)
        foreach($key in $e.patch.Keys){
            Assert ($key -in @('kit','access','orest','ruta','alert')) "allowed patch only: $key"
            $s[$key]=Clone-Json $e.patch[$key]
        }
        $s.day=$e.day; $s.focus=$e.focus
        CheckInvariant $s $en $e.id
        $np=@($NodePath)+@($Id); $ep=@($EdgePath)+@($e.id); $mm=@($Moves)+@($e.moves); $kk=@($Know)+@($e.knowledge); $rr=@($Res)+@($e.resource_events)
        if($exitIndex.ContainsKey($e.to)){
            $x=$exitIndex[$e.to]; Assert (!$script:SeenExits.ContainsKey($x.id)) 'each exit reached once'; $script:SeenExits[$x.id]=1
            Assert ($x.entry -eq $en.id -and $x.day -eq $s.day -and $x.focus -eq $s.focus -and ![string]::IsNullOrWhiteSpace($x.price) -and ![string]::IsNullOrWhiteSpace($x.next)) 'exit contract'
            Equal $x.state $s "$($x.id) recomputed state"
            $m=$manifestIndex[$x.id]
            Equal $m.origin_manifest $en.prior_route_manifest 'full upstream origin in manifest'
            Equal $m.node_path $np 'manifest node path'
            Equal $m.edge_path $ep 'manifest edge path'
            Equal $m.moves $mm 'manifest movement sequence'
            Equal $m.knowledge_events $kk 'manifest knowledge sequence'
            Equal $m.resource_events $rr 'manifest material sequence'
            Equal $m.state $s 'manifest state'
            Assert ($m.route -eq $x.id -and $m.entry -eq $en.id -and $m.day -eq $s.day -and !$m.terminal -and $null -eq $m.candidate_ending) 'manifest identity/terminal'
        }else{Walk $en $e.to $s $np $ep $mm $kk $rr}
    }
}
foreach($en in $g.entries){
    $uX=@($u.exits | Where-Object id -CEQ $en.id)[0]
    $uM=@($u.route_manifest | Where-Object route -CEQ $en.id)[0]
    Equal $en.prior_exit $uX "exact upstream exit $($en.id)"
    Equal $en.prior_route_manifest $uM "exact upstream manifest $($en.id)"
    Assert (@($g.edges | Where-Object to -CEQ $en.root).Count -eq 0) 'independent root'
    $s=Clone-Json $nodeIndex[$en.root].state
    Assert ($s.day -eq $uX.day -and $s.focus -eq $uX.focus -and $s.kit -eq $uX.kit) 'root day/focus/kit inherited'
    foreach($k in $uX.positions.Keys){Assert ($s.positions[$k] -eq $uX.positions[$k] -and $s.positionDays[$k] -eq $uX.day) "root positional preservation $k"}
    Assert ($s.positions.Count -eq ($uX.positions.Count+3) -and $s.positions['ANT-01'] -eq 'ST-W' -and $s.positions['NPC-11'] -eq 'ST-W' -and $s.positions['OP-WARDEN-01'] -eq 'ST-W') 'staged enemy only, no extra force'
    Assert ($s.knowledge_events.Count -eq 0 -and $s.orest_observations.Count -eq 0 -and $s.resource_events.Count -eq 0) 'no root new knowledge or custody'
    if($en.id -in @('ST-AX007','ST-AX008')){
        Assert ($s.resources.Count -eq 2 -and $s.resources.archive_copy.holder -eq 'CH-01' -and $s.resources.probe.holder -eq 'CH-01' -and $s.condition['ST-PER-01'] -eq 'minor_knee_injury_able_to_walk_slowly') 'intact kit/knee roots'
    }else{
        Assert ($s.resources.Count -eq 4 -and $s.resources.archive_copy.holder -eq 'lost_slope' -and $s.resources.probe.holder -eq 'lost_slope' -and $s.resources.field_case.holder -eq 'lost_slope' -and $s.resources.pocket_note.holder -eq 'CH-01' -and $s.condition['CH-05'] -eq 'shoulder_injury_needs_rest') 'lost kit/shoulder roots'
    }
    Walk $en $en.root $s @() @() @() @() @()
    Assert (@($g.exits | Where-Object entry -CEQ $en.id).Count -eq 3) "three distinct traces $($en.id)"
}
Assert ($script:SeenNodes.Count -eq 8 -and $script:SeenExits.Count -eq 12 -and $script:SeenEdges.Count -eq 16) 'all nodes/edges/exits traversed'
# Regression cases: consequences are real and differ by history, not interchangeable.
Assert ($exitIndex['ST-EX001'].state.resources.archive_copy.holder -eq 'ANT-01' -and $exitIndex['ST-EX001'].state.resources.probe.holder -eq 'CH-01' -and $exitIndex['ST-EX001'].state.orest_observations.Count -eq 1) '007 voluntary exchange, no liberation'
Assert ($exitIndex['ST-EX002'].state.resources.archive_copy.holder -eq 'CH-01' -and $exitIndex['ST-EX002'].state.orest_observations.Count -eq 0 -and $exitIndex['ST-EX003'].state.positions['CH-01'] -eq 'LOC-02') '007 refusal/road differ'
Assert ($exitIndex['ST-EX004'].state.ruta -eq 'under_supervised_admission_exit_not_free' -and $exitIndex['ST-EX004'].state.positions['CH-01'] -eq 'ST-W') '008 supervised confinement'
Assert ($exitIndex['ST-EX005'].state.orest_observations[0].kind -eq 'self_identified_live_bound_captive_O' -and $exitIndex['ST-EX006'].state.orest_observations[0].kind -eq 'name_overheard_live_bound_man_O_not_self_identified' -and $exitIndex['ST-EX005'].state.alert -ne $exitIndex['ST-EX006'].state.alert) '008 firsthand vs overheard, discovered vs hidden'
Assert ($exitIndex['ST-EX007'].state.ruta -eq 'detained_in_W' -and $exitIndex['ST-EX007'].state.resources.pocket_note.holder -eq 'ANT-01' -and $exitIndex['ST-EX007'].state.resources.archive_copy.condition -eq 'wet_partly_legible' -and $exitIndex['ST-EX007'].state.resources.probe.condition -eq 'broken') '009 captured and deprived of kit'
Assert ($exitIndex['ST-EX008'].state.resources.field_case.holder -eq 'ANT-01' -and $exitIndex['ST-EX008'].state.resources.pocket_note.holder -eq 'CH-01' -and $exitIndex['ST-EX008'].state.orest_observations.Count -eq 0) '009 free with weaker evidence, enemy case'
Assert ($exitIndex['ST-EX009'].state.resources.archive_copy.holder -eq 'lost_slope' -and $exitIndex['ST-EX009'].state.resources.probe.holder -eq 'lost_slope' -and $exitIndex['ST-EX009'].state.resources.partial_memory_note.condition -eq 'new_partial_comparison_not_source_copy') '009 no restored kit or invented enemy recovery'
$esc=$exitIndex['ST-EX010'].state
Assert ($esc.orest -eq 'escaped_post_not_rescued_wrists_bound_hiding_O' -and $esc.positions['NPC-11'] -eq 'ST-O' -and $esc.positions['CH-01'] -eq 'ST-O' -and $esc.positions['ANT-01'] -eq 'ST-O' -and $esc.positions['OP-WARDEN-01'] -eq 'ST-O') '010 escape is pursuit not liberation'
Assert ($exitIndex['ST-EX011'].state.orest_observations.Count -eq 1 -and $exitIndex['ST-EX011'].state.positions['NPC-11'] -eq 'ST-W' -and $exitIndex['ST-EX012'].state.orest_observations.Count -eq 0) '010 evidence without rescue vs return without evidence'
Assert ($g.stats.active_END -eq 0 -and $g.stats.remaining_early_upstream -eq 6) 'statistics reflect no resolution and remaining inputs'
Write-Output "PASS: $script:Checks assertions; 4 exact inputs, 8 decision nodes, 16 edges, 12 independently replayed nonterminal traces, 0 joins, 0 END, 6 early inputs remain. Structural/time/custody/knowledge checks, not proof of prose, psychology, final reachability or physics."
