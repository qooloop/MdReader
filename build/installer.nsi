Unicode true
!define /ifndef AppName "MdReader"
!define /ifndef InstallerOutput "bin\MdReader-Setup-x64.exe"
!define /ifndef AppBinary "bin\MdReader.exe"
Name "${AppName}"
OutFile "${InstallerOutput}"
RequestExecutionLevel user
; The directory page appends the last component to a browsed parent folder.
InstallDir "$LOCALAPPDATA\Programs\${AppName}"
AllowRootDirInstall true
SetCompressor /SOLID lzma
VIProductVersion "0.1.0.0"
VIAddVersionKey /LANG=2052 "ProductName" "MdReader"
VIAddVersionKey /LANG=2052 "FileDescription" "MdReader 安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "0.1.0"
VIAddVersionKey /LANG=2052 "LegalCopyright" "Copyright © MdReader"

!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!define ProgID "${AppName}.Markdown"
!define App "Software\${AppName}"
!define AppClasses "Software\Classes\${ProgID}"
!define UninstallKey "Software\Microsoft\Windows\CurrentVersion\Uninstall\${AppName}"
InstallDirRegKey HKCU "${UninstallKey}" "InstallLocation"
!define MarkdownClasses "Software\Classes\SystemFileAssociations"
!define OpenVerb "${AppName}.Open"
!macro RegisterMarkdownExtension extension
  WriteRegNone HKCU "Software\Classes\${extension}\OpenWithProgids" "${ProgID}"
  WriteRegStr HKCU "${App}\Capabilities\FileAssociations" "${extension}" "${ProgID}"
  WriteRegStr HKCU "${MarkdownClasses}\${extension}\shell\${OpenVerb}" "" "用 ${AppName} 打开"
  WriteRegStr HKCU "${MarkdownClasses}\${extension}\shell\${OpenVerb}" "Icon" '$\"$INSTDIR\MdReader.exe$\",0'
  WriteRegStr HKCU "${MarkdownClasses}\${extension}\shell\${OpenVerb}" "NeverDefault" ""
  WriteRegStr HKCU "${MarkdownClasses}\${extension}\shell\${OpenVerb}\command" "" '$\"$INSTDIR\MdReader.exe$\" $\"%1$\"'
!macroend
!macro UnregisterMarkdownExtension extension
  DeleteRegValue HKCU "Software\Classes\${extension}\OpenWithProgids" "${ProgID}"
  DeleteRegKey HKCU "${MarkdownClasses}\${extension}\shell\${OpenVerb}"
  DeleteRegKey /ifempty HKCU "${MarkdownClasses}\${extension}\shell"
  DeleteRegKey /ifempty HKCU "${MarkdownClasses}\${extension}"
!macroend

!define MUI_ICON "windows\icon.ico"
!define MUI_UNICON "windows\icon.ico"
Var InstallTarget
!define MUI_DIRECTORYPAGE_TEXT_TOP "选择或输入安装位置。浏览时会自动补全 ${AppName} 子目录。"
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE SelectInstallLocation
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TEXT "已安装到 $INSTDIR。$\r$\n$\r$\n右键点击 Markdown 文件，可在「显示更多选项」中用 ${AppName} 打开。如需双击打开，可勾选下方选项，在 Windows 设置中选择此应用。"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "设置 .md 和 .markdown 的默认打开方式"
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION OpenDefaultAppsSettings
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  IfSilent 0 done
  Call SelectInstallLocation
done:
FunctionEnd

Function SelectInstallLocation
  System::Call 'kernel32::GetFullPathNameW(w "$INSTDIR", i ${NSIS_MAX_STRLEN}, w .r0, p 0) i.r1'
  StrCmp $1 0 invalid_path
  IntCmpU $1 ${NSIS_MAX_STRLEN} invalid_path 0 invalid_path
  ; A drive or share root can be selected as a parent, with installation in a subfolder.
  System::Call 'shlwapi::PathIsRootW(w r0) i.r1'
  StrCpy $2 $0 1 -1
  StrCmp $2 "\" 0 +2
  StrCpy $0 $0 -1
  StrCmp $1 1 append_folder
  ${GetFileName} "$0" $1
  StrCmp $1 "${AppName}" check_destination
append_folder:
  StrCpy $0 "$0\${AppName}"
