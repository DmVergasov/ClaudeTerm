import { lstatSync, statSync } from 'node:fs'
import { lstat, stat } from 'node:fs/promises'
import { win32 } from 'node:path'
import { pathKey } from './path-key'

const DEFAULT_PATHEXT = '.COM;.EXE;.BAT;.CMD'

/**
 * The paths where.exe checks for a name, in its order: the current folder, then PATH in order, a relative entry taken
 * from the current folder; an entry in quotes is read without them, as cmd.exe reads it, and a folder named again is
 * skipped. In each folder: the name itself, then the name with each PATHEXT extension in order. They are checked here
 * instead of starting where.exe: it prints its paths in the console's code page, and a path outside it (a Cyrillic
 * user name under code page 866) comes back unreadable.
 */
export function pathCandidates(name: string, env: NodeJS.ProcessEnv, cwd: string): string[] {
  // lower case, as file names carry them: Windows matches either, and the path reads as where.exe prints it
  const exts = (env.PATHEXT ?? DEFAULT_PATHEXT).split(';').map((e) => e.trim().toLowerCase()).filter((e) => e !== '')
  const entries = (env.PATH ?? '').split(';').map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter((d) => d !== '')
  const folders = [cwd, ...entries.map((d) => win32.resolve(cwd, d))]
  const paths: string[] = []
  const seen = new Set<string>()
  for (const folder of folders) {
    // a folder named twice is searched once, as where.exe searches it
    const key = pathKey(folder, win32)
    if (seen.has(key)) continue
    seen.add(key)
    for (const file of [name, ...exts.map((e) => name + e)]) paths.push(win32.join(folder, file))
  }
  return paths
}

/**
 * The files on this process's PATH for a name, as where.exe lists them. The checks run off the main thread: a PATH
 * folder on a slow network share holds the answer, not the app.
 */
export async function systemWhere(name: string): Promise<string[]> {
  const paths = pathCandidates(name, process.env, process.cwd())
  const found = await Promise.all(paths.map(isFile))
  return paths.filter((_, i) => found[i])
}

/** systemWhere for a caller that cannot wait: it blocks until every check is done */
export function systemWhereSync(name: string): string[] {
  return pathCandidates(name, process.env, process.cwd()).filter(isFileSync)
}

/*
 * An app alias (a Store app's exe in WindowsApps, such as pwsh.exe) cannot be opened, so stat fails with EACCES; Node
 * reads it as a symbolic link. where.exe lists it, and it starts.
 */
async function isFile(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isFile()
  } catch (e) {
    return isAccessDenied(e) && (await lstat(p).then((s) => s.isSymbolicLink(), () => false))
  }
}

function isFileSync(p: string): boolean {
  try {
    return statSync(p).isFile()
  } catch (e) {
    try {
      return isAccessDenied(e) && lstatSync(p).isSymbolicLink()
    } catch {
      return false
    }
  }
}

const isAccessDenied = (e: unknown): boolean => (e as NodeJS.ErrnoException).code === 'EACCES'
