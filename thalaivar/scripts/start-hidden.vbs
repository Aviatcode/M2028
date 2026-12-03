Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
ps = fso.BuildPath(dir, "start-thalaivar.ps1")
waitFlag = False
If WScript.Arguments.Count > 0 Then
  If LCase(WScript.Arguments(0)) = "/wait" Then waitFlag = True
End If
cmd = "powershell.exe -NonInteractive -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps & """"
code = shell.Run(cmd, 0, waitFlag)
If waitFlag Then WScript.Quit code
