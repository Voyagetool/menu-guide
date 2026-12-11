# 以 Edge 遠端除錯協定開啟測試頁，等待指定秒數後讀取 #results 內容（用於需要真實網路的測試）
param([Parameter(Mandatory = $true)][string]$Url, [int]$WaitSec = 20, [string]$UserData = "$env:TEMP\mg-edge-cdp")
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$port = 9333
$p = Start-Process $edge -ArgumentList "--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-port=$port", "--user-data-dir=`"$UserData`"", $Url -PassThru
try {
  Start-Sleep -Seconds $WaitSec
  $targets = Invoke-RestMethod "http://127.0.0.1:$port/json"
  $page = $targets | Where-Object { $_.type -eq 'page' -and $_.url -like 'file:*' } | Select-Object -First 1
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $ct = [Threading.CancellationToken]::None
  $ws.ConnectAsync([Uri]$page.webSocketDebuggerUrl, $ct).Wait()
  $msg = '{"id":1,"method":"Runtime.evaluate","params":{"expression":"document.getElementById(\"results\").textContent","returnByValue":true}}'
  $bytes = [Text.Encoding]::UTF8.GetBytes($msg)
  $ws.SendAsync((New-Object ArraySegment[byte] (, $bytes)), 'Text', $true, $ct).Wait()
  $buf = New-Object byte[] 65536; $sb = New-Object Text.StringBuilder
  do {
    $res = $ws.ReceiveAsync((New-Object ArraySegment[byte] (, $buf)), $ct).Result
    [void]$sb.Append([Text.Encoding]::UTF8.GetString($buf, 0, $res.Count))
  } while (-not $res.EndOfMessage)
  ($sb.ToString() | ConvertFrom-Json).result.result.value
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -gt (Get-Date).AddMinutes(-3) } | Stop-Process -Force -ErrorAction SilentlyContinue
}
