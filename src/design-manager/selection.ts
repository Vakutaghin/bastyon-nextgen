export const DESIGN_KEY = 'bastyon_design'
export type Design = 'classic' | 'orbit'

// Один выбор на весь документ. Другие вкладки не меняют дизайн посреди работы.
export function readDesign(): Design {
  try {
    const saved = localStorage.getItem(DESIGN_KEY)
    // Не записываем значение по умолчанию. При откате прежняя версия
    // должна отличать отсутствие выбора от подтвержденного перехода.
    if (saved === null || saved === '') return 'orbit'
    return saved === 'orbit' ? 'orbit' : 'classic'
  } catch {
    return 'classic'
  }
}

// Только проверочная сборка без файлов Classic принудительно выбирает Orbit.
export const orbitOnly = import.meta.env.MODE === 'orbit-only'
export const orbit = orbitOnly || readDesign() === 'orbit'
if (orbit) document.documentElement.dataset.design = 'orbit'
