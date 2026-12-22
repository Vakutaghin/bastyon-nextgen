// No app imports from another app,
// and no package imports from an app, including via dynamic imports.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

const root = process.cwd()
const read = (path) => readFileSync(path, 'utf8')
const shared = resolve('packages/barteron')
const network = resolve('packages/pocketnet')
const messenger = resolve('packages/messenger')
const bastyon = resolve('apps/bastyon')
const workspace = JSON.parse(read('package.json'))
for (const path of ['src', 'src-mobile', 'src-tauri', 'index.html', 'android', 'ios', 'e2e'])
  assert(!existsSync(path), 'Unexpected application at workspace root: ' + path)
const projects = [bastyon, resolve('apps/barteron'), shared, network, messenger]
const manifests = new Map(
  projects.map((dir) => [dir, JSON.parse(read(resolve(dir, 'package.json')))])
)
const vuePeers = ['pinia', 'vue-router', 'vue-i18n', '@tanstack/vue-query']

function owner(path) {
  const parts = relative(root, path).split(sep)
  if (parts[0] === '..' || isAbsolute(parts[0])) return null
  return parts[0] === 'apps' || parts[0] === 'packages' ? resolve(root, ...parts.slice(0, 2)) : root
}

function checkImport(dir, file, name) {
  const context = relative(root, file) + ' -> ' + name
  assert(!name.includes('barteron.gui'), context)
  for (const [target, pkg] of manifests) {
    if (name !== pkg.name && !name.startsWith(pkg.name + '/')) continue
    // The only permitted workspace edge is application -> shared package.
    assert(
      ![shared, network, messenger].includes(dir) && [shared, network, messenger].includes(target),
      context
    )
    assert.equal(manifests.get(dir).dependencies[pkg.name], 'workspace:*', context)
    if (file.endsWith('package.json')) return
    const subpath = '.' + name.slice(pkg.name.length)
    assert(Object.hasOwn(pkg.exports, subpath), context)
    if (target === network && relative(dir, file).startsWith('src/integrations/barteron/'))
      assert(['./network', './servers'].includes(subpath), context)
    if (dir === bastyon && target === shared) {
      const integration = relative(dir, file).startsWith('src/integrations/barteron/')
      assert(
        ['./identity', './icon.png'].includes(subpath) ||
          (integration &&
            ['./contracts', './embedded', './resources', './deals'].includes(subpath)) ||
          (subpath === './fixtures' && relative(dir, file).startsWith('e2e/')),
        context
      )
    }
    if (subpath === './testing')
      assert(
        file.endsWith('.test.ts') ||
          ['src/main.ts', 'src/web/connect.ts'].includes(relative(dir, file)),
        context
      )
    return
  }
  if (dir === shared || dir === network || dir === messenger)
    assert(!/^(@\/|@mobile\/|@tauri-apps\/|@capacitor\/)/.test(name), context)
  if (
    (dir === network || dir === messenger) &&
    !name.startsWith('.') &&
    !file.endsWith('package.json')
  ) {
    assert(!relative(dir, file).startsWith('src/network/'), context)
    assert(
      Object.keys(manifests.get(dir).dependencies).some(
        (dep) => name === dep || name.startsWith(dep + '/')
      ),
      context
    )
  }
  const local = name.replace(/^@\//, './src/').replace(/^@mobile\//, './src-mobile/')
  if (local.startsWith('.') || local.startsWith('/')) {
    const base = name.startsWith('.') ? dirname(file) : dir
    const path = resolve(base, local.replace(/^\//, ''))
    assert.equal(owner(path), dir, context)
    if (dir === network && relative(dir, file).startsWith('src/network/'))
      assert(relative(dir, path).startsWith('src/network/'), context)
    if (dir === shared && !file.endsWith('.test.ts')) {
      const from = relative(dir, file)
      const to = relative(dir, path)
      if (!/^src\/test(ing)?\//.test(from)) assert(!/^src\/test(ing)?(\/|$)/.test(to), context)
      if (/^src\/(identity|contracts)\//.test(from))
        assert(/^src\/(identity|contracts)\/|^src\/config\/links$/.test(to), context)
      if (from.startsWith('src/models/'))
        assert(!/^src\/(views|components|stores|ui|runtime|composables)\//.test(to), context)
    }
  } else if (
    dir === shared &&
    !file.endsWith('.test.ts') &&
    /^src\/(identity|contracts|models)\//.test(relative(dir, file))
  ) {
    assert(!['vue', ...vuePeers].includes(name), context)
  }
}

function scan(dir, folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = resolve(folder, entry.name)
    assert(!entry.isSymbolicLink(), 'Unexpected source link ' + relative(root, file))
    if (entry.isDirectory()) scan(dir, file)
    else if (/\.(?:[cm]?[jt]sx?|vue)$/.test(file)) {
      const source = read(file)
      const code = file.endsWith('.vue')
        ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n')
        : source
      if (dir === shared || dir === network || dir === messenger)
        assert(!/import\.meta\.env|__APP_VERSION__/.test(code), relative(root, file))
      for (const dep of ts.preProcessFile(code, true, true).importedFiles)
        checkImport(dir, file, dep.fileName)
    }
  }
}

for (const dir of [shared, network, messenger]) {
  for (const path of Object.values(manifests.get(dir).exports)) {
    assert.equal(owner(resolve(dir, path)), dir)
    assert(existsSync(resolve(dir, path)), path)
  }
}
for (const [dir, pkg] of manifests) {
  if (dir !== shared && dir !== network && dir !== messenger)
    assert.equal(pkg.packageManager, workspace.packageManager)
  for (const file of ['pnpm-lock.yaml', '.git']) assert(!existsSync(resolve(dir, file)))
  const req = createRequire(resolve(dir, 'package.json'))
  for (const [name, spec] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    checkImport(dir, resolve(dir, 'package.json'), name)
    assert(!/^(?:file:|link:|\.|\/)/.test(spec), name + ' uses a local path')
  }
  if (dir === messenger) {
    scan(dir, resolve(dir, 'src'))
    console.log(pkg.name + ' - isolated Matrix client')
    continue
  }
  if (dir === network) {
    const accountDeps = Object.keys(pkg.dependencies)
    for (const dep of accountDeps) {
      assert(
        /^(?:@noble\/(?:curves|hashes)|@scure\/(?:base|bip32|bip39)|bip39russian|jsqr)$/.test(dep),
        dep
      )
    }
    scan(dir, resolve(dir, 'src'))
    console.log(pkg.name + ' - isolated Pocketnet core')
    continue
  }
  for (const dep of vuePeers) {
    const peer = createRequire(req.resolve(dep))
    assert.equal(peer.resolve('vue'), req.resolve('vue'), pkg.name + ': duplicate Vue via ' + dep)
  }
  for (const folder of dir === bastyon
    ? ['src', 'src-mobile', 'e2e']
    : dir === shared
      ? ['src']
      : ['src', 'build', 'e2e'])
    scan(dir, resolve(dir, folder))
  console.log(pkg.name + ' - isolated sources, Vue ' + req('vue/package.json').version)
}
