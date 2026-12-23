$p='C:\Users\Win\Desktop\DMS\packages\db\node_modules\embedded-postgres'
if(Test-Path $p){
  $files=Get-ChildItem -LiteralPath $p -Recurse -File -ErrorAction SilentlyContinue
  $b=($files | Measure-Object -Property Length -Sum).Sum
  'embedded-postgres: {0:N0} files, {1:N0} MB' -f $files.Count,($b/1MB)
  $files | Sort-Object Length -Descending | Select-Object -First 5 | ForEach-Object { '  {0:N0} MB - {1}' -f ($_.Length/1MB), $_.FullName }
} else { 'not found' }