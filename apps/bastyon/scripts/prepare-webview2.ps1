# Fixed Runtime, x64. Refresh the URL and SHA-256 together from
# https://developer.microsoft.com/microsoft-edge/webview2/ for security updates.
$ErrorActionPreference = 'Stop'
$package = 'Microsoft.WebView2.FixedVersionRuntime.159.0.4402.78.x64'
$url = "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/bedba21e-005c-4139-81c2-3d01146d4940/$package.cab"
$sha256 = 'd54077f554cd2c9091184320396a4264dc21507c21c5985b487287ab9840682a'
$target = Join-Path $PSScriptRoot '../src-tauri/BastyonWebView2'
if (Test-Path $target) { throw "Refusing to overwrite $target" }
$tmp = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
try {
  $cab = Join-Path $tmp.FullName 'runtime.cab'
  curl.exe -fsSL --retry 3 -o $cab $url
  if ($LASTEXITCODE -ne 0 -or (Get-FileHash $cab -Algorithm SHA256).Hash -ne $sha256) {
    throw 'WebView2 download failed or SHA-256 mismatch'
  }
  & "$env:SystemRoot\System32\expand.exe" $cab '-F:*' $tmp.FullName
  if ($LASTEXITCODE -ne 0) { throw 'Could not extract WebView2' }
  $root = Join-Path $tmp.FullName $package
  $signature = Get-AuthenticodeSignature (Join-Path $root 'msedgewebview2.exe')
  if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(^|, )O=Microsoft Corporation(,|$)') {
    throw 'Unexpected WebView2 publisher'
  }
  Move-Item -LiteralPath $root -Destination $target
} finally {
  Remove-Item -LiteralPath $tmp.FullName -Recurse -Force
}
