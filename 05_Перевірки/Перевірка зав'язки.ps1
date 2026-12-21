# Author-facing verification tool, stage 8.2. This checks the opening only.
[CmdletBinding()]
param([string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function Read-Json([string]$relative) {
    Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $ProjectRoot $relative) | ConvertFrom-Json
}
function Assert([bool]$condition, [string]$message) {
    if (!$condition) { throw "FAIL: $message" }
    $script:assertions++
}
function Require-Tags($required,[hashtable]$state,[string]$where) {
    foreach($tag in $required) { Assert ($state.ContainsKey($tag)) "missing $tag at $where" }
}
function Update-State($object,[hashtable]$state) {
    $next=$state.Clone()
    foreach($tag in $object.removes) {
        Assert ($next.ContainsKey($tag)) "cannot remove absent $tag at $($object.id)"
        $next.Remove($tag)
    }
    foreach($tag in $object.adds) {
        Assert (!$next.ContainsKey($tag)) "duplicated state event $tag at $($object.id)"
        $next[$tag]=$true
    }
    return $next
}
function Check-MutualExclusion([hashtable]$state,[string[]]$tags,[string]$where) {
    $present=@($tags | Where-Object {$state.ContainsKey($_)})
    Assert ($present.Count -le 1) "mutually exclusive flags $($present -join ', ') at $where"
}
function Imply([hashtable]$state,[string]$ifTag,[string[]]$thenTags,[string]$where) {
    if($state.ContainsKey($ifTag)) { Require-Tags $thenTags $state "$where / $ifTag" }
}
function Compare-IdSet([string[]]$a, [string[]]$b, [string]$label) {
    Assert ($a.Count -eq $b.Count) "$label count mismatch"
    Assert (@(Compare-Object ($a | Sort-Object) ($b | Sort-Object)).Count -eq 0) "$label values mismatch"
}
$script:assertions=0
$g=Read-Json "03_Граф\Підграф зав'язки.json"
$f=Read-Json '03_Граф\Передумови макрографа.json'
$c=Read-Json '01_Канон\Персонажі.json'
$v=Read-Json '02_Драматургія\Нова модель подій.json'
$canon=Read-Json '01_Канон\Факти.json'
$actors=@($c.characters.id)+@($v.antagonist.id)+@($v.supporting.id)
$nodes=@{}; $exits=@{}; $seen=@{}; $routes=@{}
$allIds=@($g.nodes.id)+@($g.edges.id)+@($g.exits.id)
Assert ($allIds.Count -eq @($allIds|Sort-Object -Unique).Count) 'duplicate ID'
Assert ($g.nodes.Count -eq 14 -and $g.exits.Count -eq 18 -and $g.edges.Count -eq 31) 'unexpected counts'
Assert ($g.start -eq 'OP-001' -and $g.status -eq 'candidate_opening_subgraph_8_2') 'start/status'
Assert ($g.stats.complete_endings -eq 0) 'opening must not invent complete endings'
Compare-IdSet @($g.fixed_world_events.event) @('NEW-EV-01','NEW-EV-02','NEW-EV-03') 'fixed world events'
foreach($n in $g.nodes) {
    $nodes[$n.id]=$n
    Assert ($n.pov -in $actors -and $n.location -match '^LOC-\d+$') "unknown person/location $($n.id)"
    Assert ($n.start_order -le $n.end_order -and [math]::Floor($n.start_order) -eq $n.day_start -and [math]::Floor($n.end_order) -eq $n.day_end) "invalid day/order $($n.id)"
    foreach($event in $n.context_events){Assert ($event -in $v.events.id) "unknown event $event"}
    Assert ([bool]($n.scene -and $n.emotion -and $n.boundary)) "empty scene $($n.id)"
}
foreach($p in $g.exits) {
    $exits[$p.id]=$p
    Assert ($p.port -in $f.entry_ports.id -and $p.port -ne 'IN-06') "bad early entry port $($p.id)"
    Assert (!$p.terminal -and $p.status -eq 'interface_pending_next_package') "exit presented as ending $($p.id)"
    Assert ($p.focus -in $actors -and $p.from -in $nodes.Keys) "exit actor/source $($p.id)"
    Assert ($p.location -eq $nodes[$p.from].location -and $p.day -eq $nodes[$p.from].day_end) "exit location/day changed $($p.id)"
    Assert ([bool]($p.entry -and $p.carry -and $p.requires.Count)) "empty exit $($p.id)"
}
Compare-IdSet @($g.exits.port|Sort-Object -Unique) @('IN-01','IN-02','IN-03','IN-04','IN-05') 'five early ports'
foreach($e in $g.edges) {
    Assert ($nodes.ContainsKey($e.from) -and ($nodes.ContainsKey($e.to) -or $exits.ContainsKey($e.to))) "unresolved edge $($e.id)"
    Assert ($e.kind -in @('action','perspective','action_then_pov')) "bad edge kind $($e.id)"
    if($e.kind -eq 'perspective'){Assert ($e.actor -eq 'reader') "perspective actor $($e.id)"}
    else {Assert ($e.actor -eq $nodes[$e.from].pov) "decision actor differs from current focus $($e.id)"}
    Assert ([bool]($e.label -and $e.reason)) "missing reader choice $($e.id)"
    Assert ($e.label -notmatch '(?i)якщо (ви|раніше|читали|записали|обрали)') "conditional reader choice $($e.id)"
    if($nodes.ContainsKey($e.to)){Assert ($nodes[$e.to].start_order -ge $nodes[$e.from].end_order) "chronology reversal $($e.id)"}
    else{Assert ($exits[$e.to].from -eq $e.from) "exit source mismatch $($e.id)"}
}
# Expect a tree: no joins yet. Different states are deliberately not merged.
foreach($n in $g.nodes) {
    $incoming=@($g.edges|Where-Object to -eq $n.id)
    $outgoing=@($g.edges|Where-Object from -eq $n.id)
    Assert ($incoming.Count -eq $(if($n.id -eq $g.start){0}else{1})) "opening joins/orphan $($n.id)"
    Assert ($outgoing.Count -ge 2 -and $outgoing.Count -le 3) "invalid choice count $($n.id)"
}
foreach($p in $g.exits){Assert (@($g.edges|Where-Object to -eq $p.id).Count -eq 1) "unreachable or merged exit $($p.id)"}
Write-Output 'PASS: structural IDs, 2–3 choices per block, five early entry ports, all references, no premature TIME entry or terminal final.'
function Validate-Knowledge([hashtable]$state,[int]$day,[string]$where) {
    Check-MutualExclusion $state @('T_CHOICE_SHADOW','T_CHOICE_RESCUE','T_OFFSTAGE_PROTECT_ATTEMPT') $where
    Check-MutualExclusion $state @('DRAFT_SHARED_EARLY','DRAFT_SHARED_LATER','DRAFT_NOT_YET_SHARED') $where
    Check-MutualExclusion $state @('MSG01_SENT','MSG02_SENT') $where
    Check-MutualExclusion $state @('I_DISCLOSED_ROLE','I_ROLE_WITHHELD') $where
    Imply $state 'T_STAIRS_WORD_HEARD' @('T_CHOICE_SHADOW') $where
    Imply $state 'MSG01_SENT' @('T_LOCAL_GROUP_HELPED','T_CHOICE_RESCUE') $where
    Imply $state 'MSG02_SENT' @('T_CHOICE_SHADOW','T_STAIRS_WORD_HEARD','T_SHADOW_LOST') $where
    Imply $state 'MSG01_AT_LOC04_RELAY' @('MSG01_SENT') $where
    Imply $state 'MSG01_AT_LOC05_RELAY' @('MSG01_AT_LOC04_RELAY') $where
    Imply $state 'MSG01_AT_LOC05' @('MSG01_AT_LOC04_RELAY') $where
    Imply $state 'MSG01_AT_LOC06' @('MSG01_AT_LOC05_RELAY') $where
    Imply $state 'MSG01_AT_LOC07' @('MSG01_AT_LOC06') $where
    Imply $state 'ILAR_REPORT_KNOWN' @('MSG01_AT_LOC04') $where
    Imply $state 'LADA_REPORT_KNOWN' @('MSG01_AT_LOC06') $where
    Imply $state 'BOREN_REPORT_KNOWN' @('MSG01_AT_LOC07') $where
    Imply $state 'R_S_REPORT_KNOWN' @('MSG01_AT_LOC05') $where
    Imply $state 'R_S_STAIRS_CLUE' @('SOURCE01_SEEN','R_ANOMALY_OBSERVED') $where
    Imply $state 'T_KNOWS_ISARA_CLAIM' @('I_DISCLOSED_ROLE') $where
    Imply $state 'LADA_AT_LOC07' @('LADA_TRAVEL_FROM_LOC06','LADA_REPORT_KNOWN','LADA_HANDOFF_AVAILABLE') $where
    $minDay=@{MSG01_AT_LOC04=2;MSG01_AT_LOC04_RELAY=2;MSG01_AT_LOC05=4;MSG01_AT_LOC05_RELAY=4;MSG01_AT_LOC06=5;MSG01_AT_LOC07=7;REFUGEE_WITNESS_AT_LOC06=6;LADA_AT_LOC07=8}
    foreach($tag in $minDay.Keys){if($state.ContainsKey($tag)){Assert ($day -ge $minDay[$tag]) "premature arrival $tag at $where"}}
}
function Walk([string]$id,[hashtable]$state,[string[]]$path,[string[]]$edgePath) {
    Assert ($id -notin $path) "cycle $id"
    Assert (!$seen.ContainsKey($id)) "unexpected merge $id"
    $seen[$id]=$true
    if($exits.ContainsKey($id)) {
        $p=$exits[$id]
        Require-Tags $p.requires $state $id
        Validate-Knowledge $state $p.day $id
        $route=$g.exit_manifest | Where-Object exit -eq $id
        Assert ($null -ne $route -and $route.port -eq $p.port) "manifest missing $id"
        Assert (($route.block_path -join '|') -eq ($path -join '|')) "manifest block path mismatch $id"
        Assert (($route.edge_path -join '|') -eq ($edgePath -join '|')) "manifest edge path mismatch $id"
        Compare-IdSet @($route.state_tags) @($state.Keys) "manifest state $id"
        $routes[$id]=$path
        return
    }
    $n=$nodes[$id]
    Require-Tags $n.requires $state $id
    $after=Update-State $n $state
    Validate-Knowledge $after $n.day_end $id
    foreach($edge in $g.edges | Where-Object from -eq $id) {
        Require-Tags $edge.requires $after $edge.id
        $next=Update-State $edge $after
        # Delivery and travel flags added by an edge occur during elapsed time, verified at destination.
        $targetDay=if($nodes.ContainsKey($edge.to)){$nodes[$edge.to].day_start}else{$exits[$edge.to].day}
        Validate-Knowledge $next $targetDay $edge.id
        Walk $edge.to $next (@($path)+$id) (@($edgePath)+$edge.id)
    }
}
Walk $g.start @{} @() @()
Assert ($seen.Count -eq $g.nodes.Count+$g.exits.Count) 'disconnected opening nodes or exits'
Assert ($routes.Count -eq $g.exit_manifest.Count -and $routes.Count -eq 18) 'partial path count'
# Map-based minimum relay distances. Calendar order is discrete at this level.
$map=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $ProjectRoot '01_Канон\Карта локацій.md')
$links=@{}
foreach($m in [regex]::Matches($map,'(?m)^\|\s*(LOC-\d+)\s*\|\s*(LOC-\d+)\s*\|\s*(\d+)\s*\|')){
    $a=$m.Groups[1].Value; $b=$m.Groups[2].Value; $value=[int]$m.Groups[3].Value
    $links["$a|$b"]=$value;$links["$b|$a"]=$value
}
$msg=$g.messages|Where-Object id -eq 'MSG-01'
for($i=1;$i -lt $msg.stops.Count;$i++){
    $a=$msg.stops[$i-1]; $b=$msg.stops[$i];$key="$($a.site)|$($b.site)"
    Assert ($links.ContainsKey($key)) "message route missing map leg $key"
    Assert (($b.day-$a.day) -ge $links[$key]) "message travels too quickly $key"
}
Assert ($nodes['OP-012'].day_start-$nodes['OP-009'].day_end -ge $links['LOC-06|LOC-07']) 'Lada travel too fast'
Compare-IdSet @($g.exit_manifest.exit) @($g.exits.id) 'route manifest exits'
Assert ($canon.facts.Count -eq 61) 'canonical fact count'
Write-Output 'PASS: 14 opening blocks, 31 choice edges, 18 nonterminal exits; 18 unique partial paths, zero merges, zero cycles.'
Write-Output 'PASS: every possible entry state meets all visible choice requirements; 18 exit-tag snapshots match traversal; knowledge flags, contradictory route states, and physical relay timing verified.'
foreach($family in $g.exits | Group-Object port | Sort-Object Name){Write-Output "$($family.Name): $($family.Count) exit variant(s)"}
Write-Output "PASS: $script:assertions structural/state/chronological assertions."
Write-Output 'LIMITATION: Candidate opening only. No full END reaches yet, no final paragraph count, no exact clock or validated complete physical/magical state. All later events must be connected and checked in future packages.'