check_destination:
  IfFileExists "$0\*.*" 0 check_file
  IfFileExists "$0\MdReader.exe" confirm_overwrite
  Goto approved
check_file:
  IfFileExists "$0" invalid_path approved
confirm_overwrite:
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "以下位置已有 ${AppName}：$\r$\n$0$\r$\n$\r$\n是否覆盖安装？" /SD IDNO IDYES approved
  Abort
invalid_path:
  MessageBox MB_OK|MB_ICONEXCLAMATION "无法使用此安装位置。请选择其他文件夹。" /SD IDOK
  Abort
approved:
  ; NSIS saves the visible directory field after this callback returns.
  StrCpy $InstallTarget $0
FunctionEnd

Function OpenDefaultAppsSettings
  ClearErrors
  ExecShell "open" "ms-settings:defaultapps?registeredAppUser=${AppName}"
  IfErrors 0 done
  ClearErrors
  ExecShell "open" "ms-settings:defaultapps"
  IfErrors 0 done
  MessageBox MB_OK|MB_ICONINFORMATION "无法打开 Windows 设置。请前往 设置 → 应用 → 默认应用，并选择 ${AppName}。"
done:
FunctionEnd

Section "${AppName}"
  SetRegView 64
  SetShellVarContext current
  StrCpy $INSTDIR $InstallTarget
  IfFileExists "$INSTDIR\*.*" set_output
  ClearErrors
  CreateDirectory "$INSTDIR"
  IfErrors path_error
set_output:
  ClearErrors
  SetOutPath "$INSTDIR"
  IfErrors 0 path_ready
path_error:
  MessageBox MB_OK|MB_ICONSTOP "无法写入安装位置：$\r$\n$INSTDIR$\r$\n$\r$\n请选择有写入权限的文件夹。" /SD IDOK
  Abort "无法写入安装位置。"
path_ready:
  File /oname=MdReader.exe "${AppBinary}"
  File "bin\THIRD-PARTY.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${AppName}.lnk" "$INSTDIR\MdReader.exe"

  WriteRegStr HKCU "${AppClasses}" "" "Markdown 文档"
  WriteRegStr HKCU "${AppClasses}\DefaultIcon" "" '$\"$INSTDIR\MdReader.exe$\",0'
  WriteRegStr HKCU "${AppClasses}\shell\open\command" "" '$\"$INSTDIR\MdReader.exe$\" $\"%1$\"'
  WriteRegStr HKCU "${App}\Capabilities" "ApplicationName" "${AppName}"
  WriteRegStr HKCU "${App}\Capabilities" "ApplicationDescription" "本地 Markdown 阅读器"
  !insertmacro RegisterMarkdownExtension ".md"
  !insertmacro RegisterMarkdownExtension ".markdown"
  WriteRegStr HKCU "Software\RegisteredApplications" "${AppName}" "${App}\Capabilities"
  WriteRegStr HKCU "${UninstallKey}" "DisplayName" "${AppName}"
  WriteRegStr HKCU "${UninstallKey}" "DisplayVersion" "0.1.0"
  WriteRegStr HKCU "${UninstallKey}" "DisplayIcon" "$INSTDIR\MdReader.exe"
  WriteRegStr HKCU "${UninstallKey}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UninstallKey}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "${UninstallKey}" "NoModify" 1
  WriteRegDWORD HKCU "${UninstallKey}" "NoRepair" 1
  System::Call "shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)"
SectionEnd

Section "Uninstall"
  SetRegView 64
  SetShellVarContext current
  ; Removing an earlier copy must leave the registration at the current location alone.
  ReadRegStr $0 HKCU "${UninstallKey}" "InstallLocation"
  StrCmp $0 "$INSTDIR" 0 remove_files
  !insertmacro UnregisterMarkdownExtension ".md"
  !insertmacro UnregisterMarkdownExtension ".markdown"
  DeleteRegKey HKCU "${AppClasses}"
  DeleteRegValue HKCU "Software\RegisteredApplications" "${AppName}"
  DeleteRegKey HKCU "${App}\Capabilities"
  DeleteRegKey /ifempty HKCU "${App}"
  DeleteRegKey HKCU "${UninstallKey}"
  Delete "$SMPROGRAMS\${AppName}.lnk"
  System::Call "shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)"
remove_files:
  Delete "$INSTDIR\MdReader.exe"
  Delete "$INSTDIR\THIRD-PARTY.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
