import { createHash } from 'node:crypto'

export const defaultSkill = 'create-game-journey-app'
export const receipt = '.npx-skill.json'

export function validName(name) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) && name.length <= 64
}

export function safePath(path) {
  return path.split('/').every(part =>
    part && !['.', '..', '.git', receipt].includes(part.toLowerCase()) &&
    !/[\\:\0]/.test(part) && !/[ .]$/.test(part))
}

export function bytes(file) {
  return typeof file.text === 'string' ? Buffer.from(file.text) : Buffer.from(file.base64, 'base64')
}

// Hash file names and contents in a stable order across Windows and Unix.
export function digest(files) {
  const hash = data => createHash('sha256').update(data).digest('hex')
  const entries = Object.keys(files).sort().map(path => [path, hash(files[path])])
  return hash(JSON.stringify(entries))
}
