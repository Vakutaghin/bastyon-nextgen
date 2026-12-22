// Только stdout. Перед сохранением в репозитории проверить список новых путей.
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { dirname, posix } from 'node:path'
import ts from 'typescript'
import { isCommonModule, isDesignEntry, isLegacyUi } from './design-boundaries.mjs'

const tracked = execFileSync(
  'git',
  ['ls-files', '-co', '--exclude-standard', '-z', '--', '.'],
  {
    encoding: 'utf8',
  }
)
const files = [...new Set(tracked.split('\0'))]
  .filter((path) => path && existsSync(path) && lstatSync(path).isFile())
  .sort()
const components = new Map()
const links = new Map()
const large = new Map()
let count = 0

function add(map, key, value) {
  if (!map.has(key)) map.set(key, [])
  map.get(key).push(value)
}

function group(path) {
  if (/^(src-tauri\/vendor|patches|pnpm-lock|src-tauri\/Cargo.lock)/.test(path))
    return 'Зависимости и файлы фиксации версий'
  if (/^src\/locales\//.test(path)) return 'Словари'
  if (/^(e2e\/)|\/testing\/|\.test\.|Test\.java$/.test(path)) return 'Тесты и их окружение'
  if (/^src\/(b-components|pages)\//.test(path)) return 'Страницы, компоненты и вложенная логика'
  if (path.startsWith('src/')) return 'Прочие модули клиента'
  if (/^(src-tauri|android|ios|src-mobile)\//.test(path)) return 'Нативные модули и установщик'
  return 'Сборка, инструменты и сервер'
}

for (const path of files) {
  const data = readFileSync(path)
  if (data.includes(0)) continue
  const content = data.toString()
  const size = content.split('\n').length - Number(content.endsWith('\n'))
  if (size > 500) {
    count++
    add(large, group(path), { path, size })
  }
  if (/^src\/.*\.vue$/.test(path)) {
    const depth = /^src\/(b-components|pages|designs)\//.test(path) ? 3 : 2
    add(components, dirname(path).split('/').slice(0, depth).join('/'), size)
  }
  // Не все обратные зависимости тянут разметку. Среди них есть типы и чистые функции.
  if (!path.startsWith('src/') || !path.endsWith('.ts') || !isCommonModule(path.slice(4))) continue
  for (const { fileName } of ts.preProcessFile(content, true, true).importedFiles) {
    if (!/^(?:@\/|\.{1,2}\/|\/src\/)/.test(fileName)) continue
    const resolved = fileName.startsWith('/')
      ? fileName.slice(1)
      : fileName.startsWith('@/')
        ? posix.normalize('src/' + fileName.slice(2))
        : posix.join(posix.dirname(path), fileName)
    if (!resolved.startsWith('src/')) continue
    const target = resolved.slice(4).split('?')[0]
    if (isLegacyUi(target) || isDesignEntry(target) || target.startsWith('designs/'))
      add(links, path, target)
  }
}

const print = console.log
const code = (path) => '`' + path.replaceAll('|', '\\|') + '`'
print('# Инвентаризация перед переносом Orbit\n')
print(
  'Снимок рабочего дерева для [плана переноса](../ORBIT_MIGRATION.md). Команда обновления - `pnpm --filter bst exec node scripts/orbit-inventory.mjs`. Включены новые файлы вне правил игнорирования. Пути относительно apps/bastyon.\n'
)
print('## Компоненты Vue\n')
print(
  'Количество компонентов в src - ' +
    [...components.values()].flat().length +
    '. Длина учитывает весь файл.\n'
)
print('| Раздел | Всего | Длиннее 500 строк |\n| --- | ---: | ---: |')
for (const [folder, sizes] of components)
  print(
    '| ' + code(folder) + ' | ' + sizes.length + ' | ' + sizes.filter((n) => n > 500).length + ' |'
  )
print('\n## Обратные зависимости\n')
print(
  'Файлов с прямыми ссылками на каталоги интерфейса - ' +
    links.size +
    '. Проверены статические и строковые динамические импорты TypeScript в stores, services, composables, blockchain, db, helpers, mesh, features и mini-apps без ui, тестов и объявлений типов. Включены также импорты типов. Целевые каталоги - pages, components, b-components, mini-apps/ui, designs и точки подключения дизайна.\n'
)
if (links.size) print('| Откуда | Куда |\n| --- | --- |')
for (const [path, targets] of links)
  print('| ' + code(path) + ' | ' + [...new Set(targets)].sort().map(code).join(', ') + ' |')
print('\n## Файлы длиннее 500 строк\n')
print(
  'Всего ' +
    count +
    '. Считаются физические строки, включая пустые, комментарии и последнюю строку без перевода. Файлы с нулевым байтом пропускаются.\n'
)
let firstCategory = true
for (const [category, list] of [...large].sort()) {
  if (!firstCategory) print()
  firstCategory = false
  print('### ' + category + ' (' + list.length + ')\n')
  print('| Строк | Файл |\n| ---: | --- |')
  for (const { size, path } of list.sort((a, b) => b.size - a.size))
    print('| ' + size + ' | ' + code(path) + ' |')
}
