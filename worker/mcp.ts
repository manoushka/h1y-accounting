import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import type { AppEnv } from './types'
import { app as api } from './api'
import { createUploadLink } from './depot'

/* ------------------------------------------------------------------ */
/* Connecteur Claude : serveur MCP (HTTP « streamable », sans état)    */
/* Chaque outil appelle l'API du portail au nom de l'associé connecté. */
/* Garde-fous : aucune suppression, aucun envoi, aucune approbation.   */
/* ------------------------------------------------------------------ */

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

type User = AppEnv['Variables']['user']
type Json = Record<string, unknown>
type Ctx = { env: AppEnv['Bindings']; token: string; user: User; origin: string }

class ToolError extends Error {}

/* ---------- Appels internes à l'API ---------- */

async function call<T = unknown>(ctx: Ctx, method: string, path: string, body?: unknown): Promise<T> {
  const res = await api.request(
    `/api${path}`,
    {
      method,
      headers: { cookie: `h1y_session=${ctx.token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    ctx.env,
  )
  const data = (await res.json().catch(() => null)) as T & { error?: string }
  if (!res.ok) throw new ToolError(data?.error ?? `Erreur ${res.status}`)
  return data
}

const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

/* ---------- Montants : dollars côté Claude, cents côté portail ---------- */

const toCents = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Math.round(Number(v) * 100))

/** Remplace chaque champ « x_cents » par « x » en dollars, et retire les champs vides. */
function dollars(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(dollars)
  if (v && typeof v === 'object') {
    const out: Json = {}
    for (const [k, val] of Object.entries(v as Json)) {
      if (val === null || val === undefined || val === '') continue
      if (k.endsWith('_cents') && typeof val === 'number') out[k.slice(0, -6)] = val / 100
      else out[k] = dollars(val)
    }
    return out
  }
  return v
}

const pick = (o: Json, keys: string[]) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]))

const pctFor = (impute?: unknown, pct?: unknown) => {
  if (pct !== undefined && pct !== null && pct !== '') return Math.min(100, Math.max(0, Number(pct)))
  if (impute === 'julien') return 100
  if (impute === 'manon') return 0
  if (impute === '50/50' || impute === 'commun') return 50
  return undefined
}

const docPath = (d: Json) => `/${d.type === 'devis' ? 'devis' : 'factures'}/${d.id}`

/* ---------- Définition des outils ---------- */

type Tool = {
  name: string
  title: string
  description: string
  inputSchema: Json
  readOnly?: boolean
  run: (ctx: Ctx, args: Json) => Promise<unknown>
}

const period = {
  du: { type: 'string', description: 'Début (AAAA-MM-JJ). Par défaut : 1er janvier de l’année en cours.' },
  au: { type: 'string', description: 'Fin (AAAA-MM-JJ). Par défaut : 31 décembre de l’année en cours.' },
}
const imputation = {
  impute_a: { type: 'string', enum: ['julien', 'manon', '50/50'], description: 'À qui revient la dépense dans les comptes associés. Par défaut 50/50.' },
  pourcentage_julien: { type: 'number', description: 'Répartition personnalisée : part de Julien en % (le reste va à Manon). Remplace impute_a.' },
}

const tools: Tool[] = [
  {
    name: 'resume',
    title: 'Résumé du studio',
    description:
      'Vue d’ensemble du studio : factures à encaisser et en retard, devis en attente, brouillons, encaissé depuis janvier, et comptes des associés de l’année en cours. Bon point de départ.',
    inputSchema: { type: 'object', properties: {} },
    readOnly: true,
    run: async (ctx) => {
      const [summary, partners] = await Promise.all([
        call<Json>(ctx, 'GET', '/documents/summary'),
        call<Json>(ctx, 'GET', '/finances/partners'),
      ])
      return dollars({
        connecte: ctx.user.name,
        facturation: summary,
        associes: partners.partners,
        agence: partners.agency,
        periode: partners.range,
      })
    },
  },
  {
    name: 'references',
    title: 'Listes de référence',
    description:
      'Identifiants à utiliser dans les autres outils : associés, projets (avec client et statut, en cours d’abord), pigistes actifs, catégories de dépenses, taux de kilométrage. À appeler avant de créer une dépense ou un document si un identifiant manque.',
    inputSchema: { type: 'object', properties: {} },
    readOnly: true,
    run: async (ctx) => {
      const [users, projects, collaborators, categories, settings] = await Promise.all([
        call<Json[]>(ctx, 'GET', '/users'),
        call<Json[]>(ctx, 'GET', '/projects'),
        call<Json[]>(ctx, 'GET', '/collaborators?active=1'),
        call<Json[]>(ctx, 'GET', '/expense-categories'),
        call<Json>(ctx, 'GET', '/settings'),
      ])
      return dollars({
        associes: users,
        projets: projects
          .map((p) => pick(p, ['id', 'name', 'client_id', 'client_company', 'status']))
          .sort((x, y) => Number(['livre', 'perdu'].includes(String(x.status))) - Number(['livre', 'perdu'].includes(String(y.status))))
          .slice(0, 100),
        pigistes: collaborators.map((c) => pick(c, ['id', 'name', 'kind', 'specialty'])),
        categories_depenses: categories.filter((c) => !c.hidden).map((c) => pick(c, ['id', 'name'])),
        taux_km_cents: Number(settings.km_rate_cents) || null,
      })
    },
  },
  {
    name: 'rechercher',
    title: 'Rechercher',
    description: 'Cherche un texte dans les clients, projets, devis et factures, et pigistes (nom, numéro, titre).',
    inputSchema: { type: 'object', properties: { texte: { type: 'string' } }, required: ['texte'] },
    readOnly: true,
    run: async (ctx, a) => {
      const q = qs({ q: a.texte })
      const [clients, projects, docs, collaborators] = await Promise.all([
        call<Json[]>(ctx, 'GET', `/clients${q}`),
        call<Json[]>(ctx, 'GET', `/projects${q}`),
        call<Json[]>(ctx, 'GET', `/documents${q}`),
        call<Json[]>(ctx, 'GET', `/collaborators${q}`),
      ])
      return dollars({
        clients: clients.slice(0, 20).map((c) => pick(c, ['id', 'company', 'contact_name', 'email', 'city'])),
        projets: projects.slice(0, 20).map((p) => pick(p, ['id', 'name', 'client_company', 'status'])),
        documents: docs.slice(0, 20).map((d) => pick(d, ['id', 'type', 'number', 'status', 'title', 'client_company', 'total_cents', 'balance_cents'])),
        pigistes: collaborators.slice(0, 20).map((c) => pick(c, ['id', 'name', 'specialty'])),
      })
    },
  },
  {
    name: 'lister_documents',
    title: 'Lister devis et factures',
    description: 'Liste les devis ou factures, avec filtres. Montants en dollars ; « balance » = reste à payer.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['devis', 'facture'] },
        statut: {
          type: 'string',
          description:
            'impayees, en_retard, en_attente (devis envoyés), ou un statut exact : brouillon, envoye, accepte, refuse, expire, envoyee, partiellement_payee, payee, annulee.',
        },
        texte: { type: 'string', description: 'Numéro, titre, client ou projet.' },
        client_id: { type: 'number' },
        projet_id: { type: 'number' },
      },
    },
    readOnly: true,
    run: async (ctx, a) => {
      const rows = await call<Json[]>(ctx, 'GET', `/documents${qs({ type: a.type, status: a.statut, q: a.texte, client_id: a.client_id, project_id: a.projet_id })}`)
      return dollars({
        nombre: rows.length,
        documents: rows.slice(0, 50).map((d) => ({
          ...pick(d, ['id', 'type', 'number', 'status', 'title', 'issue_date', 'due_date', 'valid_until', 'client_company', 'project_name', 'subtotal_cents', 'total_cents', 'paid_cents', 'balance_cents']),
          lien: `${ctx.origin}${docPath(d)}`,
        })),
      })
    },
  },
  {
    name: 'voir_document',
    title: 'Voir un devis ou une facture',
    description: 'Détail d’un devis ou d’une facture : lignes, attribution Julien / Manon, taxes, paiements, factures liées. Par id ou par numéro (ex. H1Y-2026-008).',
    inputSchema: { type: 'object', properties: { id: { type: 'number' }, numero: { type: 'string' } } },
    readOnly: true,
    run: async (ctx, a) => {
      let id = Number(a.id) || null
      if (!id && a.numero) {
        const found = await call<Json[]>(ctx, 'GET', `/documents${qs({ q: String(a.numero).replace(/-0*(\d+)$/, '-') })}`)
        // Tolère les zéros en trop ou en moins : H1Y-2026-8 = H1Y-2026-008.
        const norm = (n: unknown) => String(n).toLowerCase().replace(/-0+(\d)/g, '-$1')
        const exact = found.find((d) => norm(d.number) === norm(a.numero)) ?? (found.length === 1 ? found[0] : null)
        if (!exact) throw new ToolError(found.length ? 'Plusieurs documents correspondent : précise l’id.' : 'Aucun document avec ce numéro.')
        id = Number(exact.id)
      }
      if (!id) throw new ToolError('Donne l’id ou le numéro du document.')
      const d = await call<Json>(ctx, 'GET', `/documents/${id}`)
      return dollars({
        ...pick(d, ['id', 'type', 'number', 'status', 'title', 'issue_date', 'due_date', 'valid_until', 'sent_at', 'accepted_at', 'accepted_name',
          'client_company', 'project_id', 'project_name', 'taxable', 'deposit_pct', 'subtotal_cents', 'gst_cents', 'qst_cents', 'total_cents',
          'paid_cents', 'balance_cents', 'invoiced_subtotal_cents', 'remaining_subtotal_cents', 'notes', 'terms']),
        lignes: (d.lines as Json[]).map((l) =>
          l.kind === 'section'
            ? { section: l.description }
            : pick(l, ['id', 'description', 'details', 'quantity', 'unit', 'unit_price_cents', 'amount_cents', 'julien_pct']),
        ),
        repartition: d.split,
        paiements: (d.payments as Json[]).map((p) => pick(p, ['paid_on', 'amount_cents', 'method', 'note'])),
        factures_liees: (d.invoices as Json[])?.map((i) => pick(i, ['id', 'number', 'status', 'subtotal_cents', 'total_cents'])),
        devis_origine: d.source_quote,
        lien: `${ctx.origin}${docPath(d)}`,
        lien_client: d.public_token && d.status !== 'brouillon' ? `${ctx.origin}/d/${d.public_token}` : undefined,
      })
    },
  },
  {
    name: 'lister_depenses',
    title: 'Lister les dépenses',
    description: 'Dépenses de la compagnie, kilométrage et factures de pigistes (hors notes de frais). Les 50 plus récentes qui correspondent.',
    inputSchema: {
      type: 'object',
      properties: {
        annee: { type: 'string', description: 'AAAA. Par défaut : toutes.' },
        type: { type: 'string', enum: ['depense', 'kilometrage', 'pigiste'] },
        statut: { type: 'string', enum: ['a_payer', 'payee'] },
        texte: { type: 'string', description: 'Fournisseur, description ou nom du pigiste.' },
        projet_id: { type: 'number' },
        pigiste_id: { type: 'number' },
      },
    },
    readOnly: true,
    run: async (ctx, a) => {
      const rows = await call<Json[]>(ctx, 'GET', `/expenses${qs({ year: a.annee, type: a.type, status: a.statut, q: a.texte, project_id: a.projet_id, collaborator_id: a.pigiste_id })}`)
      return dollars({
        nombre: rows.length,
        total: rows.reduce((s, e) => s + Number(e.total_cents), 0) / 100,
        depenses: rows.slice(0, 50).map((e) =>
          pick(e, ['id', 'type', 'date', 'vendor', 'collaborator_name', 'description', 'category_name', 'project_name', 'subtotal_cents', 'gst_cents', 'qst_cents', 'tip_cents', 'total_cents',
            'currency', 'julien_pct', 'status', 'due_date', 'recurrence_freq', 'file_url']),
        ),
      })
    },
  },
  {
    name: 'comptes_associes',
    title: 'Comptes des associés',
    description: 'Pour Julien et Manon sur une période : revenus encaissés, pigistes, dépenses, retraits, apports, solde, et ce que la compagnie leur doit (notes de frais).',
    inputSchema: { type: 'object', properties: { ...period } },
    readOnly: true,
    run: async (ctx, a) => {
      const r = await call<Json>(ctx, 'GET', `/finances/partners${qs({ from: a.du, to: a.au })}`)
      return dollars({ periode: r.range, associes: r.partners, agence: r.agency })
    },
  },
  {
    name: 'rapport',
    title: 'Rapport',
    description: 'Rapports pour le comptable : taxes (TPS/TVQ perçues, payées, net à remettre), depenses, revenus, ou t4a (honoraires de pigistes par année civile).',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['taxes', 'depenses', 'revenus', 't4a'] },
        ...period,
        annee: { type: 'number', description: 'Pour t4a seulement.' },
      },
      required: ['type'],
    },
    readOnly: true,
    run: async (ctx, a) => {
      const path = { taxes: 'taxes', depenses: 'expenses', revenus: 'revenue', t4a: 't4a' }[String(a.type)]
      if (!path) throw new ToolError('Type de rapport inconnu.')
      return dollars(await call(ctx, 'GET', `/finances/reports/${path}${qs({ from: a.du, to: a.au, year: a.annee })}`))
    },
  },
  {
    name: 'creer_depense',
    title: 'Créer une dépense',
    description:
      'Crée une dépense de la compagnie, un kilométrage ou une facture de pigiste. Montants en dollars, avant taxes, et taxes séparées comme sur le reçu. ' +
      'Avec paye_avec = "perso", la dépense va dans la note de frais en brouillon de l’associé connecté (créée au besoin). ' +
      'Confirme les montants avec l’utilisateur avant d’appeler. La photo du reçu n’est pas transmise par Claude : la réponse contient un lien de dépôt (30 min) à donner à l’utilisateur pour qu’il envoie la photo ou le PDF.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['depense', 'kilometrage', 'pigiste'], description: 'Par défaut : depense.' },
        date: { type: 'string', description: 'AAAA-MM-JJ (date du reçu ou de la facture).' },
        fournisseur: { type: 'string', description: 'Requis pour une dépense.' },
        description: { type: 'string' },
        categorie: { type: 'string', description: 'Nom ou id de la catégorie (voir references).' },
        projet_id: { type: 'number', description: 'Facultatif ; requis pour une facture de pigiste.' },
        avant_taxes: { type: 'number', description: 'Montant avant taxes, en dollars.' },
        tps: { type: 'number' },
        tvq: { type: 'number' },
        pourboire: { type: 'number' },
        devise: { type: 'string', enum: ['CAD', 'USD'], description: 'USD : les montants sont ceux de la facture en USD.' },
        montant_carte_cad: { type: 'number', description: 'USD seulement : montant débité en CAD sur la carte (sinon taux de la Banque du Canada).' },
        km: { type: 'number', description: 'Kilométrage seulement.' },
        trajet: { type: 'string', description: 'Kilométrage seulement (ex. « Montréal → Québec, aller-retour »).' },
        taux_km: { type: 'number', description: 'Kilométrage : $ par km. Par défaut, le taux des Paramètres.' },
        pigiste_id: { type: 'number', description: 'Facture de pigiste : voir references.' },
        no_facture: { type: 'string', description: 'Numéro de la facture du fournisseur ou du pigiste.' },
        ligne_id: { type: 'number', description: 'Facture de pigiste : ligne du devis concernée (voir voir_document).' },
        statut: { type: 'string', enum: ['a_payer', 'payee'], description: 'Facture de pigiste. Par défaut : a_payer.' },
        echeance: { type: 'string', description: 'Facture de pigiste à payer : AAAA-MM-JJ.' },
        ...imputation,
        paye_avec: { type: 'string', enum: ['compagnie', 'perso'], description: 'perso = carte personnelle de l’associé connecté → note de frais. Par défaut : compagnie.' },
        recurrence: { type: 'string', enum: ['mensuelle', 'annuelle'], description: 'Abonnement (dépense payée par la compagnie seulement).' },
        immobilisation: { type: 'boolean', description: 'Ordinateur, équipement durable.' },
        refacturable: { type: 'boolean', description: 'À refacturer au client.' },
      },
      required: ['date'],
    },
    run: async (ctx, a) => {
      const type = (a.type as string) ?? 'depense'
      let categoryId: number | undefined
      if (a.categorie !== undefined && a.categorie !== '') {
        const cats = await call<Json[]>(ctx, 'GET', '/expense-categories')
        const want = String(a.categorie).toLowerCase()
        const cat = cats.find((c) => String(c.id) === want || String(c.name).toLowerCase() === want)
        if (!cat) throw new ToolError(`Catégorie inconnue. Choix : ${cats.map((c) => c.name).join(', ')}`)
        categoryId = Number(cat.id)
      }
      let kmRate = toCents(a.taux_km)
      if (type === 'kilometrage' && !kmRate) {
        const s = await call<Json>(ctx, 'GET', '/settings')
        kmRate = Number(s.km_rate_cents) || undefined
        if (!kmRate) throw new ToolError('Aucun taux par km dans Paramètres : donne taux_km.')
      }

      // Payée de sa poche : dans la note de frais en brouillon de l'associé connecté.
      let report: { id: number; number: string; created: boolean } | null = null
      if (a.paye_avec === 'perso') {
        if (type === 'pigiste') throw new ToolError('Une facture de pigiste ne va pas dans une note de frais.')
        const drafts = await call<Json[]>(ctx, 'GET', `/expense-reports${qs({ user_id: ctx.user.id, status: 'brouillon' })}`)
        if (drafts.length) report = { id: Number(drafts[0].id), number: String(drafts[0].number), created: false }
        else {
          const r = await call<{ id: number; number: string }>(ctx, 'POST', '/expense-reports', {})
          report = { ...r, created: true }
        }
      }

      const usd = a.devise === 'USD'
      const body: Json = {
        type,
        date: a.date,
        vendor: a.fournisseur,
        description: a.description,
        category_id: categoryId,
        project_id: a.projet_id,
        currency: usd ? 'USD' : 'CAD',
        ...(usd
          ? { fx_subtotal_cents: toCents(a.avant_taxes), fx_gst_cents: toCents(a.tps), fx_qst_cents: toCents(a.tvq), fx_tip_cents: toCents(a.pourboire), card_total_cents: toCents(a.montant_carte_cad) }
          : { subtotal_cents: toCents(a.avant_taxes), gst_cents: toCents(a.tps), qst_cents: toCents(a.tvq), tip_cents: toCents(a.pourboire) }),
        km: a.km,
        km_rate_cents: kmRate,
        trip: a.trajet,
        collaborator_id: a.pigiste_id,
        vendor_invoice_no: a.no_facture,
        line_id: a.ligne_id,
        status: type === 'pigiste' ? (a.statut ?? 'a_payer') : undefined,
        due_date: a.echeance,
        julien_pct: pctFor(a.impute_a, a.pourcentage_julien),
        expense_report_id: report?.id,
        recurrence: report ? undefined : a.recurrence,
        is_capital: !!a.immobilisation,
        rebillable: !!a.refacturable,
      }
      const { id } = await call<{ id: number }>(ctx, 'POST', '/expenses', body)
      await ctx.env.DB.prepare("UPDATE expenses SET source = 'claude' WHERE id = ?").bind(id).run()
      const e = await call<Json>(ctx, 'GET', `/expenses/${id}`)
      const token = await createUploadLink(ctx.env.DB, id, ctx.user.id)
      return dollars({
        cree: pick(e, ['id', 'type', 'date', 'vendor', 'collaborator_name', 'description', 'category_name', 'project_name', 'subtotal_cents', 'gst_cents', 'qst_cents', 'tip_cents', 'total_cents',
          'currency', 'fx_subtotal_cents', 'fx_rate', 'julien_pct', 'status', 'recurrence']),
        montants: 'En CAD (convertis au taux indiqué si la facture est en USD).',
        note_de_frais: report ? { ...report, lien: `${ctx.origin}/notes-de-frais/${report.id}` } : undefined,
        lien: report ? undefined : `${ctx.origin}/depenses`,
        lien_depot_recu: `${ctx.origin}/depot/${token}`,
        consigne: 'Donne ce lien à l’utilisateur : il y envoie la photo ou le PDF du reçu (valable 30 minutes).',
      })
    },
  },
  {
    name: 'lien_depot_recu',
    title: 'Lien pour déposer un reçu',
    description: 'Donne un lien (30 min) pour envoyer la photo ou le PDF du reçu d’une dépense existante, par exemple une dépense sans reçu. Trouver l’id avec lister_depenses.',
    inputSchema: { type: 'object', properties: { depense_id: { type: 'number' } }, required: ['depense_id'] },
    run: async (ctx, a) => {
      const e = await call<Json>(ctx, 'GET', `/expenses/${Number(a.depense_id)}`)
      const token = await createUploadLink(ctx.env.DB, Number(e.id), ctx.user.id)
      return dollars({
        depense: pick(e, ['id', 'date', 'vendor', 'collaborator_name', 'total_cents', 'file_name']),
        lien_depot_recu: `${ctx.origin}/depot/${token}`,
      })
    },
  },
  {
    name: 'creer_document',
    title: 'Préparer un devis ou une facture',
    description:
      'Crée un devis ou une facture en brouillon dans un projet. Le numéro est attribué à l’envoi, qui se fait dans le portail. ' +
      'Lignes : des sections (titre seul) et des lignes (description, quantité, prix unitaire en dollars), chacune attribuée à Julien, Manon ou 50/50.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['devis', 'facture'] },
        projet_id: { type: 'number', description: 'Voir references ou rechercher.' },
        titre: { type: 'string' },
        lignes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              section: { type: 'string', description: 'Titre de section (ex. « Design »). Ne rien mettre d’autre sur cette ligne.' },
              description: { type: 'string' },
              details: { type: 'string', description: 'Texte sous la ligne (une puce par ligne, précédée de « – »).' },
              quantite: { type: 'number' },
              unite: { type: 'string', description: 'Ex. « h ».' },
              prix_unitaire: { type: 'number', description: 'En dollars.' },
              ...imputation,
            },
          },
        },
        taxable: { type: 'boolean', description: 'TPS + TVQ. Par défaut : oui.' },
        acompte_pct: { type: 'number', description: 'Devis : % d’acompte (ex. 40).' },
        notes: { type: 'string', description: 'Par défaut, les notes des Paramètres.' },
      },
      required: ['type', 'projet_id'],
    },
    run: async (ctx, a) => {
      const lines = ((a.lignes as Json[]) ?? []).map((l) =>
        l.section !== undefined && !l.description
          ? { kind: 'section', description: l.section }
          : {
              kind: 'item',
              description: l.description,
              details: l.details,
              quantity: l.quantite ?? 1,
              unit: l.unite,
              unit_price_cents: toCents(l.prix_unitaire) ?? 0,
              julien_pct: pctFor(l.impute_a, l.pourcentage_julien) ?? 50,
            },
      )
      const body: Json = { type: a.type, project_id: a.projet_id, title: a.titre, lines, deposit_pct: a.acompte_pct }
      if (a.taxable !== undefined) body.taxable = a.taxable
      if (a.notes !== undefined) body.notes = a.notes
      const { id } = await call<{ id: number }>(ctx, 'POST', '/documents', body)
      const d = await call<Json>(ctx, 'GET', `/documents/${id}`)
      return dollars({
        cree: pick(d, ['id', 'type', 'status', 'title', 'client_company', 'project_name', 'subtotal_cents', 'gst_cents', 'qst_cents', 'total_cents']),
        repartition: d.split,
        lien: `${ctx.origin}${docPath(d)}`,
        suite: 'Relire et envoyer depuis le portail.',
      })
    },
  },
  {
    name: 'facturer_devis',
    title: 'Facturer un devis',
    description:
      'Crée une facture en brouillon à partir d’un devis envoyé ou accepté : totalite (toutes les lignes), acompte (un % du devis), solde (reste, moins ce qui est déjà facturé), partielle (lignes choisies).',
    inputSchema: {
      type: 'object',
      properties: {
        devis_id: { type: 'number' },
        mode: { type: 'string', enum: ['totalite', 'acompte', 'solde', 'partielle'] },
        pourcentage: { type: 'number', description: 'Acompte : % (par défaut, celui du devis).' },
        lignes_ids: { type: 'array', items: { type: 'number' }, description: 'Partielle : ids des lignes du devis (voir voir_document).' },
      },
      required: ['devis_id', 'mode'],
    },
    run: async (ctx, a) => {
      const { id } = await call<{ id: number }>(ctx, 'POST', `/documents/${Number(a.devis_id)}/invoice`, { mode: a.mode, pct: a.pourcentage, line_ids: a.lignes_ids })
      const d = await call<Json>(ctx, 'GET', `/documents/${id}`)
      return dollars({
        cree: pick(d, ['id', 'type', 'status', 'title', 'client_company', 'subtotal_cents', 'gst_cents', 'qst_cents', 'total_cents']),
        lien: `${ctx.origin}${docPath(d)}`,
        suite: 'Relire et envoyer depuis le portail.',
      })
    },
  },
  {
    name: 'enregistrer_paiement',
    title: 'Enregistrer un paiement',
    description: 'Enregistre un paiement reçu d’un client sur une facture envoyée. Le statut (partiellement payée, payée) se met à jour seul.',
    inputSchema: {
      type: 'object',
      properties: {
        facture_id: { type: 'number' },
        montant: { type: 'number', description: 'En dollars, taxes comprises.' },
        date: { type: 'string', description: 'AAAA-MM-JJ. Par défaut : aujourd’hui.' },
        methode: { type: 'string', enum: ['interac', 'depot_direct', 'cheque', 'carte', 'comptant', 'autre'] },
        note: { type: 'string' },
      },
      required: ['facture_id', 'montant'],
    },
    run: async (ctx, a) => {
      const id = Number(a.facture_id)
      await call(ctx, 'POST', `/documents/${id}/payments`, { amount_cents: toCents(a.montant), paid_on: a.date, method: a.methode, note: a.note })
      const d = await call<Json>(ctx, 'GET', `/documents/${id}`)
      return dollars({ facture: { ...pick(d, ['id', 'number', 'status', 'client_company', 'total_cents', 'paid_cents', 'balance_cents']), lien: `${ctx.origin}${docPath(d)}` } })
    },
  },
]

const toolList = tools.map((t) => ({
  name: t.name,
  title: t.title,
  description: t.description,
  inputSchema: t.inputSchema,
  annotations: { title: t.title, readOnlyHint: !!t.readOnly, destructiveHint: false, idempotentHint: !!t.readOnly, openWorldHint: false },
}))

const INSTRUCTIONS = `Portail de gestion de Studio H1Y inc. (Montréal) : devis, factures, paiements, dépenses, pigistes, notes de frais, comptes des associés (Julien et Manon) et rapports TPS/TVQ.
- Montants en dollars canadiens. Taxes du Québec : TPS 5 %, TVQ 9,975 %.
- Chaque revenu et dépense est attribué à Julien, à Manon ou 50/50 : demande si ce n'est pas clair.
- Pour un reçu : lis fournisseur, date, montant avant taxes, TPS, TVQ et pourboire, propose catégorie, projet et imputation, fais confirmer, puis crée la dépense. Demande si c'est payé avec la carte de la compagnie ou une carte perso. Donne ensuite le lien de dépôt du reçu renvoyé par l'outil.
- Devis et factures : Claude prépare des brouillons ; l'envoi au client se fait dans le portail.
- Appelle « references » pour obtenir les identifiants (projets, pigistes, catégories).`

/* ---------- JSON-RPC ---------- */

type RpcMsg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Json }

async function handle(ctx: Ctx, msg: RpcMsg) {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id, result })
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } })
  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Requête invalide')
  if (msg.id === undefined) return null // notification : pas de réponse

  switch (msg.method) {
    case 'initialize': {
      const asked = String(msg.params?.protocolVersion ?? '')
      return ok({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'portail-h1y', title: 'Portail H1Y', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      })
    }
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({ tools: toolList })
    case 'tools/call': {
      const tool = tools.find((t) => t.name === msg.params?.name)
      if (!tool) return fail(-32602, `Outil inconnu : ${String(msg.params?.name)}`)
      try {
        const result = await tool.run(ctx, (msg.params?.arguments as Json) ?? {})
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }] })
      } catch (e) {
        const message = e instanceof ToolError ? e.message : 'Erreur interne du portail.'
        if (!(e instanceof ToolError)) console.error('mcp tool error', tool.name, e)
        return ok({ content: [{ type: 'text', text: message }], isError: true })
      }
    }
    case 'resources/list':
      return ok({ resources: [] })
    case 'prompts/list':
      return ok({ prompts: [] })
    default:
      return fail(-32601, `Méthode non prise en charge : ${msg.method}`)
  }
}

export const mcp = new Hono<AppEnv>()

mcp.use('*', cors({ origin: '*', allowHeaders: ['authorization', 'content-type', 'mcp-protocol-version', 'mcp-session-id'], exposeHeaders: ['www-authenticate'] }))

function unauthorized(c: Context) {
  const o = new URL(c.req.url).origin
  return c.json({ error: 'invalid_token' }, 401, {
    'WWW-Authenticate': `Bearer resource_metadata="${o}/.well-known/oauth-protected-resource/mcp"`,
  })
}

mcp.post('/', async (c) => {
  const auth = c.req.header('authorization')
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  const user = token
    ? await c.env.DB.prepare(
        "SELECT u.id, u.code, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.kind = 'mcp' AND s.expires_at > ?",
      )
        .bind(token, new Date().toISOString())
        .first<User>()
    : null
  if (!user) return unauthorized(c)

  const body = await c.req.json<RpcMsg | RpcMsg[]>().catch(() => null)
  if (!body) return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide' } }, 400)
  const ctx: Ctx = { env: c.env, token, user, origin: new URL(c.req.url).origin }

  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(ctx, m)))).filter(Boolean)
    return out.length ? c.json(out) : c.body(null, 202)
  }
  const out = await handle(ctx, body)
  return out ? c.json(out) : c.body(null, 202)
})

// Pas de flux SSE ni de session côté serveur : chaque requête est indépendante.
mcp.get('/', (c) => c.body(null, 405, { Allow: 'POST' }))
mcp.delete('/', (c) => c.body(null, 405, { Allow: 'POST' }))
