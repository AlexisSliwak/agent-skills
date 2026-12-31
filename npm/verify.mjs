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
import { digest, receipt } from './content.mjs'

const repo = fileURLToPath(new URL('../', import.meta.url))
const sandbox = mkdtempSync(join(tmpdir(), 'skill release '))
after(() => rmSync(sandbox, { recursive: true, force: true }))
const pkg = JSON.parse(readFileSync(join(repo, 'package.json')))
const npm = process.env.npm_execpath
const npx = join(dirname(npm), 'npx-cli.js')
const read = file => readFileSync(file, 'utf8')
const write = (file, data) => writeFileSync(file, JSON.stringify(data))
const gameSkill = 'create-game-journey-app'
const source = join(repo, 'skills', gameSkill)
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
  [npx, '--offline', '--yes', '--package', tarball, 'agent-skills', ...args], options)
const cli = join(repo, 'npm', 'cli.mjs')

function profile() {
  const dir = mkdtempSync(join(sandbox, 'profile '))
  const target = join(dir, gameSkill)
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
  assert.match(npxRun('list'), new RegExp(gameSkill))
  assert.match(npxRun('status', gameSkill), /installed none/)
  assert.equal(existsSync(skills), false)
  assert.match(npxRun('install', gameSkill), /Installed/)
  const target = join(skills, gameSkill)
  assert.deepEqual(readdirSync(skills), [gameSkill])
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
  assert.match(npxRun('update', gameSkill), /is current/)
  assert.equal(statSync(join(target, receipt)).mtimeMs, before)
  assert.equal(existsSync(join(sandbox, 'package.json')), false)
  assert.match(npxRun('uninstall', gameSkill), /Removed/)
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
  assert.match(invoke([], f), /other-skill/)
  assert.ok(!existsSync(target))
  for (const cmd of ['install', 'status', 'update', 'uninstall']) {
    assert.match(invoke([cmd], { ...f, success: false }), /Choose a skill/)
  }
  invoke(['install', gameSkill], f)
  invoke(['uninstall', gameSkill], f)
  assert.equal(read(join(other, 'SKILL.md')), example['SKILL.md'])
  invoke(['uninstall', 'other-skill'], f)
  assert.deepEqual(readdirSync(dir), [])
})

test('a collection with one unrelated skill supports shorthand without the game skill', () => {
  const { dir, invoke } = profile()
  const f = fixture()
  const text = 'A standalone skill'
  f.data.sample = { files: { 'SKILL.md': { text } }, digest: digest({ 'SKILL.md': text }) }
  for (const name of Object.keys(f.data)) if (name !== 'sample') delete f.data[name]
  f.save()
  assert.match(invoke([], f), /Installed sample/)
  assert.deepEqual(readdirSync(dir), ['sample'])
  assert.match(invoke(['update'], f), /is current/)
  invoke(['uninstall'], f)
  assert.deepEqual(readdirSync(dir), [])
})

test('migrate the former npm release in place without accepting other owners or local changes', () => {
  const { target, invoke } = profile()
  invoke(['install', gameSkill])
  const path = join(target, receipt)
  const previous = { ...JSON.parse(read(path)), package: gameSkill, version: '0.1.0' }
  for (const invalid of [{ package: 'elsewhere' }, { skill: 'elsewhere' }, { version: '9.0.0' }]) {
    write(path, { ...previous, ...invalid })
    assert.match(invoke(['update', gameSkill], { success: false }), /Invalid installation record/)
  }
  write(path, previous)
  const extra = join(target, 'my-notes.txt')
  writeFileSync(extra, 'preserve this')
  assert.match(invoke(['update', gameSkill], { success: false }), /Local changes/)
  assert.equal(read(extra), 'preserve this')
  rmSync(extra)
  assert.match(invoke(['status', gameSkill]), /installed 0\.1\.0/)
  assert.deepEqual(JSON.parse(read(path)), previous)
  assert.match(invoke(['update', gameSkill]), /Updated/)
  assert.deepEqual(JSON.parse(read(path)), { ...previous, package: pkg.name, version: pkg.version })
  assert.match(invoke(['update', gameSkill]), /is current/)
})

test('a newer release replaces stale files, does not downgrade, and refuses corrupted downloads', () => {
  const { dir, target, invoke } = profile()
  const f = fixture()
  f.version('0.0.0')
  const old = { 'SKILL.md': 'Old', 'retired.txt': 'No longer used' }
  f.data[gameSkill] = {
    files: Object.fromEntries(Object.entries(old).map(([path, text]) => [path, { text }])),
    digest: digest(old),
  }
  f.save()
  invoke(['install', gameSkill], f)
  assert.match(invoke(['update', gameSkill]), /Updated/)
  assert.equal(existsSync(join(target, 'retired.txt')), false)
  assert.equal(read(join(target, 'SKILL.md')), read(join(source, 'SKILL.md')))
  assert.match(invoke(['update', gameSkill], { ...f, success: false }), /newer/)
  f.version('100.0.0')
  f.data[gameSkill].files['SKILL.md'].text = 'corrupted'
  f.save()
  assert.match(invoke(['update', gameSkill], { ...f, success: false }), /Incomplete/)
  assert.equal(read(join(target, 'SKILL.md')), read(join(source, 'SKILL.md')))
  assert.deepEqual(readdirSync(dir), [gameSkill])
})

