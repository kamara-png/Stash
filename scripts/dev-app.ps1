<#
  Starts Stash in development mode on this Windows machine.
  Sets up the Rust/MSVC environment, including the Windows SDK headers and
  libraries that Tauri needs to link, downloading them once if necessary.

  Usage:  npm run dev:app
#>

$ErrorActionPreference = "Stop"

$cargoDir = Join-Path $env:USERPROFILE ".cargo\bin"
$msvc = "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Tools\MSVC\14.52.37025"
$sdkRoot = Join-Path $env:TEMP "winsdk-nuget"
$sdkInclude = Join-Path $sdkRoot "sdk\c\Include\10.0.26100.0"
$sdkLib = Join-Path $sdkRoot "sdkx64\c"
# The SDK bin folder lives beside Include, not inside it.
$sdkBin = Join-Path $sdkRoot "sdk\c\bin\10.0.26100.0\x64"

function Ensure-Sdk {
  if ((Test-Path $sdkInclude) -and (Test-Path (Join-Path $sdkLib "um\x64"))) {
    return
  }

  Write-Host "Windows SDK headers/libs are missing; downloading them once..."
  New-Item -ItemType Directory -Force -Path $sdkRoot | Out-Null

  $packages = @(
    @{ Name = "microsoft.windows.sdk.cpp"; Version = "10.0.26100.9457"; Dest = "sdk" },
    @{ Name = "microsoft.windows.sdk.cpp.x64"; Version = "10.0.26100.9457"; Dest = "sdkx64" }
  )

  foreach ($package in $packages) {
    $name = $package.Name
    $version = $package.Version
    $zip = Join-Path $sdkRoot "$($package.Dest).zip"
    $url = "https://api.nuget.org/v3-flatcontainer/$name/$version/$name.$version.nupkg"
    if (-not (Test-Path $zip)) {
      Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing -TimeoutSec 600
    }
    $dest = Join-Path $sdkRoot $package.Dest
    if (-not (Test-Path (Join-Path $dest "c"))) {
      Expand-Archive -Path $zip -DestinationPath $dest -Force
    }
  }
}

if (-not (Test-Path (Join-Path $cargoDir "cargo.exe"))) {
  throw "Rust is not installed at $cargoDir"
}
if (-not (Test-Path (Join-Path $msvc "bin\Hostx64\x64\link.exe"))) {
  throw "MSVC linker not found at $msvc. Install Visual Studio Build Tools with the C++ workload."
}

Ensure-Sdk

$env:PATH = "$($msvc)\bin\Hostx64\x64;$sdkBin;$cargoDir;$env:PATH"
$env:INCLUDE = @(
  "$msvc\include",
  "$sdkInclude\shared",
  "$sdkInclude\ucrt",
  "$sdkInclude\um",
  "$sdkInclude\winrt",
  "$sdkInclude\cppwinrt"
) -join ";"
$env:LIB = @(
  "$msvc\lib\x64",
  "$sdkLib\um\x64",
  "$sdkLib\ucrt\x64"
) -join ";"

Write-Host "Starting Stash dev server (Rust toolchain: $((Get-Item (Join-Path $cargoDir 'cargo.exe')).FullName))"
Push-Location (Join-Path $PSScriptRoot "..")
try {
  npm run tauri dev
}
finally {
  Pop-Location
}
