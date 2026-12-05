import { Hono } from 'hono'
import { auth, requireUser } from './auth'
import { clients, collaborators, projects } from './resources'
import { documents, publicDocs } from './documents'
import { settings } from './settings'
import { expenseCategories, expenses } from './expenses'
import { drive } from './drive'
import { expenseReports } from './expense-reports'
import { finances } from './finances'
import { dashboard } from './dashboard'
import type { AppEnv } from './types'

export const app = new Hono<AppEnv>().basePath('/api')

app.route('/auth', auth)

// Lien client d'un devis ou d'une facture : public, sans connexion.
app.route('/public', publicDocs)

// Tout le reste de l'API exige d'être connecté.
app.use('*', requireUser)

app.get('/me', (c) => c.json(c.get('user')))

app.get('/users', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT id, code, name FROM users ORDER BY id').all()
  return c.json(results)
})

app.get('/stats', async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT
       (SELECT count(*) FROM clients) AS clients,
       (SELECT count(*) FROM projects WHERE status = 'en_cours') AS projects_active,
       (SELECT count(*) FROM projects WHERE status = 'prospect') AS projects_prospect,
       (SELECT count(*) FROM collaborators WHERE active = 1) AS collaborators_active`,
  ).first()
  return c.json(row)
})

app.route('/clients', clients)
app.route('/projects', projects)
app.route('/collaborators', collaborators)
app.route('/documents', documents)
app.route('/settings', settings)
app.route('/expenses', expenses)
app.route('/expense-categories', expenseCategories)
app.route('/drive', drive)
app.route('/expense-reports', expenseReports)
app.route('/finances', finances)
app.route('/dashboard', dashboard)

app.get('/health', async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('d1_migrations', 'sessions') ORDER BY name",
  ).all<{ name: string }>()
  return c.json({ ok: true, tables: results.map((r) => r.name) })
})


