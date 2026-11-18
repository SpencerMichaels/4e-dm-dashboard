import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { atomicWriteJson } from './file-io'

const dir = mkdtempSync(join(tmpdir(), 'file-io-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('atomicWriteJson', () => {
  it('keeps the last of overlapping writes to one file, and leaves no temporary file', async () => {
    const path = join(dir, 'entity.json')
    // Quick saves of one entity (a challenge counter clicked eight times) overlap in main.
    await Promise.all(Array.from({ length: 8 }, (_, i) => atomicWriteJson(path, { count: i + 1 })))
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ count: 8 })
    expect(readdirSync(dir)).toEqual(['entity.json'])
  })
})
