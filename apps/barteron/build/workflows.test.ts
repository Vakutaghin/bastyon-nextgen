// @vitest-environment node
// The deploy workflows run on our own runners, one of them on the production
// server, in a public repository. These checks keep the safety settings in place.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STANDS } from './manifest'

// Transfer each site separately after stopping the old deployment.
const DIR = new URL('../deploy/disabled/', import.meta.url)
const active = new URL('../../../.github/workflows/', import.meta.url)
const files = ['barteron.club.yml', 'test.barter.pocketnet.app.yml']
const read = (name: string) => readFileSync(new URL(name, DIR), 'utf8').replace(/\r\n/g, '\n')
/** The lines of a workflow without comments. */
const code = (name: string) =>
  read(name)
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, ''))
    .join('\n')
/** The block under a top-level key, up to the next top-level key, without blank lines at the end. */
const block = (text: string, key: string) =>
  new RegExp(`^${key}:\\n((?:[ \\t].*\\n|\\n)*)`, 'm')
    .exec(`${text}\n`)?.[1]
    ?.replace(/\n+$/, '\n') ?? null

describe('deploy workflows', () => {
  it('keeps both templates out of the active workflows', () => {
    expect(
      readdirSync(DIR)
        .filter((name) => /\.ya?ml$/.test(name))
        .sort()
    ).toEqual(files)
    for (const name of files) {
      expect(readdirSync(active)).not.toContain(name)
    }
  })

  describe.each(files)('%s', (name) => {
    const text = code(name)

    it('runs only by hand from main with a dedicated environment', () => {
      expect(block(text, 'on')).toBe('  workflow_dispatch:\n')
      expect(text).toContain("if: github.ref == 'refs/heads/main'")
      const site = name.replace('.yml', '')
      expect(text).toContain('environment: ' + site + '\n')
      expect(block(text, 'concurrency')).toBe('  group: ' + site + '\n')
    })

    it('give the job token read access only', () => {
      expect(block(text, 'permissions')).toBe('  contents: read\n')
      // No job widens it again.
      expect(text).not.toMatch(/^[ \t]+permissions:/m)
    })

    it('pin every action to a commit', () => {
      const uses = [...text.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1])
      expect(uses.length).toBeGreaterThan(0)
      for (const action of uses) expect(action).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/)
    })

    it('do not leave the token in .git for the build', () => {
      // Every checkout, not just one of them.
      const checkouts = text.match(/uses: actions\/checkout@/g) ?? []
      const safe =
        text.match(/uses: actions\/checkout@\w+\n\s+with:\n\s+persist-credentials: false\n/g) ?? []
      expect(checkouts.length).toBeGreaterThan(0)
      expect(safe).toHaveLength(checkouts.length)
    })

    it('run one at a time and stop if stuck', () => {
      expect(block(text, 'concurrency')).toMatch(/^ {2}group: \S+\n$/)
      expect(text).not.toMatch(/cancel-in-progress:\s*true/)
      // Every job: a key two spaces in under `jobs:`.
      const jobs = block(text, 'jobs')?.match(/^ {2}[\w-]+:$/gm) ?? []
      const timeouts = text.match(/^ {4}timeout-minutes: \d+$/gm) ?? []
      expect(jobs.length).toBeGreaterThan(0)
      expect(timeouts).toHaveLength(jobs.length)
    })

    it('check and build from the lockfile before copying', () => {
      const install = text.indexOf('pnpm install --frozen-lockfile')
      const check = text.indexOf('pnpm barteron:check')
      const build = text.indexOf('pnpm barteron:build:web')
      const copy = text.indexOf('rsync')
      expect(install).toBeGreaterThan(0)
      expect(install < check && check < build && build < copy).toBe(true)
    })

    it('verifies the correct build and preserves a rollback copy before deploying', () => {
      const test = name === 'test.barter.pocketnet.app.yml'
      const out = './apps/barteron/' + (test ? 'dist-stand' : 'dist')
      const folder = test ? '/docker/barter' : '/data/barteron'
      const id = test ? STANDS.test.id : 'barteron.pocketnet.app'
      const site = test ? STANDS.test.scope : 'barteron.club'
      expect(text).toContain('BARTERON_STAND: ' + (test ? 'test' : "''"))
      expect(text).toContain("VITE_ALLOW_MOCK: 'false'")
      expect(text).toContain("VITE_SHOWCASE: 'false'")
      expect(text).toContain("require('" + out + "/b_manifest.json')")
      expect(text).toContain("m.id !== '" + id + "' || m.scope !== '" + site + "'")
      const copies = text.match(/rsync .+/g)
      expect(copies).toEqual(['rsync -ah --delay-updates ' + out + '/ ' + folder + '/'])
      const backup = text.indexOf('cp -a ' + folder + ' "$backup"')
      expect(backup).toBeGreaterThan(text.indexOf('m.scope !=='))
      expect(backup).toBeLessThan(text.indexOf('rsync'))
      expect(text).not.toMatch(/rm -rf|--delete|secrets\.|github\.token/)
    })
  })
})
