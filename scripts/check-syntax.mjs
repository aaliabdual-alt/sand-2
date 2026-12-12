import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const ts = require('typescript')

const ignored = new Set(['node_modules', '.next', 'out', 'android', '.git'])
const files = []
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && ignored.has(entry.name)) continue
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) await walk(fullPath)
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(fullPath)
  }
}
await walk('.')
const errors = []
for (const file of files) {
  const sourceText = await readFile(file, 'utf8')
  const source = ts.createSourceFile(file, sourceText, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  for (const diagnostic of source.parseDiagnostics) {
    const line = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1
    errors.push(`${file}:${line} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`)
  }
}
if (errors.length) {
  console.error(errors.join('\n'))
  process.exitCode = 1
} else {
  console.log(`PASS: parsed ${files.length} TypeScript/TSX files with no syntax errors`)
}
