import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { bytes, defaultSkill, digest, safePath, validName } from './content.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
if (git('rev-parse', '--show-prefix').trim()) throw new Error('Pack from the collection repository.')

// Use the tracked paths and executable bits. npm drops nested .gitignore files
// from ordinary tarballs, and Windows filesystems can report every file as executable.
const skills = Object.create(null)
const tracked = git('ls-files', '--stage', '-z', '--', 'skills/').split('\0').filter(Boolean)
for (const entry of tracked) {
  const match = /^(100644|100755) [a-f0-9]+ 0\tskills\/([^/]+)\/(.+)$/.exec(entry)
  if (!match) throw new Error('Only regular, conflict-free skill files can be published.')
  const [, mode, name, path] = match
  if (!validName(name) || !safePath(path)) throw new Error(`Invalid skill path ${name}/${path}`)
  const source = `${root}skills/${name}/${path}`
  if (!lstatSync(source).isFile()) throw new Error(`Expected a regular file at ${source}`)
  const data = readFileSync(source)
  const text = data.toString('utf8')
  const file = Buffer.from(text).equals(data) ? { text } : { base64: data.toString('base64') }
  if (mode === '100755') file.executable = true
  skills[name] ??= { files: Object.create(null) }
  skills[name].files[path] = file
}

if (!skills[defaultSkill]) throw new Error('The default skill is missing. Stage skill paths before packing.')
for (const [name, skill] of Object.entries(skills)) {
  const { files } = skill
  const frontmatter = files['SKILL.md']?.text?.split(/^---\s*$/m)[1]
  const policy = files['agents/openai.yaml']?.text
  if (!frontmatter?.split(/\r?\n/).includes(`name: ${name}`)) {
    throw new Error(`The SKILL.md name must match the directory ${name}.`)
  }
  if (!/^policy:\r?\n  allow_implicit_invocation: false\r?$/m.test(policy)) {
    throw new Error(`${name} must require explicit invocation in agents/openai.yaml.`)
  }
  skill.digest = digest(Object.fromEntries(Object.entries(files).map(([path, file]) => [path, bytes(file)])))
}
writeFileSync(new URL('./bundle.json', import.meta.url), JSON.stringify(skills))
