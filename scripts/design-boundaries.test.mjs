import assert from 'node:assert/strict'
import test from 'node:test'
import { Linter } from 'eslint'
import { boundaryRule } from './design-boundaries.mjs'

const ruleId = 'architecture/design-boundaries'
const config = {
  files: ['src/**/*.ts'],
  plugins: { architecture: { rules: { 'design-boundaries': boundaryRule } } },
  rules: { [ruleId]: 'error' },
}

function verify(file, code) {
  return new Linter().verify(code, config, { filename: 'src/' + file }).map((issue) => issue.ruleId)
}

test('shared modules and Orbit cannot load Classic or the active UI', () => {
  for (const [file, code] of [
    ['features/feed/list.ts', "import '@/components/modal'"],
    ['services/upload.ts', "import('../b-components/video-studio/video-cover')"],
    ['stores/accounts.ts', "export * from '../pages/profile-page'"],
    ['helpers/common/runtime.ts', "import '/src/b-components/video-uploader'"],
    ['mini-apps/actions/media.ts', "import('../ui/dialog')"],
    ['designs/orbit/shell.ts', "import '../classic/styles/base.css?inline'"],
    ['designs/orbit/feed.ts', "export { default } from '../../components/toast'"],
    ['designs/classic/pages.ts', "import '../orbit/preview'"],
    ['features/posts/source.ts', "import '@/design-manager/dialogs'"],
    ['designs/orbit/modal.ts', "import '@/design-manager/shell'"],
    ['main.ts', "import '@/b-components/messenger/store'"],
  ])
    assert.deepEqual(verify(file, code), [ruleId], file)
})

test('allow shared contracts, local imports, and explicit design entry points', () => {
  for (const [file, code] of [
    ['designs/orbit/pages.ts', "import '@/design-manager/contract'"],
    ['designs/classic/shell.ts', "export * from '@/components/toast'"],
    ['services/toast/app-toast.ts', "import './toast-store'"],
    ['features/posts/sender.ts', "import '@/services/dialogs'"],
    ['design-manager/pages.ts', "import '@/designs/classic/pages'"],
    ['main.ts', "import '@/design-manager/styles.css'"],
  ])
    assert.deepEqual(verify(file, code), [], file)
})
