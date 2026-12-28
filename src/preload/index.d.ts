import type { WorkbenchApi } from '@shared/types/ipc'

declare global {
  interface Window {
    workbench: WorkbenchApi
  }
}

export {}
