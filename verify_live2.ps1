$ErrorActionPreference='Stop'
$u='https://digital-fitting-room-api.onrender.com'
$health=Invoke-RestMethod -Uri ($u+'/health') -TimeoutSec 20
Write-Output "health=$($health.status)"
$r=Invoke-RestMethod -Uri ($u+'/ready') -TimeoutSec 20
Write-Output "ready=$($r.status) db=$($r.db) probe=$($r.probe)"
$g=Invoke-RestMethod -Uri ($u+'/garments') -TimeoutSec 20
Write-Output "garments_count=$($g.Count) ids=$($g.garment_id -join ',') titles=$($g.title -join ',')"
$pre=Invoke-WebRequest -Uri ($u+'/sessions') -Method Options -Headers @{'Origin'='https://digital-fitting-room.vercel.app';'Access-Control-Request-Method'='POST';'Access-Control-Request-Headers'='content-type'} -TimeoutSec 20
Write-Output "cors=$([int]$pre.StatusCode) allow_origin=$($pre.Headers['Access-Control-Allow-Origin'])"
$ls='6a731b14-3645-4c06-8879-6d531ca655a9'
$legacy=Invoke-RestMethod -Uri ($u+'/tryon') -Method Post -ContentType 'application/json' -Body (@{session_id=$ls;garment_id='garment-001'}|ConvertTo-Json -Compress) -TimeoutSec 20
Write-Output "legacy_tryon=$($legacy|ConvertTo-Json -Compress)"
Start-Sleep -Seconds 6
$legacyStatus=Invoke-RestMethod -Uri ($u+"/tryon/$ls/status") -TimeoutSec 20
Write-Output "legacy_status=$($legacyStatus|ConvertTo-Json -Compress)"
$ns='ed4dba6c-3883-4d98-a657-e4389042525f'
$key=[guid]::NewGuid().ToString()
$new=Invoke-RestMethod -Uri ($u+'/tryons') -Method Post -ContentType 'application/json' -Body (@{session_id=$ns;garment_id='garment-001';garment_title='The Everyday Tee';consent=$true;idempotency_key=$key}|ConvertTo-Json -Compress) -TimeoutSec 20
Write-Output "new_tryon=$($new|ConvertTo-Json -Compress)"
Start-Sleep -Seconds 6
$newStatus=Invoke-RestMethod -Uri ($u+"/tryons/$($new.tryon_id)") -TimeoutSec 20
Write-Output "new_status=$($newStatus|ConvertTo-Json -Compress)"
$o=Invoke-RestMethod -Uri ($u+'/openapi.json') -TimeoutSec 20
Write-Output "deprecated_flags=$($o.paths.'/session'.post.deprecated),$($o.paths.'/tryon'.post.deprecated),$($o.paths.'/tryon/{session_id}/status'.get.deprecated)"
