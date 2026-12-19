$ErrorActionPreference='Continue'
$base='https://digital-fitting-room-api.onrender.com'
function CallApi($name,$method,$url,$body=$null,$headers=@{}) {
  $args=@('-sS','--max-time','25','-X',$method,$url,'-w',([char]10)+'HTTP_STATUS:%{http_code}')
  foreach($h in $headers.GetEnumerator()){ $args += @('-H',("$($h.Key): $($h.Value)")) }
  if($null -ne $body){$args += @('-H','Content-Type: application/json','--data-raw',$body)}
  $out=& curl.exe @args 2>&1
  Write-Output "=== $name ==="
  Write-Output ($out -join ([char]10))
}
CallApi 'health' 'GET' "$base/health"
CallApi 'ready' 'GET' "$base/ready"
CallApi 'garments' 'GET' "$base/garments"
CallApi 'cors-preflight' 'OPTIONS' "$base/sessions" $null @{'Origin'='https://digital-fitting-room.vercel.app';'Access-Control-Request-Method'='POST';'Access-Control-Request-Headers'='content-type'}
$openapi=Invoke-RestMethod -Uri "$base/openapi.json" -TimeoutSec 25
Write-Output '=== deprecated OpenAPI flags ==='
Write-Output "POST /session deprecated=$($openapi.paths.'/session'.post.deprecated)"
Write-Output "POST /tryon deprecated=$($openapi.paths.'/tryon'.post.deprecated)"
Write-Output "GET /tryon/{session_id}/status deprecated=$($openapi.paths.'/tryon/{session_id}/status'.get.deprecated)"
$legacySessionObj=@{person_image_base64='ZmFrZQ=='}
$legacySessionBody=$legacySessionObj | ConvertTo-Json -Compress
$legacySessionRaw=& curl.exe -sS --max-time 25 -X POST "$base/session" -H 'Content-Type: application/json' --data-raw $legacySessionBody -w ([char]10+'HTTP_STATUS:%{http_code}')
Write-Output '=== legacy session ==='; Write-Output ($legacySessionRaw -join ([char]10))
$legacySession=($legacySessionRaw -join ([char]10)) -replace ([char]10+'HTTP_STATUS:.*'),''
$ls=$legacySession | ConvertFrom-Json
$legacyTryonBody=(@{session_id=$ls.session_id;garment_id='garment-001'} | ConvertTo-Json -Compress)
$legacyTryonRaw=& curl.exe -sS --max-time 25 -X POST "$base/tryon" -H 'Content-Type: application/json' --data-raw $legacyTryonBody -w ([char]10+'HTTP_STATUS:%{http_code}')
Write-Output '=== legacy tryon ==='; Write-Output ($legacyTryonRaw -join ([char]10))
Start-Sleep -Seconds 6
CallApi 'legacy status' 'GET' "$base/tryon/$($ls.session_id)/status"
$newSessionBody=(@{person_image_base64='ZmFrZQ==';consent=$true} | ConvertTo-Json -Compress)
$newSessionRaw=& curl.exe -sS --max-time 25 -X POST "$base/sessions" -H 'Content-Type: application/json' --data-raw $newSessionBody -w ([char]10+'HTTP_STATUS:%{http_code}')
Write-Output '=== new session ==='; Write-Output ($newSessionRaw -join ([char]10))
$newSession=($newSessionRaw -join ([char]10)) -replace ([char]10+'HTTP_STATUS:.*'),''
$ns=$newSession | ConvertFrom-Json
$key=[guid]::NewGuid().ToString()
$newTryonBody=(@{session_id=$ns.session_id;garment_id='garment-001';garment_title='The Everyday Tee';consent=$true;idempotency_key=$key} | ConvertTo-Json -Compress)
$newTryonRaw=& curl.exe -sS --max-time 25 -X POST "$base/tryons" -H 'Content-Type: application/json' --data-raw $newTryonBody -w ([char]10+'HTTP_STATUS:%{http_code}')
Write-Output '=== new tryon ==='; Write-Output ($newTryonRaw -join ([char]10))
$newTryon=($newTryonRaw -join ([char]10)) -replace ([char]10+'HTTP_STATUS:.*'),''
$nt=$newTryon | ConvertFrom-Json
Start-Sleep -Seconds 6
CallApi 'new tryon status' 'GET' "$base/tryons/$($nt.tryon_id)"
