// Local preflight only. No credentials, network, signing or publication.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(new URL('../apps/' + file, import.meta.url), 'utf8')
const json = (file) => JSON.parse(read(file))

function check(product, tag) {
  assert(['bastyon', 'barteron'].includes(product), 'Expected bastyon or barteron')
  const host = product === 'bastyon'
  const { version } = json(product + '/package.json')
  assert.match(version, /^\d+\.\d+\.\d+$/)
  const expected = (host ? 'v' : 'barteron-v') + version
  if (tag !== undefined) assert.equal(tag, expected, 'Wrong release tag for ' + product)
  const desktop = json(product + '/src-tauri/tauri.conf.json')
  assert.equal(desktop.identifier, host ? 'com.bastyon.app' : 'club.barteron.desktop')
  assert.equal(desktop.productName, host ? 'Bastyon NextGen' : 'Barteron NextGen')
  assert.equal(desktop.version, host ? version : '../package.json')
  const cargo = read(product + '/src-tauri/Cargo.toml').split('[package]')[1]
  assert.equal(cargo.match(/^version = "([^"]+)"/m)?.[1], version)
  const android = read(product + '/android/app/build.gradle')
  const id = host ? 'com.bastyon.app' : 'club.barteron.app'
  assert.equal(android.match(/applicationId "([^"]+)"/)?.[1], id)
  assert.equal(read(product + '/capacitor.config.ts').match(/appId: '([^']+)'/)?.[1], id)
  if (host) {
    assert.equal(android.match(/versionName "([^"]+)"/)?.[1], version)
    const tv = read('bastyon/android/tv/build.gradle')
    assert.match(tv, /applicationId 'com\.bastyon\.tv'/)
    assert.equal(json('bastyon/android/tv/src/main/assets/capacitor.config.json').appId, 'com.bastyon.tv')
    assert.match(tv, /versionName appVersion/)
    assert.deepEqual(desktop.plugins.updater.endpoints, [
      'https://github.com/Vakutaghin/bastyon-nextgen/releases/latest/download/latest.json',
    ])
    assert(desktop.plugins.updater.pubkey)
  } else {
    assert.equal(desktop.plugins?.updater, undefined)
    assert.match(android, /versionCode major \* 1000000 \+ minor \* 1000 \+ patch/)
    assert.match(android, /versionName appVersion/)
  }
  console.log(expected, desktop.identifier, id)
}

const [, , product, tag] = process.argv
if (product) check(product, tag)
else {
  check('bastyon')
  check('barteron')
  const host = read('bastyon/android/app/release-cert.sha256').trim()
  const market = read('barteron/build/yadisk.py').match(/^ANDROID_CERT = "([a-f0-9]{64})"/m)?.[1]
  assert.match(host, /^[a-f0-9]{64}$/)
  assert(market && host !== market, 'Expected distinct Android signing certificates')
}
