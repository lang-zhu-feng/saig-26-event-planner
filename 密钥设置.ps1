$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Security
[System.Windows.Forms.Application]::EnableVisualStyles()
$base = Join-Path $env:LOCALAPPDATA 'SAIG\keys'
$keyfile = Join-Path $base 'deepseek.dpapi'
$form = New-Object System.Windows.Forms.Form
$form.Text='SAIG   ·   DeepSeek 密钥设置'
$form.StartPosition='CenterScreen'
$form.FormBorderStyle='FixedDialog'
$form.MaximizeBox=$false
$form.MinimizeBox=$false
$form.TopMost=$true
$form.ClientSize=[System.Drawing.Size]::new(545,290)
$form.Font=[System.Drawing.Font]::new('Microsoft YaHei UI',10)
$form.BackColor=[System.Drawing.Color]::White
function Add-WindowControl([string]$kind,[string]$caption,[int]$left,[int]$top,[int]$width,[int]$height){
 $item=New-Object ("System.Windows.Forms."+$kind)
 $item.Text=$caption
 $item.SetBounds($left,$top,$width,$height)
 $form.Controls.Add($item)
 return $item
}
$title=Add-WindowControl Label '输入 DeepSeek API Key' 23 16 505 38
$title.Font=[System.Drawing.Font]::new('Microsoft YaHei UI',14,[System.Drawing.FontStyle]::Bold)
$caption=Add-WindowControl Label '仅用于已授权的非敏感模拟数据。密钥由当前 Windows 账户加密保存，关闭后也可重新设置。' 24 61 497 50
$box=Add-WindowControl TextBox '' 26 118 489 32
$box.UseSystemPasswordChar=$true
$box.MaxLength=512
$info=Add-WindowControl Label '保存位置为当前用户的 LocalAppData\SAIG\keys 文件夹。' 24 161 505 51
$info.ForeColor=[System.Drawing.Color]::FromArgb(63,86,84)
$cancel=Add-WindowControl Button '暂不配置' 247 223 120 41
$ok=Add-WindowControl Button '加密保存' 381 223 135 41
$ok.BackColor=[System.Drawing.Color]::FromArgb(0,101,81)
$ok.ForeColor=[System.Drawing.Color]::White
$ok.FlatStyle='Flat'
$cancel.Add_Click({$form.Close()})
$ok.Add_Click({
 try{
  $value=$box.Text.Trim()
  if($value.Length -lt 15 -or $value -match '\s' -or $value -notmatch '^sk-'){
    $info.ForeColor=[System.Drawing.Color]::DarkRed
    $info.Text='请检查密钥，应以 sk- 开头，不含空格。'
    return
  }
  if((Test-Path -LiteralPath $keyfile) -and [System.Windows.Forms.MessageBox]::Show($form,'已有加密密钥，确认替换吗？','更新密钥','YesNo') -ne 'Yes'){return}
  [void][System.IO.Directory]::CreateDirectory($base)
  $plain=[System.Text.Encoding]::UTF8.GetBytes($value)
  $cipher=[System.Security.Cryptography.ProtectedData]::Protect($plain,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)
  [System.IO.File]::WriteAllBytes($keyfile,$cipher)
  [Array]::Clear($plain,0,$plain.Length)
  $box.Clear()
  $value=$null
  $ok.Enabled=$false
  $info.ForeColor=[System.Drawing.Color]::DarkGreen
  $info.Text='已加密保存。可以返回 Codex，接下来会单独验证接口。'
  $cancel.Text='关闭'
  $box.Enabled=$false
  $form.TopMost=$false
  $script:timer=New-Object System.Windows.Forms.Timer
  $script:timer.Interval=2400
  $script:timer.Add_Tick({$script:timer.Stop();$form.Close()})
  $script:timer.Start()
 }catch{$info.Text='保存失败，请检查当前 Windows 用户是否允许写入本地配置。'}
})
$form.AcceptButton=$ok
$form.CancelButton=$cancel
$form.Add_Shown({$form.Activate();$box.Focus()})
[void]$form.ShowDialog()
$form.Dispose()

