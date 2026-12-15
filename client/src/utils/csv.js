// Reusable CSV helpers. buildCsv is pure (testable under node); downloadCsv touches the DOM.

// Escape one cell for CSV.
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return ''
  let s = String(value)
  // CSV formula injection guard: spreadsheets evaluate cells starting with = + - @
  // (also tab/CR). Prefix with a single quote so they are treated as text.
  // Only applied to string cells so negative numbers stay numeric.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s
  // RFC 4180: quote fields containing comma, quote or newline; double embedded quotes.
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"'
  return s
}

// rows: array of objects. columns: [{ key, header, value?(row) }]
// Returns CSV text with a header row, CRLF line endings.
export function buildCsv(rows, columns) {
  const lines = [columns.map(c => escapeCsvCell(c.header)).join(',')]
  for (const row of rows) {
    lines.push(columns.map(c => escapeCsvCell(c.value ? c.value(row) : row[c.key])).join(','))
  }
  return lines.join('\r\n')
}

// Trigger a browser download of csv text via Blob + object URL.
export function downloadCsv(csv, filename) {
  // Leading BOM so Excel detects UTF-8 (e.g. Japanese text).
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

// Local-date stamp YYYY-MM-DD for filenames.
export function dateStamp(d = new Date()) {
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
