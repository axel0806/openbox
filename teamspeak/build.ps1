$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$Sdk = '.work/ts3'
New-Item -ItemType Directory -Force .data,.work | Out-Null
if (!(Test-Path "$Sdk/include/ts3_functions.h")) {
    git clone https://github.com/teamspeak/ts3client-pluginsdk.git $Sdk
    if ($LASTEXITCODE) {throw "Could not fetch the TeamSpeak SDK"}
    git -C $Sdk checkout 4aa90a53aa150cbf81e13bc97e68c0431b26499f
    if ($LASTEXITCODE) {throw "Could not pin SDK"}
}
g++.exe -std=c++17 -O2 -shared -static "-I$Sdk/include" teamspeak/plugin.cpp -o .data/openbox_win64.dll
if ($LASTEXITCODE) {throw "TeamSpeak plugin build failed"}
