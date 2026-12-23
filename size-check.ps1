$s=0
foreach($d in @('node_modules','apps','packages','supabase','.data')){
  $p='C:\Users\Win\Desktop\DMS\'+$d
  if(Test-Path $p){
    $b=(Get-ChildItem -LiteralPath $p -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
    $s+=$b
    '{0}: {1:N0} MB' -f $d,($b/1MB)
  }
}
'TOTAL: {0:N0} MB' -f ($s/1MB)