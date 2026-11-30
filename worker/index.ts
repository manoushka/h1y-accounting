import { Hono } from 'hono'
import { auth, requireUser } from './auth'
import type { AppEnv } from './types'

const app = new Hono<AppEnv>().basePath('/api')

app.route('/auth', auth)

// Tout le reste de l'API exige d'être connecté.
app.use('*', requireUser)

app.get('/me', (c) => c.json(c.get('user')))

app.get('/health', async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('d1_migrations', 'sessions') ORDER BY name",
  ).all<{ name: string }>()
  return c.json({ ok: true, tables: results.map((r) => r.name) })
})

export default app
