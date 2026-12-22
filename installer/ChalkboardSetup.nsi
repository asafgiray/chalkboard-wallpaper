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
SetFont "Segoe UI" 9          ; varsayılan 8 punto eski yazı tipi küçük ve sıkışıktı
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
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome100.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "welcome100.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_HEADERIMAGE_UNBITMAP "header.bmp"
!define MUI_ABORTWARNING
!define MUI_CUSTOMFUNCTION_GUIINIT MusicInit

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
Var BtnMusic        ; "Müzik açık/kapalı" düğmesi (tüm sayfalarda, sol altta)
Var MusicOn
Var UiTest          ; /UITEST=<sonuç kodu>: hiçbir şey kurmadan tüm sayfaları gösterir (tests/installer_ui.py)

; ---------------- Sayfalar ----------------
!define MUI_WELCOMEPAGE_TITLE "$(WelcomeTitle)"
!define MUI_WELCOMEPAGE_TEXT "$(WelcomeText)"
!define MUI_PAGE_CUSTOMFUNCTION_SHOW MusicTimer
!insertmacro MUI_PAGE_WELCOME
Page custom OptionsPage OptionsLeave
!define MUI_PAGE_HEADER_TEXT "$(InstTitle)"
!define MUI_PAGE_HEADER_SUBTEXT "$(InstSub)"
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "$(FinishTitle)"
!define MUI_FINISHPAGE_TEXT "$FinishText"
!define MUI_FINISHPAGE_TEXT_LARGE
!define MUI_FINISHPAGE_NOREBOOTSUPPORT
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishShow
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
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/LANG=" $1            ; 1055 Türkçe, 1033 İngilizce (verilmezse Windows dili)
  ${IfNot} ${Errors}
    StrCpy $LANGUAGE $1
  ${EndIf}
  ClearErrors
  ${GetOptions} $0 "/UITEST=" $UiTest
  ${If} ${Errors}
    StrCpy $UiTest ""
  ${EndIf}
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "..\build\ChalkboardHelper.exe"
  Call DetectLively
  System::Call 'user32::GetSystemMetrics(i 80) i .r0'
  StrCpy $Screens $0
  StrCpy $OptSpan 0
  StrCpy $OptHide 0
  StrCpy $WantLively 1
  ${If} $UiTest != ""                     ; en kalabalık sayfa düzeni denensin
    StrCpy $Lively ""
    StrCpy $Screens 2
  ${EndIf}
FunctionEnd

; Ekran ölçeğine uygun resim (%100, 125, 150, 200): büyütülünce pürüzlenmesin
Function PickPicture
  System::Call 'user32::GetDC(p 0) p.r1'
  System::Call 'gdi32::GetDeviceCaps(p r1, i 88) i.r2'
  System::Call 'user32::ReleaseDC(p 0, p r1)'
  ${If} $2 > 160
    File "/oname=$PLUGINSDIR\modern-wizard.bmp" "welcome200.bmp"
  ${ElseIf} $2 > 130
    File "/oname=$PLUGINSDIR\modern-wizard.bmp" "welcome150.bmp"
  ${ElseIf} $2 > 105
    File "/oname=$PLUGINSDIR\modern-wizard.bmp" "welcome125.bmp"
  ${EndIf}
FunctionEnd

; ---------------- Müzik ----------------
; Hafif sesli kısa bir döngü (installer/music.wav, tools/make_music.py ile üretildi). Düğme her sayfada
; aynı yerdedir; sayfalarda zamanlayıcıyla, kurulum sürerken de adımların arasında denetlenir.
Function MusicInit
  Call PickPicture
  File "/oname=$PLUGINSDIR\music.wav" "music.wav"
  StrCpy $MusicOn 0
  System::Call '*(i 7, i 201, i 72, i 14) p.r1'
  System::Call 'user32::MapDialogRect(p $HWNDPARENT, p r1)'
  System::Call '*$1(i.r2, i.r3, i.r4, i.r5)'
  System::Call 'user32::GetWindowRect(p $mui.Button.Cancel, p r1)'
  System::Call 'user32::MapWindowPoints(p 0, p $HWNDPARENT, p r1, i 2)'
  System::Call '*$1(i, i.r3, i, i.r5)'
  System::Free $1
  IntOp $5 $5 - $3
  System::Call 'kernel32::GetModuleHandle(p 0) p.r6'
  ; WS_CHILD|WS_VISIBLE|WS_TABSTOP | BS_AUTOCHECKBOX|BS_PUSHLIKE
  System::Call 'user32::CreateWindowEx(i 0, t "BUTTON", t "$(MusicOnText)", i 0x50011003, i r2, i r3, i r4, i r5, p $HWNDPARENT, p 1900, p r6, p 0) p.s'
  Pop $BtnMusic
  SendMessage $mui.Button.Cancel ${WM_GETFONT} 0 0 $0
  SendMessage $BtnMusic ${WM_SETFONT} $0 1
  SendMessage $BtnMusic ${BM_SETCHECK} ${BST_CHECKED} 0
  Call MusicSync
