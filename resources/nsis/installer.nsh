; 让已运行的实例自行退出。
;
; 关闭窗口默认只是最小化到托盘，进程会继续运行；浏览器拉起的 Native Messaging
; host 与主程序是同一个可执行文件，同样会被安装器按进程名检测到。
; 先请实例走正常退出流程（清剪贴板、落盘、释放锁），可以避开按进程名强杀，
; 也不会出现「程序正在运行」而无法覆盖安装。
;
; 两个必须避开的坑：
; 1. 只能用 Exec（异步）。旧版本不认识 --quit，而 nsExec 会一直等到子进程退出；
;    旧版本会把 --quit 当成普通启动参数，把整个应用跑起来，于是安装器卡死在
;    仍无任何窗口的 .onInit 里——表现为双击安装包没有反应。
; 2. 先确认确实有实例在跑再发请求，否则同样会把旧版本「启动」起来。
!define KEYNEST_APP_EXE "keynest.exe"

!macro KEYNEST_QUIT_RUNNING_INSTANCE
  nsExec::ExecToLog `"$SYSDIR\cmd.exe" /C tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${KEYNEST_APP_EXE}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${KEYNEST_APP_EXE}\""`
  Pop $0
  ${If} $0 == "0"
    DetailPrint "KeyNest: requesting the running instance to exit"
    Exec '"$INSTDIR\${KEYNEST_APP_EXE}" --quit'
    ; 请求是异步的：等主进程清完剪贴板并落盘，再让安装器继续。
    Sleep 2000
  ${EndIf}
!macroend

!macro customInit
  !insertmacro KEYNEST_QUIT_RUNNING_INSTANCE
!macroend

; 卸载时只清理 Native Messaging 注册表项，不删除 vault、设置或备份。
!macro customUnInit
  !insertmacro KEYNEST_QUIT_RUNNING_INSTANCE
  DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\com.keynest.app.bridge"
  DeleteRegKey HKCU "Software\Microsoft\Edge\NativeMessagingHosts\com.keynest.app.bridge"
!macroend
