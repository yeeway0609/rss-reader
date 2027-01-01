import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'rss-reader-test-'))
process.env.DATA_DIR = dir
process.env.BACKUP_DIR = join(dir, 'backups')
process.env.RSSHUB_BASE = ''

afterAll(() => rmSync(dir, { recursive: true, force: true }))
