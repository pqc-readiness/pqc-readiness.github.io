<#
.SYNOPSIS
Checks which hybrid post-quantum groups a TLS 1.3 endpoint selects, using only Windows PowerShell.

.DESCRIPTION
Windows does not report the key exchange group of its own connections. This script asks the server instead:
it sends a TLS 1.3 ClientHello that offers one group and no key, and the server must name the group it wants.
The handshake stops there, so this shows what the server selects, not a finished connection.
It also shows which groups Windows itself offers. It changes no settings and saves nothing.

.EXAMPLE
powershell -ExecutionPolicy Bypass -File .\Test-PqcEndpoint.ps1 example.com:443
#>
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9.-]{0,252}(:\d{1,5})?$')]
    [string]$Endpoint,
    [switch]$Json
)

$ErrorActionPreference = 'Stop'
$HostName, $Port = $Endpoint -split ':'
if (-not $Port) { $Port = 443 }
$Port = [int]$Port
$ConnectTimeout = 4000
$ReadTimeout = 5000

$Hybrid = @(
    @{ Name = 'X25519MLKEM768'; Ids = @(0x11EC) }
    @{ Name = 'SecP256r1MLKEM768'; Ids = @(0x11EB) }
    @{ Name = 'SecP384r1MLKEM1024'; Ids = @(0x11ED) }
)
$Classical = @{ Name = 'X25519:P-256:P-384'; Ids = @(0x001D, 0x0017, 0x0018) }
$GroupNames = @{ 0x11EC = 'X25519MLKEM768'; 0x11EB = 'SecP256r1MLKEM768'; 0x11ED = 'SecP384r1MLKEM1024'; 0x001D = 'X25519'; 0x0017 = 'P-256'; 0x0018 = 'P-384' }
# A ServerHello with this fixed random value is a HelloRetryRequest (RFC 8446, section 4.1.3).
$RetryRandom = 'CF21AD74E59A6111BE1D8C021E65B891C2A211167ABB8C5E079E09E2C8A8339C'

function Get-UInt16([int]$Value) { [byte[]]@((($Value -shr 8) -band 255), ($Value -band 255)) }
function Add-Length([byte[]]$Data) { [byte[]]((Get-UInt16 $Data.Length) + $Data) }
function Get-Extension([int]$Type, [byte[]]$Data) { [byte[]]((Get-UInt16 $Type) + (Add-Length $Data)) }

function New-ClientHello([int[]]$Ids) {
    $random = New-Object byte[] 64
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    $generator.GetBytes($random)
    $generator.Dispose()
    $extensions = @()
    $address = $null
    if (-not [Net.IPAddress]::TryParse($HostName, [ref]$address)) {
        $name = [Text.Encoding]::ASCII.GetBytes($HostName)
        $extensions += Get-Extension 0 (Add-Length ([byte[]](@(0) + (Add-Length $name))))
    }
    $groups = @($Ids | ForEach-Object { Get-UInt16 $_ })
    $extensions += Get-Extension 10 (Add-Length $groups)
    $extensions += Get-Extension 13 (Add-Length ([byte[]]@(9, 4, 9, 5, 9, 6, 4, 3, 5, 3, 6, 3, 8, 4, 8, 5, 8, 6, 4, 1, 5, 1, 6, 1)))  # ML-DSA first, for servers with only a post-quantum certificate
    $extensions += Get-Extension 43 ([byte[]]@(2, 3, 4))  # TLS 1.3 only
    $extensions += Get-Extension 51 ([byte[]]@(0, 0))     # No key, so the server has to name a group
    $body = @(3, 3) + $random[0..31] + @(32) + $random[32..63] + @(0, 6, 0x13, 1, 0x13, 2, 0x13, 3) + @(1, 0) + (Add-Length $extensions)
    $message = @(1, 0) + (Get-UInt16 $body.Length) + $body
    [byte[]](@(22, 3, 1) + (Get-UInt16 $message.Length) + $message)
}

function Read-Exact($Stream, [int]$Count) {
    $buffer = New-Object byte[] $Count
    $done = 0
    while ($done -lt $Count) {
        $read = $Stream.Read($buffer, $done, $Count - $done)
        if ($read -eq 0) { throw 'closed' }
        $done += $read
    }
    , $buffer
}

