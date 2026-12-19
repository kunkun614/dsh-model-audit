param(
  [string]$KeyFile = 'C:\Users\Administrator\.dsh\openai-gateway\api-key',
  [string]$Base = 'http://127.0.0.1:8326/v1',
  [string]$ModelsFile,
  [string[]]$Models,
  [int]$Retries = 2
)

$ErrorActionPreference = 'Stop'
$key = (Get-Content -Raw -Encoding UTF8 $KeyFile).Trim()

if ($ModelsFile) {
  $raw = Get-Content -Raw -Encoding UTF8 $ModelsFile | ConvertFrom-Json
  $Models = @($raw | ForEach-Object {
    if ($_ -is [string]) { $_ }
    elseif ($_.provider -and $_.id -and -not ($_.id -match '/')) { "$($_.provider)/$($_.id)" }
    else { [string]$_.id }
  } | Where-Object { $_ })
} elseif (-not $Models -or $Models.Count -eq 0) {
  $list = Invoke-RestMethod -Uri "$Base/models" -Headers @{ Authorization = "Bearer $key" } -TimeoutSec 10
  $Models = @($list.data | ForEach-Object { $_.id })
}

$results = foreach ($m in $Models) {
  $last = $null
  $attempts = @()
  for ($i = 0; $i -le $Retries; $i++) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    try {
      $body = @{
        model = $m
        messages = @(@{ role = 'user'; content = 'Reply with OK only.' })
        max_tokens = 16
        temperature = 0
      } | ConvertTo-Json -Depth 8 -Compress
      $r = Invoke-WebRequest -Uri "$Base/chat/completions" -Method Post -Headers @{ Authorization = "Bearer $key"; 'Content-Type' = 'application/json' } -Body $body -TimeoutSec 25 -UseBasicParsing -SkipHttpErrorCheck
      $sw.Stop()
      $content = ''
      if ($r.StatusCode -eq 200) {
        try { $j = $r.Content | ConvertFrom-Json; $content = [string]$j.choices[0].message.content } catch {}
      }
      $last = [pscustomobject]@{ id=$m; ok=($r.StatusCode -eq 200); status=[int]$r.StatusCode; ms=[int]$sw.ElapsedMilliseconds; content=$content; error='' }
      $attempts += "try$($i+1):$($r.StatusCode)"
      if ($last.ok) { break }
    } catch {
      $sw.Stop()
      $last = [pscustomobject]@{ id=$m; ok=$false; status=0; ms=[int]$sw.ElapsedMilliseconds; content=''; error=$_.Exception.Message }
      $attempts += "try$($i+1):ERR"
    }
  }
  $last | Add-Member -NotePropertyName attempts -NotePropertyValue ($attempts -join ',') -Force
  $last
}
$results | ConvertTo-Json -Depth 6
