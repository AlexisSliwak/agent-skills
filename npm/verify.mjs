import { strict as assert } from 'node:assert'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync,
  rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { defaultSkill, digest, receipt } from './content.mjs'

const repo = fileURLToPath(new URL('../', import.meta.url))
const sandbox = mkdtempSync(join(tmpdir(), 'skill release '))
after(() => rmSync(sandbox, { recursive: true, force: true }))
const pkg = JSON.parse(readFileSync(join(repo, 'package.json')))
const npm = process.env.npm_execpath
const npx = join(dirname(npm), 'npx-cli.js')
const read = file => readFileSync(file, 'utf8')
const write = (file, data) => writeFileSync(file, JSON.stringify(data))
const source = join(repo, 'skills', defaultSkill)
const options = {
  cwd: sandbox,
  encoding: 'utf8',
  env: {
    ...process.env,
    HOME: sandbox,
    USERPROFILE: sandbox,
    CODEX_HOME: '',
    npm_config_cache: join(sandbox, 'cache'),
    npm_config_userconfig: join(sandbox, 'empty-npmrc'),
    npm_config_registry: 'http://127.0.0.1:1/',
    npm_config_offline: 'true',
    npm_config_update_notifier: 'false',
  },
}
const [pack] = JSON.parse(execFileSync(process.execPath, [
  npm, 'pack', '--json', '--pack-destination', sandbox,
], { ...options, cwd: repo }))
const tarball = join(sandbox, pack.filename)
const npxRun = (...args) => execFileSync(process.execPath,
  [npx, '--offline', '--yes', '--package', tarball, pkg.name, ...args], options)
const cli = join(repo, 'npm', 'cli.mjs')

function profile() {
  const dir = mkdtempSync(join(sandbox, 'profile '))
  const target = join(dir, defaultSkill)
  function invoke(args, { entry = cli, before = [], success = true, env, explicit = true } = {}) {
    const flags = explicit ? ['--skills-dir', dir] : []
    const result = spawnSync(process.execPath, [...before, entry, ...args, ...flags], {
      ...options,
      env: { ...options.env, ...env },
    })
    assert.equal(result.status, success ? 0 : 1, result.stderr + result.stdout)
    return success ? result.stdout : result.stderr
  }
  return { dir, target, invoke }
}

function fixture() {
  const dir = mkdtempSync(join(sandbox, 'test package '))
  mkdirSync(join(dir, 'npm'))
  for (const name of ['cli.mjs', 'content.mjs', 'bundle.json']) {
    cpSync(join(repo, 'npm', name), join(dir, 'npm', name))
  }
  write(join(dir, 'package.json'), pkg)
  const path = join(dir, 'npm', 'bundle.json')
  const data = JSON.parse(read(path))
  return {
    entry: join(dir, 'npm', 'cli.mjs'),
    data,
    save: () => write(path, data),
    version: version => write(join(dir, 'package.json'), { ...pkg, version }),
  }
}

test('real offline npx installs the selected skill, including binary and hidden starter files', () => {
  assert.deepEqual(pack.files.map(f => f.path).sort(), [
    'README.md', 'npm/bundle.json', 'npm/cli.mjs', 'npm/content.mjs', 'package.json',
  ])
  const skills = join(sandbox, '.agents', 'skills')
  assert.match(npxRun('list'), new RegExp(defaultSkill))
  assert.match(npxRun('status'), /installed none/)
  assert.equal(existsSync(skills), false)
  assert.match(npxRun(), /Installed/)
  const target = join(skills, defaultSkill)
  assert.deepEqual(readdirSync(skills), [defaultSkill])
  const tracked = execFileSync('git', ['ls-files', '-z', '--', '.'], { cwd: source, encoding: 'utf8' })
    .split('\0').filter(Boolean).sort()
  const installed = readdirSync(target, { recursive: true })
    .filter(name => statSync(join(target, name)).isFile() && name !== receipt)
    .map(name => name.replaceAll('\\', '/')).sort()
  assert.deepEqual(installed, tracked)
  for (const file of tracked) assert.deepEqual(readFileSync(join(target, file)), readFileSync(join(source, file)), file)
  assert.match(read(join(target, 'agents/openai.yaml')), /^policy:\r?\n  allow_implicit_invocation: false\r?$/m)
  if (process.platform !== 'win32') assert.ok(statSync(join(target, 'scripts/create_project.py')).mode & 0o100)
  const before = statSync(join(target, receipt)).mtimeMs
  assert.match(npxRun('update'), /is current/)
  assert.equal(statSync(join(target, receipt)).mtimeMs, before)
  assert.equal(existsSync(join(sandbox, 'package.json')), false)
  assert.match(npxRun('uninstall'), /Removed/)
  assert.equal(existsSync(target), false)
})

