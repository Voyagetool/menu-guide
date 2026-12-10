# 以 Edge headless 執行單元測試與煙霧測試
# 用法：powershell -File tests\run_tests.ps1 -Work <可寫入的暫存資料夾>
param([Parameter(Mandatory = $true)][string]$Work)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$root = Split-Path $PSScriptRoot -Parent
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$mg = Join-Path $Work "mg"
Remove-Item $mg -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $mg | Out-Null
Copy-Item "$root\*" $mg -Recurse -Exclude legacy, .git
# 產生煙霧測試頁：在 index.html 前段注入錯誤收集，結尾載入測試腳本
$html = Get-Content "$mg\index.html" -Raw -Encoding UTF8
$html = $html -replace '<head>', "<head><script>window.__errs=[];window.addEventListener('error',function(e){__errs.push(e.message+' @'+e.filename+':'+e.lineno)});</script>"
$html = $html -replace '</body>', '<script src="tests/app_smoke.js"></script></body>'
[IO.File]::WriteAllText("$mg\index_test.html", $html, (New-Object Text.UTF8Encoding $false))
foreach ($page in @("tests/importer_test.html", "index_test.html")) {
  $url = "file:///" + ($mg -replace '\\', '/') + "/" + $page
  $o = & $edge --headless --disable-gpu --no-first-run --no-sandbox --user-data-dir="$Work\edge-ud" --virtual-time-budget=4000 --dump-dom $url 2>$null | Out-String
  "===== $page ====="
  if ($page -eq "index_test.html") { $o -replace '(?s).*<pre id="testResults">', '' -replace '(?s)</pre>.*', '' }
  else { $o -replace '(?s).*<pre id="results">', '' -replace '(?s)</pre>.*', '' }
}