FunctionEnd

; Düğme değiştiyse müziği başlat/durdur (hiçbir değişkeni bozmaz)
Function MusicSync
  Push $0
  ${If} $BtnMusic != ""
    SendMessage $BtnMusic ${BM_GETCHECK} 0 0 $0
    ${If} $0 != $MusicOn
      StrCpy $MusicOn $0
      ${If} $0 == ${BST_CHECKED}
        SendMessage $BtnMusic ${WM_SETTEXT} 0 "STR:$(MusicOnText)"
        ; SND_ASYNC | SND_NODEFAULT | SND_LOOP | SND_FILENAME
        System::Call 'winmm::PlaySound(t "$PLUGINSDIR\music.wav", p 0, i 0x2000B) i.n'
      ${Else}
        SendMessage $BtnMusic ${WM_SETTEXT} 0 "STR:$(MusicOffText)"
        System::Call 'winmm::PlaySound(p 0, p 0, i 0) i.n'
      ${EndIf}
    ${EndIf}
  ${EndIf}
  Pop $0
FunctionEnd
Function MusicTimer
  ${NSD_CreateTimer} MusicSync 150
FunctionEnd
Function .onGUIEnd
  System::Call 'winmm::PlaySound(p 0, p 0, i 0) i.n'
FunctionEnd

; Bitiş sayfası: hazır düzen yazıya yalnız 60 birim yer ayırıyor, uzun metin kesiliyordu
; $6: sol kenar, $7: genişlik (hazır düzendekiyle aynı), $8: başlığın yüksekliği = 28 birim
!macro PlaceUnits HWND Y H
  IntOp $2 ${Y} * $8
  IntOp $2 $2 / 28
  IntOp $3 ${H} * $8
  IntOp $3 $3 / 28
  System::Call 'user32::MoveWindow(p ${HWND}, i r6, i r2, i r7, i r3, i 1)'
!macroend
Function FinishShow
  System::Call '*(i, i, i, i) p.r1'
  System::Call 'user32::GetWindowRect(p $mui.FinishPage.Title, p r1)'
  System::Call 'user32::MapWindowPoints(p 0, p $mui.FinishPage, p r1, i 2)'
  System::Call '*$1(i.r6, i.r3, i.r7, i.r8)'
  System::Free $1
  IntOp $7 $7 - $6
  IntOp $8 $8 - $3
  !insertmacro PlaceUnits $mui.FinishPage.Title 10 24
  !insertmacro PlaceUnits $mui.FinishPage.Text 36 118
  !insertmacro PlaceUnits $mui.FinishPage.ShowReadme 158 12
  !insertmacro PlaceUnits $mui.FinishPage.Link 176 11
  Call MusicTimer
FunctionEnd

; ---------------- Komut çalıştırma ----------------
; $R0: komut, $R1: çıktı dosyası (UTF-16) ya da "" -> $R2: çıkış kodu (-1 başlamadı)
; Pencere donmaz: çıktı satır satır gösterilir, müzik düğmesi bu sırada da çalışır.
Var RunPos
Function RunWait
  StrCpy $R2 -1
  StrCpy $RunPos 0
  System::Alloc 68
  Pop $R3
  System::Call '*$R3(i 68)'
  System::Call '*(p 0, p 0, i 0, i 0) p.R4'
  System::Call 'kernel32::CreateProcessW(p 0, w R0, p 0, p 0, i 0, i 0x08000000, p 0, p 0, p R3, p R4) i.R5'
  ${If} $R5 != 0
    System::Call '*$R4(p.R6, p.R7, i, i)'
    ${Do}
      System::Call 'kernel32::WaitForSingleObject(p R6, i 120) i.R8'
      Call MusicSync
      Call RunLog
    ${LoopWhile} $R8 == 258
    System::Call 'kernel32::GetExitCodeProcess(p R6, *i.R2)'
    System::Call 'kernel32::CloseHandle(p R6)'
    System::Call 'kernel32::CloseHandle(p R7)'
  ${EndIf}
  System::Free $R3
  System::Free $R4
