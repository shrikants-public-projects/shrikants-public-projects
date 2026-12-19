import { readFileSync } from 'node:fs'
import { interactionTypes, validDate } from '../shared/domain.mjs'

export function parseCsv(text) {
  const rows = []
  let row = [], field = '', quoted = false, closed = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++ }
      else if (char === '"') { quoted = false; closed = true }
      else field += char
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(field)
      field = ''
      closed = false
      if (char !== ',') {
        if (char === '\r' && text[index + 1] === '\n') index++
        rows.push(row)
        row = []
      }
    } else if (char === '"' && field === '' && !closed) quoted = true
    else if (char === '"' || closed) throw new Error('Invalid quoted CSV field')
    else field += char
  }
  if (quoted) throw new Error('Unterminated quoted CSV field')
  if (row.length || field || closed) rows.push([...row, field])
  return rows
}

const sources = [
  ['customers', 'id,name,status,created_at', 12],
  ['contacts', 'id,customer_id,name,email,role', 15],
  ['interactions', 'id,customer_id,contact_id,type,occurred_at,notes', 56],
]

export function loadSeed() {
  const data = Object.fromEntries(sources.map(([name, header, count]) => {
    const [columns, ...rows] = parseCsv(readFileSync(new URL('../data/' + name + '.csv', import.meta.url), 'utf8'))
    if (columns.join(',') !== header || rows.length !== count ||
        rows.some(row => row.length !== columns.length || row.some(field => !field.trim()))) {
      throw new Error('Invalid seed columns or records in ' + name)
    }
    if (new Set(rows.map(row => row[0])).size !== count) throw new Error('Duplicate seed ID in ' + name)
    return [name, rows]
  }))
  if (data.customers.filter(row => row[2] === 'prospect').length !== 7 ||
      data.customers.filter(row => row[2] === 'customer').length !== 5 ||
      data.customers.some(row => !validDate(row[3])) ||
      data.interactions.some(row => !validDate(row[4]) || !interactionTypes.includes(row[3]))) {
    throw new Error('Invalid seed statuses or interaction dates')
  }
  return data
}
