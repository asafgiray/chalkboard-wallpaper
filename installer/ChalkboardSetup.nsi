; Chalkboard Wallpaper - kurulum programı / installer (NSIS 3, Unicode)
; Derleme: python3 tools/build_installer.py   (makensis gerekir)
;
; Ne yapar (yönetici izni gerekmez, yalnız bu kullanıcı için kurar):
;   1) Lively Wallpaper kurulu mu bakar; değilse isterseniz Microsoft'un winget aracıyla ya da Microsoft Store'dan kurar
;   2) Yardımcı programı (ChalkboardHelper.exe) %LOCALAPPDATA%\ChalkboardWallpaper\app klasörüne koyar
;      ve Windows açılınca başlaması için kullanıcının "Başlangıç" kaydına ekler
;   3) Lively'nin iki ayarını açar (klavye girişi, tarayıcı disk önbelleği), duvar kâğıdını kütüphanesine koyar ve uygular
;   4) "Uygulamalar" listesine kaldırma kaydı ekler
; İnternetten yalnız siz Lively'nin kurulmasını isterseniz (winget/Store) bir şey indirilir. Virüs korumasına dokunulmaz.

Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!ifndef VERSION
  !define VERSION "4.2.0"
!endif
!define APP "Chalkboard Wallpaper"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ChalkboardWallpaper"
!define RUNKEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define REPO "https://github.com/asafgiray/chalkboard-wallpaper"

Name "${APP}"
Caption "${APP} ${VERSION}"
OutFile "..\dist\ChalkboardWallpaper-Setup.exe"
InstallDir "$LOCALAPPDATA\ChalkboardWallpaper\app"
BrandingText "${APP} ${VERSION}"
ShowInstDetails show
ShowUninstDetails show

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=0 "ProductName" "${APP}"
VIAddVersionKey /LANG=0 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "FileDescription" "${APP} Setup"
VIAddVersionKey /LANG=0 "CompanyName" "asafgiray"
VIAddVersionKey /LANG=0 "LegalCopyright" "MIT License"
VIAddVersionKey /LANG=0 "Comments" "${REPO}"

!define MUI_ICON "..\app\chalkboard.ico"
!define MUI_UNICON "..\app\chalkboard.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_HEADERIMAGE_UNBITMAP "header.bmp"
!define MUI_ABORTWARNING

Var Lively          ; "classic|..." / "store|" / ""
Var WantLively
Var Screens
Var OptSpan
Var OptHide
Var CbLively
Var CbSpan
Var CbHide
Var Result          ; --configure çıkış kodu
Var FinishText
Var KeepData

; ---------------- Sayfalar ----------------
!define MUI_WELCOMEPAGE_TITLE "$(WelcomeTitle)"
!define MUI_WELCOMEPAGE_TEXT "$(WelcomeText)"
!insertmacro MUI_PAGE_WELCOME
Page custom OptionsPage OptionsLeave
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "$(FinishTitle)"
!define MUI_FINISHPAGE_TEXT "$FinishText"
!define MUI_FINISHPAGE_TEXT_LARGE
!define MUI_FINISHPAGE_SHOWREADME ""
!define MUI_FINISHPAGE_SHOWREADME_TEXT "$(FinishLock)"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION OpenLockSettings
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!define MUI_FINISHPAGE_LINK "$(FinishLink)"
!define MUI_FINISHPAGE_LINK_LOCATION "${REPO}#readme"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

; İngilizce önce: Windows dili Türkçe değilse kurulum İngilizce açılır
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Turkish"
!include "strings.nsh"

; ---------------- Başlangıç ----------------
Function .onInit
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "..\build\ChalkboardHelper.exe"
  Call DetectLively
  System::Call 'user32::GetSystemMetrics(i 80) i .r0'
  StrCpy $Screens $0
  StrCpy $OptSpan 0
  StrCpy $OptHide 0
  StrCpy $WantLively 1
FunctionEnd

