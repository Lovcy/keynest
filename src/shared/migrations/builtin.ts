/**
 * 内置迁移登记表。
 *
 * 框架在模块加载时调用 `registerBuiltinMigrations`，`resetMigrationsForTests`
 * 清空后也重新登记，保证测试与生产使用同一组迁移。
 *
 * 这里只导出「版本号 → 迁移函数」表，由 `index.ts` 负责注册，避免双向循环依赖。
 */

import type { MigrationFunction } from './index'
import { migrateV2ToV3 } from './v2-to-v3'
import { migrateV3ToV4 } from './v3-to-v4'
import { migrateV4ToV5 } from './v4-to-v5'

export const BUILTIN_MIGRATIONS: ReadonlyArray<readonly [number, MigrationFunction]> = [
  [2, migrateV2ToV3],
  [3, migrateV3ToV4],
  [4, migrateV4ToV5]
]
