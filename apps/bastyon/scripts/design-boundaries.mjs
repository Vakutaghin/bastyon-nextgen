// Не даем обойти запрет через относительный путь, реэкспорт или import().
import { dirname, relative, resolve, sep } from 'node:path'

const slash = (path) => path.split(sep).join('/')

// Одни и те же границы в ESLint, инвентаризации и проверке сборки Orbit.
export function isCommonModule(path) {
  return (
    /^(stores|services|composables|blockchain|db|helpers|mesh|features|mini-apps)\//.test(path) &&
    !path.startsWith('mini-apps/ui/') &&
    !/\.(test|spec|d)\.ts$/.test(path)
  )
}

export function isLegacyUi(path) {
  return /^(pages|b-components|components|mini-apps\/ui)(\/|$)/.test(path) || path === 'style.css'
}

export function isDesignEntry(path) {
  return /^design-manager\/(pages|shell|styles|dialogs)(\.|$)/.test(path)
}

export const boundaryRule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      forbidden: 'Нарушена граница дизайна. Вынесите общую часть {{target}} в независимый модуль.',
    },
  },
  create(context) {
    const src = resolve(context.cwd, 'src')
    const source = slash(relative(src, context.filename))
    const design = source.match(/^designs\/([^/]+)\//)?.[1]
    function check(node) {
      const specifier = node.source?.value
      if (typeof specifier !== 'string' || !/^(?:@\/|\.{1,2}\/|\/src\/)/.test(specifier)) return
      const path = specifier.startsWith('/')
        ? resolve(context.cwd, specifier.slice(1))
        : specifier.startsWith('@/')
          ? resolve(src, specifier.slice(2))
          : resolve(dirname(context.filename), specifier)
      const target = slash(relative(src, path)).split('?')[0]
      const other = target.match(/^designs\/([^/]+)\//)?.[1]
      const shared = isCommonModule(source) || source.startsWith('features/')
      const root = source === 'main.ts' || source === 'src.vue' || source === 'router/index.ts'
      if (
        (other && other !== design && !source.startsWith('design-manager/')) ||
        ((shared || root || design === 'orbit') && isLegacyUi(target)) ||
        ((shared || design) && isDesignEntry(target))
      ) {
        context.report({ node: node.source, messageId: 'forbidden', data: { target } })
      }
    }
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    }
  },
}
