import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pathCandidates, systemWhere, systemWhereSync } from '../../src/main/win-path'

const CWD = 'C:\\work'

describe('pathCandidates', () => {
  it('lists the current folder first, then PATH in order; in a folder the name itself, then each PATHEXT extension in order', () => {
    expect(pathCandidates('claude', { PATH: 'C:\\a;C:\\b', PATHEXT: '.EXE;.CMD' }, CWD)).toEqual([
      'C:\\work\\claude', 'C:\\work\\claude.exe', 'C:\\work\\claude.cmd',
      'C:\\a\\claude', 'C:\\a\\claude.exe', 'C:\\a\\claude.cmd',
      'C:\\b\\claude', 'C:\\b\\claude.exe', 'C:\\b\\claude.cmd'
    ])
  })

  it('a name with an extension is checked as it is, and with PATHEXT after it', () => {
    expect(pathCandidates('pwsh.exe', { PATH: '', PATHEXT: '.EXE' }, CWD)).toEqual(['C:\\work\\pwsh.exe', 'C:\\work\\pwsh.exe.exe'])
  })

  it('reads a PATH entry in quotes without them, a relative one from the current folder, and skips empty ones', () => {
    expect(pathCandidates('claude', { PATH: ';"C:\\with space";;tools;', PATHEXT: '.EXE' }, CWD)).toEqual([
      'C:\\work\\claude', 'C:\\work\\claude.exe',
      'C:\\with space\\claude', 'C:\\with space\\claude.exe',
      'C:\\work\\tools\\claude', 'C:\\work\\tools\\claude.exe'
    ])
  })

  it('checks a folder named twice once, whatever its case and trailing slash', () => {
    expect(pathCandidates('claude', { PATH: 'C:\\a;c:\\A\\;C:\\work', PATHEXT: '.EXE' }, CWD)).toEqual([
      'C:\\work\\claude', 'C:\\work\\claude.exe', 'C:\\a\\claude', 'C:\\a\\claude.exe'
    ])
  })

  it('without PATHEXT, tries .COM, .EXE, .BAT and .CMD; without PATH, only the current folder', () => {
    expect(pathCandidates('claude', {}, CWD)).toEqual(['C:\\work\\claude', 'C:\\work\\claude.com', 'C:\\work\\claude.exe', 'C:\\work\\claude.bat', 'C:\\work\\claude.cmd'])
  })
})

// where.exe printed a path outside the console's code page unreadable: a Claude Code under a Cyrillic user name was not found
describe.runIf(process.platform === 'win32')('systemWhere on this machine', () => {
  const saved = { PATH: process.env.PATH, PATHEXT: process.env.PATHEXT }
  let dir = ''

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'Пользователь-'))
    writeFileSync(join(dir, 'claude.exe'), '')
    writeFileSync(join(dir, 'claude.cmd'), '')
    process.env.PATH = dir
    process.env.PATHEXT = '.EXE;.CMD'
  })

  afterEach(() => {
    process.env.PATH = saved.PATH
    process.env.PATHEXT = saved.PATHEXT
    rmSync(dir, { recursive: true, force: true })
  })

  it('finds the files in a folder with Cyrillic letters, their paths as they are', async () => {
    const expected = [join(dir, 'claude.exe'), join(dir, 'claude.cmd')]
    expect(await systemWhere('claude')).toEqual(expected)
    expect(systemWhereSync('claude')).toEqual(expected)
  })

  it('finds nothing for a name that is not there', async () => {
    expect(await systemWhere('no-such-program')).toEqual([])
    expect(systemWhereSync('no-such-program')).toEqual([])
  })
})
