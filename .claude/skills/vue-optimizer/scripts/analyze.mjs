#!/usr/bin/env node
// Static structure report for the Vue client: sizes, reactivity usage, risky
// patterns and functions duplicated across components. Heuristic by design:
// it reads files as text (no compiler), so treat its output as leads to verify.
//
// Usage: node .claude/skills/vue-optimizer/scripts/analyze.mjs [client/src] [--json]

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const root = args.find((a) => !a.startsWith('--')) || 'client/src'

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (name === 'node_modules' || name.startsWith('.')) return []
    return statSync(p).isDirectory() ? walk(p) : /\.(vue|js)$/.test(name) ? [p] : []
  })

// Returns the content of the first <tag ...>...</tag> block and its start line.
const block = (src, tag) => {
  const m = src.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>\\s*$`, 'm'))
    || src.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))
  if (!m) return { text: '', line: 0 }
  return { text: m[1], line: src.slice(0, m.index).split('\n').length }
}
const lines = (s) => (s ? s.split('\n').length : 0)
const count = (s, re) => (s.match(re) || []).length
const lineOf = (src, index) => src.slice(0, index).split('\n').length

const files = walk(root)
const components = []
const functionBodies = new Map() // normalized body -> [{file, name}]

for (const file of files) {
  const src = readFileSync(file, 'utf8')
  const rel = relative(process.cwd(), file)
  const isVue = file.endsWith('.vue')
  // The template is matched greedily to its LAST </template> so nested
  // <template v-if> blocks don't cut it short.
  const tpl = isVue ? block(src, 'template') : { text: '', line: 0 }
  const script = isVue ? block(src, 'script') : { text: src, line: 1 }
  const style = isVue ? block(src, 'style') : { text: '', line: 0 }
  const s = script.text

  const issues = []
  const flag = (re, where, base, msg) => {
    for (const m of where.matchAll(re)) issues.push({ line: base + lineOf(where, m.index) - 1, msg })
  }
  if (isVue) {
    flag(/:key="(index|i|idx)"/g, tpl.text, tpl.line, 'v-for keyed by index')
    flag(/v-for="[^"]*"(?![^>]*:key)/g, tpl.text, tpl.line, 'v-for without :key')
    flag(/<[^>]*\bv-if="[^"]*"[^>]*\bv-for=|<[^>]*\bv-for="[^"]*"[^>]*\bv-if=/g, tpl.text, tpl.line,
      'v-if and v-for on the same element')
    // Method calls with arguments inside a v-for row re-run on every render;
    // they are only flagged as candidates for precomputing in a computed.
    // Translation lookups (t('key'), $t('key')) are cheap and ubiquitous, so they are skipped.
    flag(/\{\{\s*(?!\$?t\()\w+\([^)]*\)\s*\}\}/g, tpl.text, tpl.line, 'function call in interpolation (cost per render)')
  }
  flag(/console\.(log|debug)\(/g, s, script.line, 'console.log left in code')
  flag(/watch\([^)]*\{\s*deep:\s*true/g, s, script.line, 'deep watcher')
  flag(/JSON\.parse\(JSON\.stringify/g, s, script.line, 'deep clone via JSON')

  // Collect named functions (const x = (...) => {...} or function x(...) {...})
  // with bodies of 3+ lines, normalized for whitespace, to spot copy-paste.
  for (const m of s.matchAll(/(?:const|function)\s+(\w+)\s*=?\s*(?:async\s*)?\(?[^)=]*\)?\s*(?:=>)?\s*\{/g)) {
    let depth = 0, i = m.index + m[0].length - 1, start = i
    for (; i < s.length; i++) {
      if (s[i] === '{') depth++
      else if (s[i] === '}' && --depth === 0) break
    }
    const body = s.slice(start, i + 1)
    if (lines(body) < 3) continue
    const key = body.replace(/\s+/g, ' ')
    if (!functionBodies.has(key)) functionBodies.set(key, [])
    functionBodies.get(key).push({ file: rel, name: m[1] })
  }

  components.push({
    file: rel,
    totalLines: lines(src),
    templateLines: lines(tpl.text),
    scriptLines: isVue ? lines(s) : lines(src),
    styleLines: lines(style.text),
    refs: count(s, /\bref\(/g) + count(s, /\breactive\(/g),
    computed: count(s, /\bcomputed\(/g),
    watchers: count(s, /\bwatch(Effect)?\(/g),
    apiCalls: count(s, /\bapi\.\w+\(/g),
    optionsApi: /\b(data\s*\(\)|methods\s*:|computed\s*:\s*\{)/.test(s),
    usesSetup: /setup\s*\(|<script setup/.test(src),
    issues
  })
}

const duplicates = [...functionBodies.values()]
  .filter((group) => new Set(group.map((g) => g.file)).size > 1)
  .map((group) => group.map((g) => `${g.file}#${g.name}`))

// Name-level duplicates catch near-copies whose bodies differ slightly.
const byName = new Map()
for (const c of components) {
  const src = readFileSync(c.file, 'utf8')
  for (const m of src.matchAll(/(?:const|function)\s+(format\w+|get\w+Class|calculate\w+)\b/g)) {
    if (!byName.has(m[1])) byName.set(m[1], new Set())
    byName.get(m[1]).add(c.file)
  }
}
const sameName = [...byName].filter(([, f]) => f.size > 1).map(([name, f]) => ({ name, files: [...f] }))

const report = { root, components, duplicates, sameName }
if (asJson) {
  console.log(JSON.stringify(report, null, 2))
} else {
  const big = (c) => (c.file.endsWith('.vue') && (c.templateLines > 100 || c.scriptLines > 150) ? ' <- large' : '')
  console.log(`Vue structure report for ${root} (${components.length} files)\n`)
  console.log('file | total | tpl | script | style | refs | computed | watch | api')
  for (const c of [...components].sort((a, b) => b.totalLines - a.totalLines)) {
    console.log(`${c.file} | ${c.totalLines} | ${c.templateLines} | ${c.scriptLines} | ${c.styleLines} | ${c.refs} | ${c.computed} | ${c.watchers} | ${c.apiCalls}${big(c)}${c.optionsApi ? ' | OPTIONS API' : ''}`)
  }
  console.log('\nPattern flags:')
  for (const c of components) for (const i of c.issues) console.log(`  ${c.file}:${i.line}  ${i.msg}`)
  console.log('\nIdentical function bodies in several files:')
  for (const d of duplicates) console.log(`  ${d.join('  ==  ')}`)
  console.log('\nSame helper name defined in several files:')
  for (const d of sameName) console.log(`  ${d.name}: ${d.files.join(', ')}`)
}
