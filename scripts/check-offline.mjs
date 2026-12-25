import { readFile, access } from 'node:fs/promises'
import vm from 'node:vm'
import assert from 'node:assert/strict'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const packageJson = JSON.parse(await read('package.json'))
const serviceWorker = await read('public/sw.js')
const database = await read('lib/sind/database.ts')
const app = await read('components/sind/sind-app.tsx')
const nextConfig = await read('next.config.mjs')
const capacitorConfig = await read('capacitor.config.ts')
const authScreen = await read('components/sind/auth-screen.tsx')
const settings = await read('components/sind/pages/settings-page.tsx')

new vm.Script(serviceWorker, { filename: 'public/sw.js' })
assert.equal(packageJson.name, 'sind-finance')
assert.equal(packageJson.scripts.build, 'next build')
assert.match(nextConfig, /output:\s*(?:isCapacitorBuild\s*\?\s*'export'\s*:\s*'standalone'|'(standalone|export)')/, 'Next must generate a standalone or static bundle')
assert.match(capacitorConfig, /webDir:\s*'out'/, 'Capacitor must package the static export')
assert.ok(packageJson.dependencies['@capacitor/core'] && packageJson.dependencies['@capacitor/android'])
assert.doesNotMatch(app, /readCloudVault|saveCloudVault|syncRunnerRef|readSyncLink/)
assert.doesNotMatch(authScreen, /CloudRestoreForm|استعادة سحابية/)
assert.doesNotMatch(settings, /CloudSyncCard|onSyncNow|syncLink/)
assert.match(database, /databasePromise = undefined[\s\S]*request\.result\.close\(\)/)
assert.match(app, /navigator\.storage\.persist\(\)/)
assert.match(app, /register\('\/sw\.js', \{ updateViaCache: 'none' \}\)/)
assert.match(serviceWorker, /caches\.match\('\/'\)/)
assert.match(serviceWorker, /url\.pathname\.startsWith\('\/api\/'\)/)
for (const forbidden of ['app/actions/cloud-sync.ts', 'app/api/auth/[...all]/route.ts', 'lib/auth.ts', 'lib/auth-client.ts']) {
  await assert.rejects(access(new URL(`../${forbidden}`, import.meta.url)), `${forbidden} should not ship in standalone mode`)
}
console.log('PASS: project metadata and static Android export configuration')
console.log('PASS: Capacitor Android wrapper dependencies/configuration')
console.log('PASS: no cloud-auth or cloud-sync references in the app UI')
console.log('PASS: local IndexedDB encryption persistence path retained')
console.log('PASS: service-worker JavaScript parses and offline shell fallback is present')
console.log('LIMIT: static source audit only; dependency install, Next export and Android APK build still require SDK/toolchain')
