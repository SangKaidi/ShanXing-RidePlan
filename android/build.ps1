param([string]$SdkRoot=$env:ANDROID_HOME,[string]$Jdk=$env:JAVA_HOME,[string]$Dest,[string]$Keystore)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$env:JAVA_HOME=$Jdk
$tools=Join-Path $SdkRoot 'build-tools/35.0.0'
if(!(Test-Path -LiteralPath $tools)){$tools=Join-Path $SdkRoot 'tools'}
$jar=Join-Path $SdkRoot 'platforms/android-35/android.jar'
if(!(Test-Path -LiteralPath $jar)){$jar=Join-Path $SdkRoot 'platform/android.jar'}
function Invoke-Checked([string]$exe,[string[]]$params) {
 & $exe @params
 if ($LASTEXITCODE -ne 0){throw ("Failed: "+$exe)}
}
if(!$Dest){$Dest=Join-Path $PSScriptRoot 'build/ShanXing.apk'}
if(!$Keystore){$Keystore=Join-Path $PSScriptRoot 'private/signing.p12'}
$dir=Join-Path $PSScriptRoot 'build'
$classes=Join-Path $dir ('classes-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $dir,$classes,(Split-Path $Keystore) | Out-Null
Invoke-Checked 'npm.cmd' @('run','android:web')
Invoke-Checked "$Jdk/bin/javac.exe" (@('--release','8','-encoding','UTF-8','-classpath',$jar,'-d',$classes)+(Get-ChildItem android/src/*.java).FullName)
Invoke-Checked "$Jdk/bin/jar.exe" @('cf',"$dir/app.jar",'-C',$classes,'.')
Invoke-Checked "$Jdk/bin/java.exe" @('-cp',"$tools/lib/d8.jar",'com.android.tools.r8.D8','--release','--min-api','26','--lib',$jar,'--output',$dir,"$dir/app.jar")
$resources=Join-Path $PSScriptRoot 'res'
Invoke-Checked "$tools/aapt2.exe" @('compile','--dir',$resources,'-o',"$dir/res.zip")
Invoke-Checked "$tools/aapt2.exe" @('link','-o',"$dir/base.apk",'-I',$jar,'--manifest','android/AndroidManifest.xml',"$dir/res.zip")
# jar normalises Windows path separators for nested AssetManager paths.
$staging=Join-Path $dir ('staging-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $staging | Out-Null
Copy-Item -LiteralPath "$dir/web" -Recurse -Destination "$staging/assets"
Invoke-Checked "$Jdk/bin/jar.exe" @('uf',"$dir/base.apk",'-C',$dir,'classes.dex','-C',$staging,'assets')
Invoke-Checked "$tools/zipalign.exe" @('-p','-f','4',"$dir/base.apk","$dir/aligned.apk")
$passfile="$Keystore.password"
if(!$env:RIDESIGN_PASSWORD){
 if(Test-Path -LiteralPath $passfile){$env:RIDESIGN_PASSWORD=(Get-Content -Raw -LiteralPath $passfile).Trim()}
 elseif(!(Test-Path -LiteralPath $Keystore)){
  $buffer=New-Object byte[] 36
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create();$rng.GetBytes($buffer);$rng.Dispose()
  $env:RIDESIGN_PASSWORD=[Convert]::ToBase64String($buffer)
  [IO.File]::WriteAllText($passfile,$env:RIDESIGN_PASSWORD)
 }else{throw 'Set RIDESIGN_PASSWORD'}
}
try{
 if(!(Test-Path -LiteralPath $Keystore)){
  Invoke-Checked "$Jdk/bin/keytool.exe" @('-genkeypair','-alias','shanxing','-keyalg','RSA','-keysize','3072','-validity','10950','-keystore',$Keystore,'-storetype','PKCS12','-storepass:env','RIDESIGN_PASSWORD','-dname','CN=ShanXing RidePlan Personal')
 }
 Invoke-Checked "$Jdk/bin/java.exe" @('-jar',"$tools/lib/apksigner.jar",'sign','--ks',$Keystore,'--ks-pass','env:RIDESIGN_PASSWORD','--v4-signing-enabled','false','--out',$Dest,"$dir/aligned.apk")
 Invoke-Checked "$Jdk/bin/java.exe" @('-jar',"$tools/lib/apksigner.jar",'verify','--verbose',$Dest)
 Invoke-Checked "$tools/zipalign.exe" @('-c','4',$Dest)
 $archive=[System.IO.Compression.ZipFile]::OpenRead($Dest)
 try {
  if($archive.Entries.FullName -match "(activation\.bin|\.sx1|\.p12|\.password|\.jks)$"){throw 'Unexpected activation resource'}
  if(($archive.Entries.FullName -match '\\') -or !$archive.GetEntry("assets/index.html") -or !$archive.GetEntry("assets/validator/xmllint.wasm")){throw 'APK asset paths are invalid'}
  foreach($f in Get-ChildItem "$dir/web/assets" -File){if(!$archive.GetEntry("assets/assets/"+$f.Name)){throw 'Missing JS/CSS asset'}}
 } finally {$archive.Dispose()}
}finally{Remove-Item Env:RIDESIGN_PASSWORD -ErrorAction SilentlyContinue}
Get-FileHash -LiteralPath $Dest