function Read-Selection([byte[]]$Data, [int[]]$Ids) {
    # Returns the group named in a TLS 1.3 HelloRetryRequest, or null for anything else.
    if ($Data.Length -lt 44 -or $Data[0] -ne 2) { return $null }
    if (([BitConverter]::ToString($Data, 6, 32) -replace '-') -ne $RetryRandom) { return $null }
    $position = 39 + $Data[38] + 3
    if ($position + 2 -gt $Data.Length) { return $null }
    $end = [Math]::Min($Data.Length, $position + 2 + $Data[$position] * 256 + $Data[$position + 1])
    $position += 2
    $version = 0
    $group = 0
    while ($position + 6 -le $end) {
        $type = $Data[$position] * 256 + $Data[$position + 1]
        $length = $Data[$position + 2] * 256 + $Data[$position + 3]
        $value = $Data[$position + 4] * 256 + $Data[$position + 5]
        if ($type -eq 43 -and $length -eq 2) { $version = $value }
        if ($type -eq 51 -and $length -eq 2) { $group = $value }
        $position += 4 + $length
    }
    if ($version -eq 0x0304 -and $Ids -contains $group) { return $GroupNames[$group] }
    return $null
}

function Test-Group($Offer) {
    $answer = [ordered]@{ groups = $Offer.Name; result = 'no_answer'; group = $null; output = @() }
    $client = New-Object Net.Sockets.TcpClient
    $connected = $false
    try {
        $task = $client.ConnectAsync($HostName, $Port)
        if (-not $task.Wait($ConnectTimeout)) { throw 'timeout' }
        $connected = $true
        $stream = $client.GetStream()
        $stream.ReadTimeout = $ReadTimeout
        $hello = New-ClientHello $Offer.Ids
        $stream.Write($hello, 0, $hello.Length)
        $header = Read-Exact $stream 5
        $length = $header[3] * 256 + $header[4]
        if ($length -gt 16640) { throw 'not TLS' }
        $data = Read-Exact $stream $length
        if ($header[0] -eq 22) { $answer.group = Read-Selection $data $Offer.Ids }
        if ($answer.group) {
            $answer.result = 'accepted'
            $answer.output = @("Server selected group: $($answer.group)")
        } elseif ($header[0] -eq 21 -and $length -eq 2) {
            # Only handshake_failure and protocol_version are a plain "no".
            if ($data[1] -eq 40 -or $data[1] -eq 70) { $answer.result = 'refused' }
            $answer.output = @("Server sent TLS alert $($data[1])")
        } else {
            $answer.output = @('The server sent an answer that this test does not understand.')
        }
    } catch {
        $answer.output = @(if ($connected) { 'Connected, but no clear TLS answer came back.' } else { 'Could not find or connect to this host and port.' })
    } finally {
        $client.Close()
    }
    [pscustomobject]@{ Reached = $connected; Answer = $answer }
}

function Get-WindowsOffer {
    try { $groups = @(Get-TlsEccCurve | ForEach-Object { $_ }) } catch { return $null }
    # Match the ML-KEM names exactly as Windows spells them, such as x25519_mlkem768.
    [ordered]@{ groups = $groups; hybrid = [bool]($groups -match '_mlkem') }
}

$first = Test-Group $Classical
$classicalAnswer = $first.Answer
$hybridAnswers = @(foreach ($offer in $Hybrid) {
    if ($first.Reached) { (Test-Group $offer).Answer }
    else { [ordered]@{ groups = $offer.Name; result = 'no_answer'; group = $null; output = $classicalAnswer.output } }
})
$windows = Get-WindowsOffer

if ($Json) {
    [ordered]@{ hybrid = $hybridAnswers; classical = $classicalAnswer; windows = $windows } | ConvertTo-Json -Depth 5 -Compress
    exit 0
}

"Endpoint: ${HostName}:$Port"
foreach ($answer in $hybridAnswers + @($classicalAnswer)) { '  {0,-20} {1,-10} {2}' -f $answer.groups, $answer.result, ($answer.output -join ' ') }
if ($hybridAnswers.result -contains 'accepted') { 'Result: the server selects a hybrid post-quantum group.' }
elseif ($classicalAnswer.result -eq 'accepted' -and @($hybridAnswers | Where-Object { $_.result -ne 'refused' }).Count -eq 0) { 'Result: the server refused all three hybrid groups.' }
else { 'Result: the test could not tell.' }
if ($windows) {
    "Windows offers: $($windows.groups -join ', ')"
    if (-not $windows.hybrid) { 'Windows does not offer a hybrid group, so apps that use Windows TLS get classical key exchange.' }
}