Function DetectLively
  nsExec::ExecToStack '"$PLUGINSDIR\ChalkboardHelper.exe" --find-lively'
  Pop $0
  Pop $1
  ${If} $0 == 0
    StrCpy $Lively $1
  ${Else}
    StrCpy $Lively ""
  ${EndIf}
FunctionEnd

Function OptionsPage
  !insertmacro MUI_HEADER_TEXT "$(OptTitle)" "$(OptSub)"
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  StrCpy $1 0
  ${If} $Lively == ""
    ${NSD_CreateLabel} 0 0 100% 36u "$(OptNoLively)"
    Pop $0
    ${NSD_CreateCheckbox} 10u 38u 100% 12u "$(OptInstallLively)"
    Pop $CbLively
    ${If} $WantLively == 1
      ${NSD_Check} $CbLively
    ${EndIf}
    StrCpy $1 58
  ${Else}
    ${NSD_CreateLabel} 0 0 100% 20u "$(OptHasLively)"
    Pop $0
    StrCpy $1 26
  ${EndIf}
  ${If} $Screens > 1
    ${NSD_CreateCheckbox} 0 $1u 100% 12u "$(OptSpan)"
    Pop $CbSpan
    ${If} $OptSpan == 1
      ${NSD_Check} $CbSpan
    ${EndIf}
    IntOp $1 $1 + 16
  ${EndIf}
  ${NSD_CreateCheckbox} 0 $1u 100% 12u "$(OptHide)"
  Pop $CbHide
  ${If} $OptHide == 1
    ${NSD_Check} $CbHide
  ${EndIf}
  IntOp $1 $1 + 13
  ${NSD_CreateLabel} 12u $1u 95% 20u "$(OptHideNote)"
  Pop $0
  IntOp $1 $1 + 30
  ${NSD_CreateLabel} 0 $1u 100% 40u "$(OptPrivacy)"
  Pop $0
  SetCtlColors $0 666666 transparent
  nsDialogs::Show
FunctionEnd

Function OptionsLeave
  ${If} $Lively == ""
    ${NSD_GetState} $CbLively $WantLively
    ${If} $WantLively != ${BST_CHECKED}
      MessageBox MB_ICONEXCLAMATION|MB_OK "$(NeedLively)" /SD IDOK
      Abort
    ${EndIf}
    StrCpy $WantLively 1
  ${EndIf}
  ${If} $Screens > 1
    ${NSD_GetState} $CbSpan $OptSpan
  ${EndIf}
  ${NSD_GetState} $CbHide $OptHide
FunctionEnd

; ---------------- Kurulum ----------------
Function InstallLively
  DetailPrint "$(DLivelyWinget)"
  StrCpy $0 "$LOCALAPPDATA\Microsoft\WindowsApps\winget.exe"
  ${If} ${FileExists} "$0"
    nsExec::ExecToLog '"$0" install -e --id rocksdanister.LivelyWallpaper --source winget --accept-package-agreements --accept-source-agreements --silent'
    Pop $1
  ${EndIf}
  Call DetectLively
  ${DoWhile} $Lively == ""
    DetailPrint "$(DLivelyStore)"
    ExecShell "open" "ms-windows-store://pdp/?productid=9NTM2QC6QWS7"
    MessageBox MB_ICONINFORMATION|MB_RETRYCANCEL "$(StoreWait)" /SD IDCANCEL IDRETRY +2
      Abort "$(LivelyMissing)"
    Call DetectLively
  ${Loop}
  DetailPrint "$(DLivelyOk)"
FunctionEnd