test('rejects local edits, unmanaged copies, missing files, links and interrupted operations', () => {
  const { dir, target, invoke } = profile()
  const fail = { success: false }
  assert.match(invoke(['update', gameSkill], fail), /Missing installation/)
  for (const args of [['wrong'], ['install', '../sibling'], ['install', 'constructor'], ['--bad']]) {
    invoke(args, fail)
  }
  assert.deepEqual(readdirSync(dir), [])
  mkdirSync(target)
  const note = join(target, 'note')
  writeFileSync(note, 'mine')
  assert.match(invoke(['install', gameSkill], fail), /Unrecognized/)
  mkdirSync(join(target, '.git'))
  assert.match(invoke(['install', gameSkill], fail), /Git checkout/)
  assert.equal(read(note), 'mine')
  const local = join(dir, 'my-copy')
  renameSync(target, local)
  symlinkSync(local, target, 'junction')
  assert.match(invoke(['install', gameSkill], fail), /real skill folder/)
  rmSync(target)
  invoke(['install', gameSkill])
  const work = join(dir, `.${gameSkill}.npx-work`)
  mkdirSync(work)
  assert.match(invoke(['uninstall', gameSkill], fail), /interrupted/)
  assert.ok(existsSync(work))
  rmSync(work, { recursive: true })
  const skill = join(target, 'SKILL.md')
  writeFileSync(skill, 'hand written')
  for (const command of ['install', 'update', 'uninstall']) {
    assert.match(invoke([command, gameSkill], fail), /Local changes/)
    assert.equal(read(skill), 'hand written')
  }
  rmSync(skill)
  assert.match(invoke(['update', gameSkill], fail), /Local changes/)
  assert.equal(read(join(local, 'note')), 'mine')
})

test('honors CODEX_HOME and an existing legacy location, refusing ambiguous destinations', () => {
  const { dir, invoke } = profile()
  const home = join(dir, 'user')
  const env = { HOME: home, USERPROFILE: home, CODEX_HOME: join(dir, 'custom home') }
  const auto = { explicit: false, env }
  invoke(['install', gameSkill], auto)
  const custom = join(env.CODEX_HOME, 'skills', gameSkill)
  assert.ok(existsSync(join(custom, receipt)))
  const standard = join(home, '.agents', 'skills', gameSkill)
  const legacy = join(home, '.codex', 'skills', gameSkill)
  mkdirSync(dirname(legacy), { recursive: true })
  renameSync(custom, legacy)
  delete env.CODEX_HOME
  assert.match(invoke(['install', gameSkill], auto), /is current/)
  mkdirSync(standard, { recursive: true })
  assert.match(invoke(['update', gameSkill], { ...auto, success: false }), /Multiple installations/)
  assert.match(invoke(['status', gameSkill, '--skills-dir', dirname(legacy)], auto), /installed \d+/)
  invoke(['install', gameSkill, '--skills-dir', 'relative'], { ...auto, success: false })
})

if (process.platform === 'win32') test('a temporary Windows lock is retried before replacing the skill', () => {
  const { dir, invoke } = profile()
  const fault = join(dir, 'one-lock.cjs')
  writeFileSync(fault, `
    const fs = require('node:fs')
    const rename = fs.renameSync
    fs.renameSync = () => {
      fs.renameSync = rename
      require('node:module').syncBuiltinESMExports()
      throw Object.assign(Error('brief lock'), { code: 'EPERM' })
    }
    require('node:module').syncBuiltinESMExports()
  `)
  assert.match(invoke(['install', gameSkill], { before: ['--require', fault] }), /Installed/)
  assert.match(invoke(['status', gameSkill]), /installed \d+/)
})

test('a failed final rename restores the previous installation', () => {
  const { dir, target, invoke } = profile()
  invoke(['install', gameSkill])
  const before = read(join(target, receipt))
  const f = fixture()
  f.version('100.0.0')
  const fault = join(dir, 'simulate-error.cjs')
  writeFileSync(fault, `
    const fs = require('node:fs')
    const rename = fs.renameSync
    fs.renameSync = (from, to) => {
      if (require('node:path').basename(from) === 'next') {
        throw Object.assign(Error('rename failed'), { code: 'EPERM' })
      }
      rename(from, to)
    }
    require('node:module').syncBuiltinESMExports()
  `)
  assert.match(invoke(['update', gameSkill], { ...f, before: ['--require', fault], success: false }), /rename failed/)
  assert.equal(read(join(target, receipt)), before)
  assert.match(invoke(['update', gameSkill]), /is current/)
})
