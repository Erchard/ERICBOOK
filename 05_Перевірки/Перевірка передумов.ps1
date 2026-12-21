# Author-side validation of candidate macrograph contracts (stage 8.1).
# This does not prove route reachability; it tests only the proposed requirements and IDs.
[CmdletBinding()]
param([string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function Read-Json([string]$relative) {
    Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $ProjectRoot $relative) | ConvertFrom-Json
}
function Assert([bool]$condition, [string]$message) {
    if (!$condition) { throw "FAIL: $message" }
}
function Test-Contract($contract, [hashtable]$state) {
    if ($contract.rule -ne 'AND') { throw "Unsupported rule: $($contract.rule)" }
    foreach ($key in $contract.required) {
        if (!$state.ContainsKey($key) -or $state[$key] -isnot [bool] -or !$state[$key]) { return $false }
    }
    return $true
}
function Assert-ExactIds([string[]]$actual,[string[]]$expected,[string]$label) {
    Assert ($actual.Count -eq $expected.Count) "$label count"
    Assert (@($actual | Sort-Object -Unique).Count -eq $actual.Count) "$label duplicate IDs"
    Assert (@(Compare-Object ($actual | Sort-Object) ($expected | Sort-Object)).Count -eq 0) "$label IDs"
}
$d = Read-Json '03_Граф\Передумови макрографа.json'
$f = Read-Json '02_Драматургія\Сімейства маршрутів.json'
$e = Read-Json '02_Драматургія\Модель фіналів.json'
$facts = Read-Json '01_Канон\Факти.json'
Assert ($d.status -eq 'candidate_stage_8_1') 'candidate status'
Assert ($d.rules.Count -eq 20) '20 rules'
Assert (@($d.rules.id | Sort-Object -Unique).Count -eq 20) 'unique rule IDs'
Assert-ExactIds @($d.end_audit.ending) @($e.endings.id) 'endings'
Assert-ExactIds @($d.crossing_audit.id) @($f.candidate_crossings.id) 'crossings'
Assert-ExactIds @($d.entry_ports.family) @($f.families.id) 'family ports'
Assert (@($d.entry_ports.id|Sort-Object -Unique).Count -eq 6) 'unique port IDs'
foreach ($a in $d.end_audit) {
    Assert ([bool]($a.required -and $a.chain -and $a.distinct)) "end audit incomplete $($a.ending)"
    foreach ($mr in $a.mechanics) { Assert ($mr -in $d.rules.id) "unknown rule $mr in $($a.ending)" }
    $ending = $e.endings | Where-Object id -eq $a.ending
    Assert (($a.status -eq 'conditional_TIME') -eq [bool]$ending.requires_TIME) "TIME flag disagreement $($a.ending)"
}
foreach($x in $d.crossing_audit) {
    $old = $f.candidate_crossings | Where-Object id -eq $x.id
    Assert ($x.from -eq $old.from -and $x.to -eq $old.to) "crossing endpoints $($x.id)"
    Assert ([bool]($x.condition -and $x.carry -and $x.warning)) "incomplete crossing $($x.id)"
}
foreach($port in $d.entry_ports) {
    Assert ([bool]($port.gate -and $port.carry -and $port.note)) "incomplete entrance $($port.id)"
    Assert (($port.family -eq 'FAM-06') -eq ($port.status -eq 'conditional_TIME')) "TIME port $($port.id)"
}
Assert ($facts.facts.Count -eq 61) 'canon count'
Write-Output "PASS: 20 rules, 25 ending audits, 13 crossing contracts, 6 ports; references and TIME flags valid; 61 canonical facts."
$tests = 0
foreach ($c in $d.symbolic_contracts) {
    Assert ($c.required.Count -gt 0) "empty requirement list $($c.id)"
    Assert (@($c.required | Sort-Object -Unique).Count -eq $c.required.Count) "duplicate conditions $($c.id)"
    $full = @{}; foreach ($key in $c.required) { $full[$key] = $true }
    Assert (Test-Contract $c $full) "positive case $($c.id)"; $tests++
    Assert (!(Test-Contract $c @{})) "empty case $($c.id)"; $tests++
    foreach ($key in $c.required) {
        $missing = $full.Clone(); $missing.Remove($key)
        Assert (!(Test-Contract $c $missing)) "missing $key in $($c.id)"; $tests++
        $falseCase = $full.Clone(); $falseCase[$key] = $false
        Assert (!(Test-Contract $c $falseCase)) "false $key in $($c.id)"; $tests++
        $wrongType = $full.Clone(); $wrongType[$key] = 'false'
        Assert (!(Test-Contract $c $wrongType)) "untyped $key in $($c.id)"; $tests++
    }
    Write-Output "PASS: $($c.id) — $($c.required.Count) required conditions; complete, empty, missing, false and wrong-type cases."
}
# Derive shortest walking distances directly from the canonical map table, not copied constants.
$map = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $ProjectRoot '01_Канон\Карта локацій.md')
$connections = [regex]::Matches($map, '(?m)^\|\s*(LOC-\d+)\s*\|\s*(LOC-\d+)\s*\|\s*(\d+)\s*\|')
Assert ($connections.Count -gt 0) 'canonical walking table not parsed'
$adj = @{}
foreach ($m in $connections) {
    $a = $m.Groups[1].Value; $b = $m.Groups[2].Value; $n = [int]$m.Groups[3].Value
    if (!$adj.ContainsKey($a)) { $adj[$a] = @{} }
    if (!$adj.ContainsKey($b)) { $adj[$b] = @{} }
    $adj[$a][$b] = $n; $adj[$b][$a] = $n
}
function Get-WalkDistance([string]$origin,[string]$destination) {
    Assert ($adj.ContainsKey($origin) -and $adj.ContainsKey($destination)) "unknown locations"
    $distances = @{}; $unvisited = @{}
    foreach ($loc in $adj.Keys) { $distances[$loc] = [double]::PositiveInfinity; $unvisited[$loc] = $true }
    $distances[$origin] = 0
    while ($unvisited.Count -gt 0) {
        $current = @($unvisited.Keys | Sort-Object { $distances[$_] })[0]
        if ($current -eq $destination) { return $distances[$current] }
        $unvisited.Remove($current)
        foreach ($neighbor in $adj[$current].Keys) {
            $newDistance = $distances[$current] + $adj[$current][$neighbor]
            if ($newDistance -lt $distances[$neighbor]) { $distances[$neighbor] = $newDistance }
        }
    }
}
foreach ($target in $d.timeline_baseline.walking_days.psobject.Properties) {
    $actual=Get-WalkDistance $d.timeline_baseline.origin $target.Name
    Assert ($actual -eq [int]$target.Value) "map distance $($target.Name): $actual != $($target.Value)"
    Write-Output "PASS: $($d.timeline_baseline.origin) -> $($target.Name) = $actual days"
}
$actual=Get-WalkDistance 'LOC-05' 'LOC-09'
Assert ($actual -eq $d.timeline_baseline.olvir_to_stairs_days) 'Olvir -> Stairs walking time'
Write-Output "PASS: LOC-05 -> LOC-09 = $actual days; parsed $($connections.Count) canonical map edges."
Write-Output "PASS: $tests symbolic cases across $($d.symbolic_contracts.Count) contracts."
Write-Output "LIMITATION: This is a candidate contract/schema test, not a complete macrograph or playthrough."
