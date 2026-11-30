import { Hono } from 'hono'

type Env = { Bindings: { DB: D1Database } }

const app = new Hono<Env>().basePath('/api')

app.get('/health', async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite_%' AND name <> 'd1_migrations' ORDER BY name",
  ).all<{ name: string }>()
  return c.json({ ok: true, tables: results.map((r) => r.name) })
})

app.get('/users', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT id, name, email FROM users ORDER BY id').all()
  return c.json(results)
})

export default app