Section "Chalkboard Wallpaper" SecMain
  SectionIn RO
  SetDetailsPrint both
  ${If} $Lively == ""
    Call InstallLively
  ${EndIf}

  DetailPrint "$(DStopHelper)"
  nsExec::Exec '"$PLUGINSDIR\ChalkboardHelper.exe" --quit'
  Pop $0

  DetailPrint "$(DCopy)"
  SetOutPath "$INSTDIR"
  File "..\build\ChalkboardHelper.exe"
  File "..\LICENSE"
  RMDir /r "$INSTDIR\wallpaper"
  SetOutPath "$INSTDIR\wallpaper"
  File /r /x ".DS_Store" /x "Thumbs.db" "..\wallpaper\*.*"
  SetOutPath "$INSTDIR"

  ; 4.1 ve öncesinin kalıntıları (betikli yardımcı) ve eşleşme sıfırlama
  Delete "$SMSTARTUP\Chalkboard Wallpaper Helper.lnk"
  Delete "$LOCALAPPDATA\ChalkboardWallpaper\ChalkboardHelper.ps1"
  Delete "$LOCALAPPDATA\ChalkboardWallpaper\start-helper.vbs"
  Delete "$LOCALAPPDATA\ChalkboardWallpaper\data\origin.txt"

  DetailPrint "$(DStartup)"
  WriteRegStr HKCU "${RUNKEY}" "Chalkboard Wallpaper Helper" '"$INSTDIR\ChalkboardHelper.exe"'
  Exec '"$INSTDIR\ChalkboardHelper.exe"'

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\ChalkboardHelper.exe"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "asafgiray"
  WriteRegStr HKCU "${UNKEY}" "URLInfoAbout" "${REPO}"
  WriteRegStr HKCU "${UNKEY}" "HelpLink" "${REPO}/issues"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" "$0"

  DetailPrint "$(DConfigure)"
  StrCpy $1 ""
  ${If} $OptSpan == ${BST_CHECKED}
    StrCpy $1 "$1 --span"
  ${EndIf}
  ${If} $OptHide == ${BST_CHECKED}
    StrCpy $1 "$1 --hide-icons"
  ${EndIf}
  nsExec::ExecToLog '"$INSTDIR\ChalkboardHelper.exe" --configure --utf16 --wallpaper "$INSTDIR\wallpaper"$1'
  Pop $Result
  nsExec::ExecToLog '"$INSTDIR\ChalkboardHelper.exe" --check-helper --utf16'
  Pop $0
  ${If} $0 != 0
    StrCpy $Result 12
  ${EndIf}
  ${If} $Result == 0
    StrCpy $FinishText "$(FinishOk)"
  ${ElseIf} $Result == 10
    StrCpy $FinishText "$(FinishStore)"
  ${ElseIf} $Result == 11
    StrCpy $FinishText "$(FinishCheck)"
  ${ElseIf} $Result == 12
    StrCpy $FinishText "$(FinishNoHelper)"
  ${Else}
    StrCpy $FinishText "$(FinishProblem)"
  ${EndIf}
SectionEnd

Function OpenLockSettings
  ExecShell "open" "ms-settings:lockscreen"
FunctionEnd

; ---------------- Kaldırma ----------------
Function un.onInit
  StrCpy $KeepData 1
FunctionEnd

Section "Uninstall"
  SetDetailsPrint both
  DetailPrint "$(DStopHelper)"
  nsExec::Exec '"$INSTDIR\ChalkboardHelper.exe" --quit'
  Pop $0
  nsExec::ExecToLog '"$INSTDIR\ChalkboardHelper.exe" --remove-wallpaper --utf16'
  Pop $0
  DeleteRegValue HKCU "${RUNKEY}" "Chalkboard Wallpaper Helper"
  DeleteRegKey HKCU "${UNKEY}"
  Delete "$INSTDIR\ChalkboardHelper.exe"
  Delete "$INSTDIR\LICENSE"
  RMDir /r "$INSTDIR\wallpaper"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  ${IfNot} ${Silent}
    MessageBox MB_ICONQUESTION|MB_YESNO|MB_DEFBUTTON2 "$(UnAskData)" IDNO +2
      StrCpy $KeepData 0
  ${EndIf}
  ${If} $KeepData == 0
    RMDir /r "$LOCALAPPDATA\ChalkboardWallpaper"
    DetailPrint "$(UnDataGone)"
  ${Else}
    DetailPrint "$(UnDataKept)"
  ${EndIf}
SectionEnd
