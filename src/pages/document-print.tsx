import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Check, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DocumentPaper, paperFromDoc, sellerFromSettings } from '@/components/document-paper'
import { useApi } from '@/lib/api'
import { docLabel, formatAmount, formatDate, type DocFull, type DocLine, type DocType, type Payment } from '@/lib/documents'

function PrintBar({ label, children }: { label: string; children?: React.ReactNode }) {
  return (
    <div className="print-hidden sticky top-0 z-10 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex max-w-[52rem] flex-wrap items-center justify-between gap-3 px-4 py-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        <div className="flex gap-2">
          {children}
          <Button onClick={() => window.print()}>
            <Printer /> Imprimer / PDF
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Page d'impression (connecté) : /documents/:id/imprimer */
export function DocumentPrint() {
  const { id } = useParams()
  const { data: doc } = useApi<DocFull>(`/documents/${id}`)
  const { data: settings } = useApi<Record<string, string | null>>('/settings')
  useEffect(() => {
    if (doc) document.title = `${docLabel[doc.type]} ${doc.number ?? 'brouillon'} — ${doc.client_company}`
  }, [doc])
  if (!doc || !settings) return null
  return (
    <div className="min-h-svh bg-muted/40 print:bg-white">
      <PrintBar label="Astuce : dans la fenêtre d’impression, choisis « Enregistrer en PDF » et décoche « En-têtes et pieds de page »." />
      <div className="mx-auto my-6 max-w-[52rem] shadow-sm print:my-0 print:max-w-none print:shadow-none">
        <DocumentPaper {...paperFromDoc(doc, { seller: sellerFromSettings(settings), billTo: doc.client })} className="print:px-0 print:py-0" />
      </div>
    </div>
  )
}

type PublicDoc = {
  id: number
  type: DocType
  number: string
  status: string
  title: string | null
  issue_date: string | null
  due_date: string | null
  valid_until: string | null
  taxable: number
  deposit_pct: number | null
  subtotal_cents: number
  gst_cents: number
  qst_cents: number
  total_cents: number
  paid_cents: number
  balance_cents: number
  notes: string | null
  terms: string | null
  seller: string | null
  bill_to: string | null
  accepted_at: string | null
  accepted_name: string | null
  show_legal_footer: number
  lines: DocLine[]
}

/** Page client publique : /d/:token (sans connexion). */
export function PublicDocument() {
  const { token } = useParams()
  const [doc, setDoc] = useState<PublicDoc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetch(`/api/public/${token}`)
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json()).error ?? 'Document introuvable'))))
      .then((d: PublicDoc) => {
        setDoc(d)
        document.title = `${docLabel[d.type]} ${d.number}`
      })
      .catch((e: Error) => setError(e.message))
  }, [token])

  const accept = async () => {
    setBusy(true)
    setError(null)
    const r = await fetch(`/api/public/${token}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) })
    const data = await r.json()
    if (r.ok) setDoc(data)
    else setError(data.error)
    setBusy(false)
  }

  if (!doc) return <div className="flex min-h-svh items-center justify-center p-6 text-sm text-muted-foreground">{error ?? 'Chargement…'}</div>

  const canAccept = doc.type === 'devis' && doc.status === 'envoye'
  const label =
    doc.type === 'devis'
      ? doc.status === 'accepte'
        ? `Devis accepté le ${formatDate(doc.accepted_at)}`
        : `Devis ${doc.number} · ${formatAmount(doc.total_cents)}`
      : doc.balance_cents > 0
        ? `Facture ${doc.number} · ${formatAmount(doc.balance_cents)} à payer d’ici le ${formatDate(doc.due_date)}`
        : `Facture ${doc.number} · payée, merci !`

  return (
    <div className="min-h-svh bg-muted/40 print:bg-white">
      <PrintBar label={label} />
      {canAccept && (
        <div className="print-hidden mx-auto mt-6 max-w-[52rem] px-4 sm:px-0">
          <div className="flex flex-col gap-3 rounded-xl border bg-background p-5 shadow-sm sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-2">
              <span className="text-sm font-medium">Pour accepter ce devis, écris ton nom</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Prénom et nom" />
            </label>
            <Button size="lg" disabled={busy || !name.trim()} onClick={accept}>
              <Check /> Accepter le devis
            </Button>
          </div>
          {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
        </div>
      )}
      <div className="mx-auto my-6 max-w-[52rem] shadow-sm print:my-0 print:max-w-none print:shadow-none">
        <DocumentPaper
          {...paperFromDoc({ ...doc, payments: [] as Payment[] })}
          className="print:px-0 print:py-0"
        />
      </div>
    </div>
  )
}