test('a release can add another skill without installing, updating or removing its neighbors', () => {
  const { dir, target, invoke } = profile()
  const f = fixture()
  const example = { 'SKILL.md': 'A second skill', 'agents/openai.yaml': 'policy:\n  allow_implicit_invocation: false\n' }
  f.data['other-skill'] = {
    files: Object.fromEntries(Object.entries(example).map(([path, text]) => [path, { text }])),
    digest: digest(example),
  }
  f.save()
  const other = join(dir, 'other-skill')
  assert.match(invoke(['list'], f), /other-skill/)
  invoke(['install', 'other-skill'], f)
  assert.ok(!existsSync(target))
  invoke([], f)
  invoke(['uninstall'], f)
  assert.equal(read(join(other, 'SKILL.md')), example['SKILL.md'])
  invoke(['uninstall', 'other-skill'], f)
  assert.deepEqual(readdirSync(dir), [])
})

test('a newer release replaces stale files, does not downgrade, and refuses corrupted downloads', () => {
  const { dir, target, invoke } = profile()
  const f = fixture()
  f.version('0.0.0')
  const old = { 'SKILL.md': 'Old', 'retired.txt': 'No longer used' }
  f.data[defaultSkill] = {
    files: Object.fromEntries(Object.entries(old).map(([path, text]) => [path, { text }])),
    digest: digest(old),
  }
  f.save()
  invoke([], f)
  assert.match(invoke(['update']), /Updated/)
  assert.equal(existsSync(join(target, 'retired.txt')), false)
  assert.equal(read(join(target, 'SKILL.md')), read(join(source, 'SKILL.md')))
  assert.match(invoke(['update'], { ...f, success: false }), /newer/)
  f.version('100.0.0')
  f.data[defaultSkill].files['SKILL.md'].text = 'corrupted'
  f.save()
  assert.match(invoke(['update'], { ...f, success: false }), /Incomplete/)
  assert.equal(read(join(target, 'SKILL.md')), read(join(source, 'SKILL.md')))
  assert.deepEqual(readdirSync(dir), [defaultSkill])
})

test('rejects local edits, unmanaged copies, missing files, links and interrupted operations', () => {
  const { dir, target, invoke } = profile()
  const fail = { success: false }
  assert.match(invoke(['update'], fail), /Missing installation/)
  for (const args of [['wrong'], ['install', '../sibling'], ['install', 'constructor'], ['--bad']]) {
    invoke(args, fail)
  }
  assert.deepEqual(readdirSync(dir), [])
  mkdirSync(target)
  const note = join(target, 'note')
  writeFileSync(note, 'mine')
  assert.match(invoke([], fail), /Unrecognized/)
  mkdirSync(join(target, '.git'))
  assert.match(invoke([], fail), /Git checkout/)
  assert.equal(read(note), 'mine')
  const local = join(dir, 'my-copy')
  renameSync(target, local)
  symlinkSync(local, target, 'junction')
  assert.match(invoke([], fail), /real skill folder/)
  rmSync(target)
  invoke([])
  const work = join(dir, `.${defaultSkill}.npx-work`)
  mkdirSync(work)
  assert.match(invoke(['uninstall'], fail), /interrupted/)
  assert.ok(existsSync(work))
  rmSync(work, { recursive: true })
  const skill = join(target, 'SKILL.md')
  writeFileSync(skill, 'hand written')
  for (const command of ['install', 'update', 'uninstall']) {
    assert.match(invoke([command], fail), /Local changes/)
    assert.equal(read(skill), 'hand written')
  }
  rmSync(skill)
  assert.match(invoke(['update'], fail), /Local changes/)
  assert.equal(read(join(local, 'note')), 'mine')
})

test('honors CODEX_HOME and an existing legacy location, refusing ambiguous destinations', () => {
  const { dir, invoke } = profile()
  const home = join(dir, 'user')
  const env = { HOME: home, USERPROFILE: home, CODEX_HOME: join(dir, 'custom home') }
  const auto = { explicit: false, env }
  invoke([], auto)
  const custom = join(env.CODEX_HOME, 'skills', defaultSkill)
  assert.ok(existsSync(join(custom, receipt)))
  const standard = join(home, '.agents', 'skills', defaultSkill)
  const legacy = join(home, '.codex', 'skills', defaultSkill)
  mkdirSync(dirname(legacy), { recursive: true })
  renameSync(custom, legacy)
  delete env.CODEX_HOME
  assert.match(invoke([], auto), /is current/)
  mkdirSync(standard, { recursive: true })
  assert.match(invoke(['update'], { ...auto, success: false }), /Multiple installations/)
  assert.match(invoke(['status', '--skills-dir', dirname(legacy)], auto), /installed \d+/)
  invoke(['--skills-dir', 'relative'], { ...auto, success: false })
})

test('a failed final rename restores the previous installation', () => {
  const { dir, target, invoke } = profile()
  invoke([])
  const before = read(join(target, receipt))
  const f = fixture()
  f.version('100.0.0')
  const fault = join(dir, 'simulate-error.cjs')
  writeFileSync(fault, `
    const fs = require('node:fs')
    const rename = fs.renameSync
    fs.renameSync = (from, to) => {
      if (require('node:path').basename(from) === 'next') throw Error('rename failed')
      rename(from, to)
    }
    require('node:module').syncBuiltinESMExports()
  `)
  assert.match(invoke(['update'], { ...f, before: ['--require', fault], success: false }), /rename failed/)
  assert.equal(read(join(target, receipt)), before)
  assert.match(invoke(['update']), /is current/)
})
