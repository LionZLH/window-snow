// 私有商业版扩展加载器（公开仓同步脚本会保留本文件，同时剔除 src/pro/*/ 子目录）
// 约定：
//   后续新增收费功能模块时，只需在 src/pro/<feature>/index.js 中导出：
//     export function initMain({ engine, isTauri }) {}
//     export function initPanel({ state, radio, sendToMain, isTauri }) {}
//   以 _ 开头的目录（如 _template）不会被加载，也不会进入公开仓。

const PRO_MODULES = import.meta.glob(['./*/index.js', '!./_*/**'], { eager: true });

const sortedModules = () =>
  Object.entries(PRO_MODULES)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, mod]) => mod)
    .filter((mod) => mod && typeof mod === 'object');

export function hasProFeatures() {
  return sortedModules().length > 0;
}

export function initProMain(ctx) {
  for (const mod of sortedModules()) {
    if (typeof mod.initMain === 'function') {
      try {
        mod.initMain(ctx);
      } catch (err) {
        console.error('[window-snow/pro] initMain failed:', err);
      }
    }
  }
}

export function initProPanel(ctx) {
  for (const mod of sortedModules()) {
    if (typeof mod.initPanel === 'function') {
      try {
        mod.initPanel(ctx);
      } catch (err) {
        console.error('[window-snow/pro] initPanel failed:', err);
      }
    }
  }
}
