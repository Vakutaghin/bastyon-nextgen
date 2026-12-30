!define BASTYON_FIXED_WEBVIEW2

; Fixed Runtime 120+ uses AppContainer on Windows 10. Only grant read/execute
; on the runtime, never on the app or its user profile. SIDs work in all locales.
!macro NSIS_HOOK_POSTINSTALL
  nsExec::ExecToLog '"$SYSDIR\icacls.exe" "$INSTDIR\BastyonWebView2" /grant *S-1-15-2-1:(OI)(CI)(RX) *S-1-15-2-2:(OI)(CI)(RX)'
  Pop $0
  ${If} $0 != 0
    Abort "$(webview2InstallError)"
  ${EndIf}
!macroend
