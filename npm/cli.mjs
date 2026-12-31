#!/usr/bin/env node
import {
  lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { bytes, digest, receipt, safePath, validName } from './content.mjs'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const run = `npx ${pkg.name}@latest`
const formerPackage = 'create-game-journey-app'
// The standalone, unmodified 219-file release before npm support.
const legacyDigest = '4b07b4db68f3486912b103392eca15c20f011f2fe77976a25532e57fba3e6a38'
const info = path => lstatSync(path, { throwIfNoEntry: false })

function destination(name, explicit) {
  if (explicit !== undefined) {
    if (!isAbsolute(explicit)) throw new Error('Specify an absolute parent directory for --skills-dir.')
    return resolve(explicit, name)
  }
  const codexHome = process.env.CODEX_HOME
  if (codexHome && !isAbsolute(codexHome)) throw new Error('CODEX_HOME must be an absolute path.')
  const agents = join(homedir(), '.agents', 'skills', name)
  const codex = join(codexHome || join(homedir(), '.codex'), 'skills', name)
  const existing = [...new Set([agents, codex])].filter(info)
  if (existing.length > 1) {
    throw new Error(`Multiple installations found. Select one with --skills-dir.\n${existing.join('\n')}`)
  }
  return existing[0] ?? (codexHome ? codex : agents)
}

function fingerprint(folder) {
  const files = Object.create(null)
  function walk(relative) {
    const entries = readdirSync(join(folder, relative), { withFileTypes: true })
    if (relative && !entries.length) throw new Error(`Unexpected empty folder ${relative}. Keep a copy of your edits.`)
    for (const entry of entries) {
      const path = relative ? `${relative}/${entry.name}` : entry.name
      if (path === receipt && entry.isFile()) continue
      if (!safePath(path) || entry.isSymbolicLink()) throw new Error(`Refusing a link or reserved file at ${path}.`)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile()) files[path] = readFileSync(join(folder, path))
      else throw new Error(`Unexpected file type at ${path}.`)
    }
  }
  walk('')
  return digest(files)
}

