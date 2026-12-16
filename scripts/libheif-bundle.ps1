$ErrorActionPreference = "Stop"
$installed = Join-Path $env:VCPKG_ROOT "installed/x64-windows"
$out = Join-Path $PSScriptRoot "../src-tauri/libheif-dlls"
New-Item -ItemType Directory -Force $out | Out-Null
foreach ($dll in "heif.dll", "libde265.dll") {
  Copy-Item (Join-Path $installed "bin/$dll") $out
}
$version = {
  param($port)
  $list = Get-ChildItem (Join-Path $installed "../vcpkg/info") -Filter "${port}_*_x64-windows.list" | Select-Object -First 1
  ($list.BaseName -split "_")[1]
}
$notices = @(
  (Get-Content -Raw (Join-Path $PSScriptRoot "../src-tauri/windows/third-party-notices.txt"))
  "libheif $(& $version libheif)"
  "================================================================"
  (Get-Content -Raw (Join-Path $installed "share/libheif/copyright"))
  ""
  "libde265 $(& $version libde265)"
  "================================================================"
  (Get-Content -Raw (Join-Path $installed "share/libde265/copyright"))
)
$notices -join "`r`n" | Set-Content -Encoding utf8 (Join-Path $out "THIRD-PARTY-NOTICES.txt")
Get-ChildItem $out | Format-Table Name, Length
