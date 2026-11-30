/** Propose un code client de 3 lettres unique (ROM, SHE…). */
export function codeCandidates(company: string): string[] {
  const clean = company
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/&/g, ' ')
    .replace(/[^A-Z0-9 ]/g, ' ')
  const stop = new Set(['LE', 'LA', 'LES', 'DE', 'DU', 'DES', 'ET', 'THE', 'AND', 'INC', 'LTEE', 'STUDIO'])
  const words = clean.split(/\s+/).filter((w) => w && !stop.has(w))
  const all = words.join('') || 'CLI'
  const out = new Set<string>()
  if (words[0]) out.add(words[0].slice(0, 3).padEnd(3, 'X'))
  if (words.length >= 3) out.add(words.slice(0, 3).map((w) => w[0]).join(''))
  if (words[1]) out.add((words[0][0] + words[1].slice(0, 2)).padEnd(3, 'X'))
  out.add(all.slice(0, 3).padEnd(3, 'X'))
  for (let i = 3; i < all.length; i++) out.add(all.slice(0, 2) + all[i])
  for (let n = 2; n < 100; n++) out.add(all.slice(0, 2) + String(n).slice(-1) + (n >= 10 ? String(n)[0] : ''))
  return [...out].filter((c) => c.length === 3 || c.length === 4)
}

export async function assignClientCode(db: D1Database, clientId: number): Promise<string> {
  const row = await db.prepare('SELECT company, code FROM clients WHERE id = ?').bind(clientId).first<{ company: string; code: string | null }>()
  if (!row) throw new Error('Client introuvable')
  if (row.code) return row.code
  const { results } = await db.prepare('SELECT code FROM clients WHERE code IS NOT NULL').all<{ code: string }>()
  const taken = new Set(results.map((r) => r.code))
  const code = codeCandidates(row.company).find((c) => !taken.has(c)) ?? `C${clientId}`
  await db.prepare('UPDATE clients SET code = ? WHERE id = ?').bind(code, clientId).run()
  return code
}

/** Donne un code aux clients qui n'en ont pas encore. */
export async function backfillClientCodes(db: D1Database) {
  const { results } = await db.prepare('SELECT id FROM clients WHERE code IS NULL ORDER BY id').all<{ id: number }>()
  for (const r of results) await assignClientCode(db, r.id)
}
