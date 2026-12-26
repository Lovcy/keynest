; 卸载时只清理 Native Messaging 注册表项，不删除 vault、设置或备份。
!macro customUnInit
  DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\com.keynest.app.bridge"
  DeleteRegKey HKCU "Software\Microsoft\Edge\NativeMessagingHosts\com.keynest.app.bridge"
!macroend