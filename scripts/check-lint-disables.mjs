import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '*.js', '*.mjs', '*.ts', '*.tsx'], { encoding: 'utf8' })
const bad = files.split('\n').filter(Boolean).flatMap((file) =>
  readFileSync(file, 'utf8').split('\n').flatMap((line, i) =>
    /\/[/*]\s*(?:oxlint|eslint)-disable/.test(line) && !/-disable-next-line\s+[\w/@-]+\s+--\s+\S/.test(line) ? [`${file}:${i + 1}`] : []))

if (bad.length) {
  console.error(`lint 例外要寫成 oxlint-disable-next-line 規則名 -- 原因：\n${bad.join('\n')}`)
  process.exit(1)
}
