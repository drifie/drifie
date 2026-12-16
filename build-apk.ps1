$ErrorActionPreference = "Continue"
$log = "C:\Users\chauh\AppData\Local\Temp\opencode\build-apk.log"
function Log($m) { $t = "[$(Get-Date -Format HH:mm:ss)] $m"; Write-Output $t; Add-Content $log $t }
Set-Content $log "=== build start $(Get-Date) ==="

# --- find Java 21 (wait up to ~20 min for the winget install) ---
$javaHome = $null
for ($i = 0; $i -lt 120; $i++) {
  $cand = Get-ChildItem "C:\Program Files\Eclipse Adoptium" -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -like "jdk-21*" -and (Test-Path (Join-Path $_.FullName "bin\java.exe")) } | Select-Object -First 1
  if ($cand) { $javaHome = $cand.FullName; break }
  Start-Sleep -Seconds 10
}
if (-not $javaHome) {
  Log "JAVA21_NOT_FOUND fallback JDK26"
  $cand = Get-ChildItem "C:\Program Files\Java" -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -like "jdk-*" -and (Test-Path (Join-Path $_.FullName "bin\java.exe")) } | Select-Object -First 1
  if ($cand) { $javaHome = $cand.FullName }
}
if (-not $javaHome) { Log "FAIL no java found"; exit 9 }
$env:JAVA_HOME = $javaHome
$env:PATH = "$javaHome\bin;$env:PATH"
Log "JAVA_HOME=$javaHome"
Log ("java: " + (& java -version 2>&1 | Select-Object -First 1))
Log ("node: " + (& node -v 2>&1))

Set-Location "C:\Users\chauh\Jamify"
$env:VITE_API_URL = "https://jamify-api.onrender.com"
Log "--- npm run build ---"
& npm run build *>&1 | ForEach-Object { Add-Content $log $_ }
if ($LASTEXITCODE -ne 0) { Log "FAIL npm build exit $LASTEXITCODE"; exit 1 }
Log "--- cap sync android ---"
& npx cap sync android *>&1 | ForEach-Object { Add-Content $log $_ }
if ($LASTEXITCODE -ne 0) { Log "FAIL cap sync exit $LASTEXITCODE"; exit 1 }

$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
Set-Location "C:\Users\chauh\Jamify\android"
Log "--- gradle assembleDebug ---"
& .\gradlew.bat assembleDebug --no-daemon *>&1 | ForEach-Object { Add-Content $log $_ }
if ($LASTEXITCODE -ne 0) { Log "FAIL gradle exit $LASTEXITCODE"; exit 1 }
Set-Location "C:\Users\chauh\Jamify"

$src = "android\app\build\outputs\apk\debug\app-debug.apk"
if (-not (Test-Path $src)) { Log "FAIL apk missing"; exit 1 }
Copy-Item $src "C:\Users\chauh\OneDrive\Desktop\drifie.apk" -Force
$sz = [math]::Round((Get-Item "C:\Users\chauh\OneDrive\Desktop\drifie.apk").Length / 1MB, 2)
Log "APK_OK ${sz}MB -> Desktop\drifie.apk"

Log "--- telegram send ---"
& python C:\Users\chauh\ReelEditor\tg_send.py --msg "drifie APK" "C:/Users/chauh/OneDrive/Desktop/drifie.apk" *>&1 | ForEach-Object { Add-Content $log $_ }
Log "TG_EXIT=$LASTEXITCODE"

Log "--- tsc + commit + push ---"
& npx tsc -b *>&1 | ForEach-Object { Add-Content $log $_ }
if ($LASTEXITCODE -ne 0) { Log "FAIL tsc exit $LASTEXITCODE"; exit 1 }
git status --short *>&1 | ForEach-Object { Add-Content $log $_ }
git add -A
$changed = git status --porcelain
if ($changed) {
  git commit -m "Verify 85ebffe dock/search/lens at phone width (browser checks pass); rebuild APK" *>&1 | ForEach-Object { Add-Content $log $_ }
  Log "COMMITTED"
} else { Log "NOTHING_TO_COMMIT" }
$env:GIT_SSH_COMMAND = "ssh -o BatchMode=yes"
git push app main *>&1 | ForEach-Object { Add-Content $log $_ }
Log "PUSH_EXIT=$LASTEXITCODE"
Log "=== ALL DONE ==="
