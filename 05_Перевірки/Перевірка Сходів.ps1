# Author-side validation of 8.4a.1: snapshots, travel bounds, candidate guards.
# Never interpreted as proof of scene chronology or route reachability.
[CmdletBinding()]
param([string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$script:checks = 0
function Assert([bool]$condition,[string]$label) {
    $script:checks++
    if (!$condition) { throw "FAIL: $label" }
}
function Read-Json([string]$path) {
    Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $ProjectRoot $path) | ConvertFrom-Json
}
function Same($a,$b) {
    (ConvertTo-Json -InputObject $a -Depth 80 -Compress) -ceq (ConvertTo-Json -InputObject $b -Depth 80 -Compress)
}
function Ids($actual,$expected,[string]$label) {
    Assert (@($actual).Count -eq @($expected).Count) "$label count"
    Assert (@($actual | Sort-Object -Unique).Count -eq @($actual).Count) "$label unique"
    Assert (@(Compare-Object @($actual | Sort-Object) @($expected | Sort-Object)).Count -eq 0) "$label equality"
}
function AllTrue($contract,[hashtable]$state) {
    foreach($key in $contract.required) {
        if (!$state.ContainsKey($key) -or $state[$key] -isnot [bool] -or !$state[$key]) { return $false }
    }
    return $true
}
$d = Read-Json '03_Граф/Передумови Сходів.json'
$opening = Get-ChildItem (Join-Path $ProjectRoot '03_Граф') -Filter 'Підграф зав*.json'
Assert (@($opening).Count -eq 1) 'opening file unique'
$o = Get-Content -Raw -Encoding UTF8 -LiteralPath $opening.FullName | ConvertFrom-Json
$b = Read-Json '03_Граф/Підграф угоди.json'
$l = Read-Json '03_Граф/Підграф Олвіра.json'
$f = Read-Json '01_Канон/Факти.json'
$m = Read-Json '03_Граф/Передумови макрографа.json'
$e = Read-Json '02_Драматургія/Модель фіналів.json'
$ex = @($o.exits | Where-Object port -eq 'IN-03' | ForEach-Object id)
$bx = @($b.exits | Where-Object crossing -eq 'X-01' | ForEach-Object id)
$od = @('OD-X203B','OD-X303B','OD-X403B')
Ids @($d.entries.id) @($ex+$bx+$od) 'all actual entry identifiers'
Ids @($d.entries | Where-Object kind -eq 'early' | ForEach-Object id) $ex 'early'
Ids @($d.entries | Where-Object id -like 'BX-*' | ForEach-Object id) $bx 'X-01'
Ids @($d.entries | Where-Object id -like 'OD-*' | ForEach-Object id) $od 'X-04'
Assert ($d.entries.Count -eq 15 -and $ex.Count -eq 4 -and $bx.Count -eq 8 -and $od.Count -eq 3) 'partition'
foreach($x in $d.entries) {
    Assert ($x.gate -eq 'not_opened' -and $x.plate_status -ne 'ANT-01' -and $x.anchor -ne 'verified') "no starting success $($x.id)"
    Assert ([bool]($x.knowledge -and $x.goal -and $x.party -and $x.source_boundary -and $x.author_enemy)) "passport complete $($x.id)"
    if($x.id -in $ex) {
        $z = $o.exit_manifest | Where-Object exit -eq $x.id
        $r = $o.exits | Where-Object id -eq $x.id
        Assert (Same $x.source_manifest $z) "opening exact snapshot $($x.id)"
        Assert ($x.day -eq $r.day -and $x.site -eq $r.location -and $x.focus -eq $r.focus) "opening site/day/focus $($x.id)"
        Assert ($x.practice -eq 'unknown_after_T0' -and $x.plate_status -eq 'unverified_no_custody') "no borrowing later skills/items $($x.id)"
    } elseif($x.id -in $bx) {
        $z = $b.route_manifest | Where-Object target -eq $x.id
        if(!$z){$z=$b.route_manifest | Where-Object {$_.state.id -eq $x.id}}
        Assert (Same $x.source_manifest $z) "BX exact snapshot $($x.id)"
        Assert ($x.day -eq $z.state.day -and $x.site -eq $z.state.site -and $x.practice -eq $z.state.practice -and $x.plate_status -eq $z.state.plate) "BX state $($x.id)"
        $holder = $z.positions | Where-Object actor -eq $x.plate_status
        $isara = $z.positions | Where-Object actor -eq 'ANT-02'
        Assert ($holder.site -eq $x.site -and $isara.site -eq $x.isara_site) "BX plate / Isara location $($x.id)"
        Assert ($z.plate_custody[-1].to -eq $x.plate_status) "BX last physical holder $($x.id)"
        if($x.id -match '0[45]$'){
            foreach($a in @('RS-PER-03','RS-PER-04','RS-PER-07')){
                $p = $z.positions | Where-Object actor -eq $a
                Assert ($p.site -eq 'LOC-02' -and $p.last_arrival -eq 26) "late workers actual location $($x.id)/$a"
            }
            Assert ($x.master_workers -eq 'LOC-02:released_arrived_T26' -and $x.orest_known_day -eq 21) "late dated testimony $($x.id)"
        } else {
            Assert ($x.orest_known_day -eq 7) "T7 testimony is dated $($x.id)"
        }
    } else {
        $z = $l.route_manifest | Where-Object outcome -eq $x.id
        Assert (Same $x.source_manifest $z) "OD exact snapshot $($x.id)"
        Assert ($x.day -eq $z.day -and $x.site -eq $z.site -and $x.practice -eq $z.practice) "OD state $($x.id)"
        Assert ($z.plate -like "$($x.plate_status)@*" -and $z.positions.PSObject.Properties[$x.plate_status].Value -eq $x.site) "OD holder $($x.id)"
        if($x.id -ne 'OD-X203B'){
            Assert ($z.positions.'RS-PER-03' -eq 'LOC-01' -and $z.positions.'RS-PER-07' -eq 'LOC-01' -and $x.master_workers -eq 'LOC-01:released_arrived_T23' -and $x.orest_known_day -eq 7) "OD released workers and dated testimony"
            Assert ($x.practice -eq 'training_started_no_proof' -and $x.isara_site -eq $z.positions.'ANT-02') "OD partial skill"
        } else {
            Assert ($x.orest_known_day -eq 0 -and $x.practice -eq 'not_established') 'OD independent early testimony'
        }
    }
}
# Paths use only existing undirected geographical connections; earliest values are bounds.
$dist = @{}
foreach($line in (Get-Content -Encoding UTF8 (Join-Path $ProjectRoot '01_Канон/Карта локацій.md'))){
    if($line -match '^\| (LOC-\d+) \| (LOC-\d+) \| (\d+) \|'){
        $dist["$($Matches[1])/$($Matches[2])"]=[int]$Matches[3]
        $dist["$($Matches[2])/$($Matches[1])"]=[int]$Matches[3]
    }
}
Assert ($dist.Count -eq 20) 'canonical connections'
Ids @($d.movement.entry) @($d.entries.id) 'movement rows'
foreach($r in $d.movement){
    $x = $d.entries | Where-Object id -eq $r.entry
    Assert ($r.status -eq 'lower_bound_only_not_actual_departure') "lower bound not event $($r.entry)"
    Assert ($r.route[0].site -eq $x.site -and $r.route[0].earliest_if_depart_at_entry -eq $x.day -and $r.route[-1].site -eq 'LOC-09') "route endpoints $($r.entry)"
    $t = $x.day
    for($i=1;$i -lt $r.route.Count;$i++){
        $key = "$($r.route[$i-1].site)/$($r.route[$i].site)"
        Assert ($dist.ContainsKey($key)) "known road $key"
        $t += $dist[$key]
        Assert ($r.route[$i].earliest_if_depart_at_entry -eq $t) "time bound $($r.entry)/$key"
    }
    Assert ($r.earliest_unconditional_math -eq $t -and $r.nominal_days -eq ($t-$x.day)) "arrival math $($r.entry)"
}
Assert ($f.facts.Count -eq 61 -and @($f.facts.id | Sort-Object -Unique).Count -eq 61 -and $d.canon_facts -eq 61) 'canon integrity'
foreach($a in @(@('MAG-011','DEC-029'),@('MAG-012','DEC-034'))){
    $fact = @($f.facts | Where-Object id -eq $a[0])
    Assert ($fact.Count -eq 1 -and $fact[0].status -eq 'approved' -and $fact[0].source -match $a[1]) "approved $($a[0])"
}
Assert ($d.mechanics.Count -eq 12 -and @($d.mechanics.id|Sort-Object -Unique).Count -eq 12) 'ST-M IDs'
$decisions = Get-Content -Raw -Encoding UTF8 (Join-Path $ProjectRoot '01_Канон/Рішення.md')
foreach($rule in $d.mechanics){
    Assert ([bool]($rule.approved_part -and $rule.proposal -and $rule.demonstration -and $rule.limit)) "mechanic candidate fields $($rule.id)"
    foreach($ref in $rule.refs){
        Assert ($ref -in $f.facts.id -or $ref -in $m.rules.id -or ($ref -like 'PROP-*' -and $decisions.Contains($ref))) "rule source $ref"
    }
}
Assert ($d.contracts.Count -eq 7 -and @($d.contracts.id|Sort-Object -Unique).Count -eq 7) 'ST-C IDs'
foreach($c in $d.contracts){
    Assert ($c.rule -eq 'AND' -and $c.status -eq 'candidate_contract' -and $c.required.Count -gt 0 -and @($c.required|Sort-Object -Unique).Count -eq $c.required.Count) "contract shape $($c.id)"
    $s=@{}; foreach($key in $c.required){$s[$key]=$true}
    Assert (AllTrue $c $s) "full $($c.id)"
    Assert (!(AllTrue $c @{})) "empty $($c.id)"
    foreach($key in $c.required){
        $bad=$s.Clone(); $bad.Remove($key); Assert (!(AllTrue $c $bad)) "missing $($c.id)/$key"
        $bad=$s.Clone(); $bad[$key]=$false; Assert (!(AllTrue $c $bad)) "false $($c.id)/$key"
        $bad=$s.Clone(); $bad[$key]='true'; Assert (!(AllTrue $c $bad)) "type $($c.id)/$key"
    }
}
$sc = @{}; foreach($c in $d.contracts){$sc[$c.id]=$c}
Assert ('varek_inside_capture_boundary_for_entire_lock' -in $sc['ST-C02'].required -and 'no_immediate_exit_verified' -in $sc['ST-C02'].required) 'real restraint through final lock'
foreach($common in @('inner_anchor_intact','outer_anchor_ready','physical_access_P_C','true_plate_physically_seated','stabilizer_physically_seated')){
    Assert ($common -in $sc['ST-C01'].required -and $common -in $sc['ST-C02'].required) "shared physical basis $common"
}
Assert ('both_modes_unavailable_verified' -in $sc['ST-C03'].required -and 'irreversible_anchor_damage_confirmed' -in $sc['ST-C03'].required) 'both modes lost'
Assert ('unassisted_response_reproduced' -in $sc['ST-C06'].required -and 'opening_physically_confirmed' -notin $sc['ST-C06'].required) 'skill not gate activation'
$sm=$d.state_machine
Assert ($sm.states.Count -eq 6 -and $sm.transitions.Count -eq 9 -and $sm.forbidden.Count -eq 7) 'state machine shape'
function Step([string]$from,[string]$event,[hashtable]$state){
    $tr=@($sm.transitions|Where-Object {$_.from -eq $from -and $_.event -eq $event})
    if($tr.Count -ne 1){return $null}
    $guard=$tr[0].guard
    if($sc.ContainsKey($guard)) { if(!(AllTrue $sc[$guard] $state)){return $null} }
    elseif(!$state.ContainsKey($guard) -or $state[$guard] -isnot [bool] -or !$state[$guard]) {return $null}
    return $tr[0].to
}
foreach($tr in $sm.transitions){
    Assert ($tr.from -in $sm.states -and $tr.to -in $sm.states -and [bool]$tr.event) 'state transition references'
    $s=@{}
    if($sc.ContainsKey($tr.guard)){foreach($k in $sc[$tr.guard].required){$s[$k]=$true}}else{$s[$tr.guard]=$true}
    Assert ((Step $tr.from $tr.event $s) -eq $tr.to) "guarded $($tr.from)/$($tr.event)"
    Assert ($null -eq (Step $tr.from $tr.event @{})) "missing guard $($tr.from)/$($tr.event)"
    Assert ($null -eq (Step $tr.from 'wrong_event' $s)) "wrong event $($tr.from)"
}
$full=@{}; foreach($c in $d.contracts){foreach($k in $c.required){$full[$k]=$true}}
foreach($k in $sm.transitions.guard){$full[$k]=$true}
foreach($from in @('open_active','disabled_irreversible','sealed')){
    foreach($ev in @($sm.transitions.event|Sort-Object -Unique)){
        Assert ($null -eq (Step $from $ev $full)) "no unproved transition out of $from/$ev"
    }
}
Assert ($null -eq (Step 'inactive_unprepared' 'activation_completed' $full)) 'no direct activation'
Assert ($null -eq (Step 'inactive_unprepared' 'final_lock_completed' $full)) 'no direct seal'
Assert ($e.endings.Count -eq 25) 'catalogue remains 25'
Ids @($d.endings.id) @('END-09','END-10','END-11','END-12') 'ending candidates'
foreach($end in $d.endings){
    Assert ($end.id -in $e.endings.id -and $end.contract -in $d.contracts.id -and $end.status -like '*not_reachable_yet') "candidate ending $($end.id)"
}
Assert ($d.stats.actual_new_routes -eq 0 -and $d.independent_enemy.Count -eq 7 -and $d.geometry.Count -eq 5) 'no invented routes; bounded geometry/schedule'
Assert ($d.questions.Count -eq 2 -and 'OPEN-012' -in $d.questions.id -and 'OPEN-013' -in $d.questions.id) 'open questions retained'
Write-Output "PASS: $script:checks checks; 15 exact source snapshots, 15 travel bounds, 12 candidate mechanisms, 7 symbolic contracts, 9 guarded transitions, 4 candidate ending types; 61 canonical facts. No new routes or ending reachability established."

