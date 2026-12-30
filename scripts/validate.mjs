#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ICON_LIMIT_BYTES = 256 * 1024
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function readText(root, relative, problems) {
  const file = path.join(root, relative)
  try {
    return fs.readFileSync(file, 'utf8')
  } catch (error) {
    problems.push(`${relative}: cannot be read (${error.message})`)
    return undefined
  }
}

function readJson(root, relative, problems) {
  const text = readText(root, relative, problems)
  if (text === undefined) return undefined
  try {
    return JSON.parse(text)
  } catch (error) {
    problems.push(`${relative}: invalid JSON (${error.message})`)
    return undefined
  }
}

/**
 * Check the bundle's manifest, patch, display resources, and runtime entries.
 * @param {string} root - package directory.
 * @returns {string[]} human-readable problems; an empty array means the bundle passed.
 */
export function validateBundle(root) {
  const problems = []
  const check = (condition, message) => {
    if (!condition) problems.push(message)
  }

  const pkg = readJson(root, 'package.json', problems)
  const packageName = typeof pkg?.name === 'string' ? pkg.name : ''
  if (pkg !== undefined) {
    check(PACKAGE_NAME_PATTERN.test(packageName), 'package.json: name must be a valid package name')
    check(!/^@deepseek(?:$|\/)/i.test(packageName), 'package.json: name must not use the @deepseek scope')
    check(pkg.type === 'module', 'package.json: type must be "module"')
    check(pkg.exports?.['.'] === './index.js', 'package.json: exports["."] must point to ./index.js')
    check(pkg.exports?.['./client'] === './client.js', 'package.json: exports["./client"] must point to ./client.js')
    check(pkg.exports?.['./locale/*.json'] === './locale/*.json', 'package.json: locale export is missing')
    check(pkg.exports?.['./icon'] === './icon.svg', 'package.json: icon export is missing')
    check(pkg.dsh?.bundle?.patch === './cordis.patch.yml', 'package.json: dsh.bundle.patch must point to ./cordis.patch.yml')
    check(pkg.dsh?.client?.platform === 'web', 'package.json: dsh.client.platform must be "web"')
    check(typeof pkg.engines?.dsh === 'string' && pkg.engines.dsh.length > 0, 'package.json: engines.dsh must declare a supported DSH range')

    const files = Array.isArray(pkg.files) ? pkg.files : []
    for (const entry of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg', 'scripts', 'test']) {
      check(files.includes(entry), `package.json: files must include "${entry}"`)
    }
  }

  for (const relative of [
    'index.js',
    'client.js',
    'cordis.patch.yml',
    'src/host/config.js',
    'src/host/cost.js',
    'src/host/cost-fold.js',
    'src/host/cost-projection.js',
    'src/host/greeting.js',
    'src/host/schema.js',
    'src/host/tool.js',
    'src/host/weekly-cost.js',
    'src/host/weekly-remote.js',
    'src/host/week-store.js',
    'src/host/week-time.js',
    'locale/en.json',
    'locale/zh.json',
    'icon.svg',
    'README.md',
  ]) {
    const text = readText(root, relative, problems)
    if (text !== undefined && text.trim() === '') problems.push(`${relative}: must not be empty`)
  }

  const patch = readText(root, 'cordis.patch.yml', problems)
  if (patch !== undefined) {
    check(patch.includes('- insert:'), 'cordis.patch.yml: must insert the plugin row')
    const rowIdMatch = patch.match(/^\s*-\s+id:\s*([^\s#]+)\s*$/m)
    check(rowIdMatch !== null, 'cordis.patch.yml: must declare a plugin row id')
    if (rowIdMatch !== null) {
      const rowNameMatch = patch.match(/^\s*name:\s*['"]?([^'"\s#]+)['"]?\s*$/m)
      check(rowNameMatch !== null, 'cordis.patch.yml: must declare the plugin row name')
      if (rowNameMatch !== null && packageName !== '') {
        check(
          rowNameMatch[1] === packageName,
          `cordis.patch.yml: row name "${rowNameMatch[1]}" must equal package.json name "${packageName}"`,
        )
      }
    }
  }

  const client = readText(root, 'client.js', problems)
  if (client !== undefined) {
    check(client.includes('window.__ModuleLoader__.load({'), 'client.js: must register a module-loader factory')
    if (packageName !== '') {
      const factoryId = new RegExp(`\\bid:\\s*['"]${escapeRegExp(packageName)}['"]`)
      check(factoryId.test(client), `client.js: factory id must be '${packageName}'`)
    }
    check(client.includes("ctx.slots.inject('conversation.composer.dock'"), 'client.js: must inject into conversation.composer.dock')
    check(client.includes("require('react-dom')"), 'client.js: must load the shared react-dom module for its popup')
    check(client.includes('$mount('), 'client.js: must mount its weekly cost Remote contribution')
  }

  for (const locale of ['en', 'zh']) {
    const relative = `locale/${locale}.json`
    const dictionary = readJson(root, relative, problems)
    if (dictionary === undefined) continue
    const meta = dictionary.meta
    check(typeof meta?.title === 'string' && meta.title.trim() !== '', `${relative}: meta.title is required`)
    check(typeof meta?.description === 'string' && meta.description.trim() !== '', `${relative}: meta.description is required`)
    if (meta?.detail !== undefined) {
      check(typeof meta.detail === 'string' && meta.detail.endsWith('.md'), `${relative}: meta.detail must point to a Markdown file`)
      if (typeof meta.detail === 'string') {
        check(fs.existsSync(path.join(root, meta.detail)), `${relative}: declared meta.detail file is missing`)
      }
    }
  }

  const iconPath = path.join(root, 'icon.svg')
  if (fs.existsSync(iconPath)) {
    const icon = fs.readFileSync(iconPath, 'utf8')
    check(fs.statSync(iconPath).size <= ICON_LIMIT_BYTES, `icon.svg: must be at most ${ICON_LIMIT_BYTES} bytes`)
    check(icon.includes('width="36"') && icon.includes('height="36"') && icon.includes('viewBox="0 0 36 36"'), 'icon.svg: expected a 36x36 icon')
    check(!/<(script|style|image|foreignObject|text)\b/i.test(icon), 'icon.svg: scripts, styles, images, foreignObject, and text elements are not allowed')
    check(!/\son[a-z]+\s*=/i.test(icon), 'icon.svg: event handler attributes are not allowed')
  }

  return problems
}

const invokedDirectly = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (invokedDirectly) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const problems = validateBundle(root)
  if (problems.length > 0) {
    console.error('Bundle validation failed:')
    for (const problem of problems) console.error(`  - ${problem}`)
    process.exit(1)
  }
  console.log('Bundle validation passed.')
}
