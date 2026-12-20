; NSIS hooks for Stash.
;
; Stash spawns the bundled VIIPER server (viiper.exe) as Stash Input's
; virtual-pad daemon. On install/update, a running viiper.exe locks its own
; file ("Error opening file for writing: ...\viiper.exe"), so update installs
; must stop it first. nsKill + a short wait handles both the daemon and the
; Stash process itself. The daemon is detached and may outlive Stash, which
; is why it is killed by image name here, not by PID.

!macro NSIS_HOOK_PREINSTALL
  Sleep 500
  DetailPrint "Closing a running Stash and its VIIPER pad daemon so files can be replaced..."
  nsExec::Exec 'taskkill /IM stash.exe /F /T'
  nsExec::Exec 'taskkill /IM viiper.exe /F /T'
  nsExec::Exec 'taskkill /IM viiper-x86_64-pc-windows-msvc.exe /F /T'
  Sleep 2000
!macroend

!macro NSIS_HOOK_POSTINSTALL
  DetailPrint "Stash updated."
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  Sleep 500
  DetailPrint "Closing a running Stash and its VIIPER pad daemon..."
  nsExec::Exec 'taskkill /IM stash.exe /F /T'
  nsExec::Exec 'taskkill /IM viiper.exe /F /T'
  nsExec::Exec 'taskkill /IM viiper-x86_64-pc-windows-msvc.exe /F /T'
  Sleep 2000
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
!macroend
