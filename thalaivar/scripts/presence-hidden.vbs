Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
watcher = fso.BuildPath(dir, "presence-watcher.js")
If Not fso.FileExists(watcher) Then WScript.Quit 1

node = ""
candidates = Array( _
  shell.ExpandEnvironmentStrings("%ProgramFiles%\nodejs\node.exe"), _
  shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%\nodejs\node.exe"), _
  shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\nodejs\node.exe"))
For Each candidate In candidates
  If node = "" Then
    If fso.FileExists(candidate) Then node = candidate
  End If
Next
If node = "" Then
  On Error Resume Next
  node = Trim(shell.Exec("where node").StdOut.ReadLine)
  On Error GoTo 0
End If
If node = "" Then WScript.Quit 1

cmd = """" & node & """ """ & watcher & """"
code = shell.Run(cmd, 0, True)
WScript.Quit code