FunctionEnd
Function RunLog
  ${If} $R1 == ""
  ${OrIfNot} ${FileExists} "$R1"
    Return
  ${EndIf}
  ClearErrors
  FileOpen $R9 "$R1" r
  ${If} ${Errors}
    Return
  ${EndIf}
  FileSeek $R9 $RunPos SET
  ${Do}
    ClearErrors
    FileReadUTF16LE $R9 $0
    ${If} ${Errors}
      ${Break}
    ${EndIf}
    ${Do}                                  ; satır sonunu at
      StrCpy $1 $0 1 -1
      ${If} $1 == "$\r"
      ${OrIf} $1 == "$\n"
        StrCpy $0 $0 -1
      ${Else}
        ${Break}
      ${EndIf}
    ${Loop}
    ${If} $0 != ""
      DetailPrint "$0"
    ${EndIf}
  ${Loop}
  FileSeek $R9 0 CUR $RunPos
  FileClose $R9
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
  ; Kısa onay kutusu + altında açıklama satırı: uzun kutu yazıları kesiliyordu
  StrCpy $1 0
  ${If} $Lively == ""
    ${NSD_CreateLabel} 0 0 100% 18u "$(OptNoLively)"
    Pop $0
    ${NSD_CreateCheckbox} 0 20u 100% 11u "$(OptInstallLively)"
    Pop $CbLively
    ${If} $WantLively == 1
      ${NSD_Check} $CbLively
    ${EndIf}
    ${NSD_CreateLabel} 12u 31u 288u 10u "$(OptInstallNote)"
    Pop $0
    SetCtlColors $0 505050 transparent
    StrCpy $1 45
  ${Else}
    ${NSD_CreateLabel} 0 0 100% 11u "$(OptHasLively)"
    Pop $0
    StrCpy $1 18
  ${EndIf}
  ${If} $Screens > 1
    ${NSD_CreateCheckbox} 0 $1u 100% 11u "$(OptSpan)"
    Pop $CbSpan
    ${If} $OptSpan == 1
      ${NSD_Check} $CbSpan
    ${EndIf}
    IntOp $1 $1 + 11
    ${NSD_CreateLabel} 12u $1u 288u 10u "$(OptSpanNote)"
    Pop $0
    SetCtlColors $0 505050 transparent
    IntOp $1 $1 + 14
  ${EndIf}
  ${NSD_CreateCheckbox} 0 $1u 100% 11u "$(OptHide)"
  Pop $CbHide
  ${If} $OptHide == 1
    ${NSD_Check} $CbHide
  ${EndIf}
  IntOp $1 $1 + 11
  ${NSD_CreateLabel} 12u $1u 288u 18u "$(OptHideNote)"
  Pop $0
  SetCtlColors $0 505050 transparent
  IntOp $1 $1 + 24
  ${NSD_CreateLabel} 0 $1u 100% 27u "$(OptPrivacy)"
  Pop $0
  SetCtlColors $0 505050 transparent
  Call MusicTimer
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
    StrCpy $R0 '"$0" install -e --id rocksdanister.LivelyWallpaper --source winget --accept-package-agreements --accept-source-agreements --silent'
    StrCpy $R1 ""
    Call RunWait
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
  ${If} $UiTest != ""
    DetailPrint "$(DConfigure)"
    StrCpy $R0 '"$PLUGINSDIR\ChalkboardHelper.exe" --find-lively'
    StrCpy $R1 ""
    Call RunWait
    StrCpy $Result $UiTest
    Sleep 1500                            ; görüntü alınabilsin
    Goto done
  ${EndIf}
  ${If} $Lively == ""
    Call InstallLively
  ${EndIf}

  DetailPrint "$(DStopHelper)"
  StrCpy $R0 '"$PLUGINSDIR\ChalkboardHelper.exe" --quit'
  StrCpy $R1 ""
  Call RunWait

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
  StrCpy $R0 '"$INSTDIR\ChalkboardHelper.exe" --configure --out "$PLUGINSDIR\configure.log" --wallpaper "$INSTDIR\wallpaper"$1'
  StrCpy $R1 "$PLUGINSDIR\configure.log"
  Call RunWait
  StrCpy $Result $R2
  StrCpy $R0 '"$INSTDIR\ChalkboardHelper.exe" --check-helper --out "$PLUGINSDIR\check.log"'
  StrCpy $R1 "$PLUGINSDIR\check.log"
  Call RunWait
  ${If} $R2 != 0
    StrCpy $Result 12
  ${EndIf}
done:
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
