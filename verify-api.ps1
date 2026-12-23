$web=Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','cd /d C:\Users\Win\Desktop\DMS && pnpm --filter @dms/web start' -PassThru -WindowStyle Hidden
$ready=$false
for($i=0;$i -lt 60;$i++){
  Start-Sleep -Seconds 2
  try { $r=Invoke-WebRequest -Uri 'http://127.0.0.1:3000/login' -UseBasicParsing -TimeoutSec 3; if($r.StatusCode -eq 200){ $ready=$true; break } } catch {}
}
if(-not $ready){ taskkill /T /F /PID $web.Id 2>$null | Out-Null; throw 'not ready' }
@'
const base='http://127.0.0.1:3000';
(async()=>{
 const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'owner@demo.dms',password:'Demo@12345'})});
 const text=await login.text();
 console.log('login status='+login.status);
 console.log('body='+text);
 console.log('set-cookie='+login.headers.get('set-cookie'));
})().catch(e=>console.error(e.message));
'@ | node --input-type=commonjs -
taskkill /T /F /PID $web.Id 2>$null | Out-Null