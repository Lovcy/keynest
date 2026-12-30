/**
 * 启动用途判定。
 *
 * 安装器在覆盖安装前会调起 `keynest.exe --quit`，请求已运行的实例走正常退出流程：
 * 关闭窗口默认只是最小化到托盘，进程会继续运行；浏览器拉起的 Native Messaging
 * host 与主程序是同一个可执行文件，同样会被安装器按进程名检测到。
 */

/** 安装器请求退出的命令行开关。 */
export const QUIT_REQUEST_FLAG = '--quit'

/** 传给主实例的单实例附加数据：请求退出。 */
export const QUIT_REQUEST_SIGNAL = { quit: true }

/**
 * 没有已运行实例时的退出码。安装器据此跳过等待，
 * 覆盖安装时不必无条件多等几秒。
 */
export const QUIT_REQUEST_NO_INSTANCE_EXIT_CODE = 3

export type LaunchMode = 'native-host' | 'quit-request' | 'normal'

export interface LaunchModeInput {
  argv: readonly string[]
  /** 由 stdio 是否为管道判定。 */
  isNativeHost: boolean
}

/**
 * 判定本次启动的用途。
 *
 * `--quit` 优先于 Native Messaging：安装器用 nsExec 调起时 stdout 同样是管道，
 * 仅靠 fd 类型会把退出请求误判成 host 而一直等 stdin。
 */
export function resolveLaunchMode(input: LaunchModeInput): LaunchMode {
  if (input.argv.includes(QUIT_REQUEST_FLAG)) return 'quit-request'
  return input.isNativeHost ? 'native-host' : 'normal'
}

/** 主实例收到的单实例附加数据是否要求退出。 */
export function isQuitRequestSignal(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { quit?: unknown }).quit === true
}