function inspect(folder, name) {
  const stat = info(folder)
  if (!stat) return null
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Expected a real skill folder at ${folder}.`)
  if (info(join(folder, '.git'))) throw new Error(`Git checkout at ${folder}. Keep source checkouts outside installed skills.`)
  const marker = join(folder, receipt)
  const hash = fingerprint(folder)
  if (!info(marker) && name === formerPackage && hash === legacyDigest) {
    return { version: 'legacy', digest: hash }
  }
  const guidance = `Move ${folder} outside the skills directory before reinstalling. Your files were left in place.`
  if (!info(marker)) throw new Error(`Unrecognized installation. ${guidance}`)
  let record
  try {
    record = JSON.parse(readFileSync(marker, 'utf8'))
  } catch {
    throw new Error(`Unreadable installation record. ${guidance}`)
  }
  // Only this skill shipped under the old package name.
  const predecessor = name === formerPackage && record?.package === formerPackage && record.version === '0.1.0'
  if ((!predecessor && record?.package !== pkg.name) || record.skill !== name ||
      typeof record.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(record.version)) {
    throw new Error(`Invalid installation record. ${guidance}`)
  }
  if (record.digest !== hash) throw new Error(`Local changes detected. ${guidance}`)
  return { version: record.version, digest: hash }
}

function extract(next, name, bundle) {
  mkdirSync(next)
  for (const [path, file] of Object.entries(bundle.files)) {
    if (!safePath(path)) throw new Error(`Invalid package path ${path}.`)
    const target = join(next, path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes(file), { flag: 'wx', mode: file.executable ? 0o755 : 0o644 })
  }
  if (fingerprint(next) !== bundle.digest) throw new Error('Incomplete skill package. Download it again.')
  const record = { package: pkg.name, skill: name, version: pkg.version, digest: bundle.digest }
  writeFileSync(join(next, receipt), JSON.stringify(record) + '\n', { flag: 'wx' })
}

// Windows can briefly lock a directory just after its files have been written.
function moveDirectory(from, to) {
  for (let attempt = 0; ; attempt++) {
    if (info(to)) throw new Error(`Destination already exists at ${to}.`)
    try {
      return renameSync(from, to)
    } catch (error) {
      if (process.platform !== 'win32' || !['EPERM', 'EBUSY'].includes(error.code) || attempt >= 5) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * 2 ** attempt)
    }
  }
}

// Stage on the same filesystem. Check the displaced directory before it can be removed.
function change(target, name, previous, bundle) {
  const parent = dirname(target)
  const work = join(parent, `.${name}.npx-work`)
  const next = join(work, 'next')
  const old = join(work, 'previous')
  mkdirSync(parent, { recursive: true })
  try {
    mkdirSync(work)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    throw new Error(`Another or interrupted operation exists. Check ${work} before retrying.`)
  }
  let saved = false
  let complete = false
  try {
    if (bundle) extract(next, name, bundle)
    if (previous) {
      moveDirectory(target, old)
      saved = true
      const moved = inspect(old, name)
      if (moved?.digest !== previous.digest || moved.version !== previous.version) {
        throw new Error('The installation changed during the operation. Retry after reviewing it.')
      }
    }
    if (info(target)) throw new Error(`Another installation appeared at ${target}.`)
    if (bundle) moveDirectory(next, target)
    complete = true
  } finally {
    if (saved && !complete) {
      if (info(target)) throw new Error(`The original is preserved at ${old}. Review both copies.`)
      moveDirectory(old, target)
    }
    rmSync(work, { recursive: true, maxRetries: 5 })
  }
}

function main() {
  const { values, positionals } = parseArgs({
    options: {
      'skills-dir': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
    allowPositionals: true,
  })
  if (values.version) return console.log(pkg.version)
  if (values.help) return console.log(`${run} [install|update|status|uninstall] [skill] [--skills-dir PATH]
${run} list

With one bundled skill, its name is optional. With several, run list and choose a skill.
Use --skills-dir with an absolute parent directory. Status checks local files against this release.
Installation never runs a skill. Select it explicitly in Codex.`)

  const skills = JSON.parse(readFileSync(new URL('./bundle.json', import.meta.url)))
  const names = Object.keys(skills).sort()
  const [command = names.length === 1 ? 'install' : 'list', name] = positionals
  if (command === 'list' && positionals.length <= 1) return console.log(names.join('\n'))
  if (!['install', 'update', 'status', 'uninstall'].includes(command) || positionals.length > 2) {
    throw new Error(`Unknown command or extra arguments. See ${run} --help.`)
  }
  if (!name && names.length !== 1) throw new Error(`Choose a skill. Run ${run} list.`)
  manage(command, name ?? names[0], skills, values['skills-dir'])
}

function manage(command, name, skills, explicit) {
  if (!validName(name) || !Object.hasOwn(skills, name)) throw new Error(`Unknown skill. Run ${run} list.`)
  const target = destination(name, explicit)
  const current = inspect(target, name)
  const bundle = skills[name]
  if (command === 'status') {
    return console.log(`${name} · installed ${current?.version ?? 'none'} · package ${pkg.version}\n${target}`)
  }
  if (!current && command === 'update') throw new Error(`Missing installation. Run ${run} install ${name}.`)
  if (command === 'uninstall') {
    if (!current) return console.log(`${name} is already absent from ${target}.`)
    if (current.version === 'legacy') throw new Error('This copy predates npm. Only managed copies can be removed.')
    change(target, name, current, null)
    return console.log(`Removed ${name} from ${target}.`)
  }
  if (current && current.version !== 'legacy') {
    if (current.version.localeCompare(pkg.version, 'en', { numeric: true }) > 0) {
      throw new Error(`Installed version ${current.version} is newer. Run ${run} update ${name}.`)
    }
    if (current.version === pkg.version) {
      if (current.digest !== bundle.digest) throw new Error('Installed and bundled files differ at the same version.')
      return console.log(`${name} ${pkg.version} is current at ${target}.`)
    }
  }
  change(target, name, current, bundle)
  console.log(`${current ? 'Updated' : 'Installed'} ${name} ${pkg.version} at ${target}.\nInvoke explicitly with $${name} in Codex.`)
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
