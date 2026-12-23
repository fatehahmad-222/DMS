$p='C:\Users\Win\Desktop\DMS\packages\db\node_modules\embedded-postgres'
if(Test-Path $p){
  $b=(Get-ChildItem -LiteralPath $p -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
  'embedded-postgres: {0:N0} MB' -f ($b/1MB)
} else { 'not found' }