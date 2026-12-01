import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, NativeSelect, Textarea } from '@/components/ui/input'
import { ErrorText, Field, PageHeader } from '@/components/page'
import { api, useApi } from '@/lib/api'
import { provinces } from '@/lib/labels'
import { fromCents, toCents } from '@/lib/money'
import { DriveSettings, ExpenseSettings } from '@/pages/expenses'

type S = Record<string, string | null>
type Counters = { year: number; facture: { next: number; preview: string }; devis: { next: number; preview: string } }
const preview = (type: 'facture' | 'devis', year: number, n: string) => `H1Y-${type === 'devis' ? 'D' : ''}${year}-${String(Number(n) || 1).padStart(2, '0')}`

export function SettingsPage() {
  const { data } = useApi<S>('/settings')
  const { data: counters, reload: reloadCounters } = useApi<Counters>('/documents/counters')
  const [next, setNext] = useState<{ facture: string; devis: string }>({ facture: '', devis: '' })
  const [v, setV] = useState<S>({})
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [kmRate, setKmRate] = useState('')
  useEffect(() => {
    if (data) {
      setV(data)
      setKmRate(data.km_rate_cents ? fromCents(Number(data.km_rate_cents)) : '0,72')
    }
  }, [data])
  useEffect(() => {
    if (counters) setNext({ facture: String(counters.facture.next), devis: String(counters.devis.next) })
  }, [counters])

  const bind = (k: string) => ({
    value: v[k] ?? '',
    onChange: (e: { target: { value: string } }) => {
      setSaved(false)
      setV((s) => ({ ...s, [k]: e.target.value }))
    },
  })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      setV(await api<S>('/settings', { method: 'PUT', body: { ...v, km_rate_cents: String(toCents(kmRate)) } }))
      await api('/documents/counters', { method: 'PUT', body: { facture: Number(next.facture), devis: Number(next.devis) } })
      reloadCounters()
      setSaved(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (!data) return null

  return (
    <form onSubmit={submit}>
      <PageHeader
        title="Paramètres"
        description="Ces informations apparaissent sur les devis et factures. Un document déjà envoyé garde les infos du moment de l’envoi."
        actions={<Button type="submit" disabled={saving}>{saving ? 'Enregistrement…' : saved ? 'Enregistré ✓' : 'Enregistrer'}</Button>}
      />
      <ErrorText>{error}</ErrorText>
      <div className="flex max-w-3xl flex-col gap-6">
        <Card className="gap-5">
          <h2 className="font-semibold">Studio</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Raison sociale" className="sm:col-span-2"><Input {...bind('studio_name')} /></Field>
            <Field label="Adresse" className="sm:col-span-2"><Input {...bind('address_line1')} /></Field>
            <Field label="Ville"><Input {...bind('city')} /></Field>
            <Field label="Code postal"><Input {...bind('postal_code')} /></Field>
            <Field label="Province">
              <NativeSelect {...bind('province')}>
                {Object.entries(provinces).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </NativeSelect>
            </Field>
            <Field label="NEQ"><Input {...bind('neq')} /></Field>
            <Field label="Téléphone"><Input {...bind('phone')} /></Field>
            <Field label="Courriel"><Input type="email" {...bind('email')} /></Field>
            <Field label="Site web" className="sm:col-span-2"><Input {...bind('website')} /></Field>
          </div>
        </Card>

        <Card className="gap-5">
          <div>
            <h2 className="font-semibold">Taxes</h2>
            <p className="text-sm text-muted-foreground">Obligatoires sur une facture taxable : le client en a besoin pour récupérer ses taxes.</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="N° TPS" hint="Ex. 123456789 RT0001"><Input {...bind('gst_number')} /></Field>
            <Field label="N° TVQ" hint="Ex. 1234567890 TQ0001"><Input {...bind('qst_number')} /></Field>
          </div>
        </Card>

        <Card className="gap-5">
          <h2 className="font-semibold">Dépenses</h2>
          <ExpenseSettings kmRate={kmRate} onKmRate={(r) => { setSaved(false); setKmRate(r) }} />
        </Card>

        <Card className="gap-5" id="drive">
          <h2 className="font-semibold">Google Drive</h2>
          <DriveSettings />
        </Card>

        {counters && (
          <Card className="gap-5">
            <div>
              <h2 className="font-semibold">Numérotation {counters.year}</h2>
              <p className="text-sm text-muted-foreground">Le numéro est attribué à l’envoi. Le compteur repart à 01 chaque année ; un numéro déjà utilisé est sauté automatiquement.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Prochaine facture" hint={preview('facture', counters.year, next.facture)}>
                <Input type="number" min={1} className="w-28" value={next.facture} onChange={(e) => { setSaved(false); setNext((n) => ({ ...n, facture: e.target.value })) }} />
              </Field>
              <Field label="Prochain devis" hint={preview('devis', counters.year, next.devis)}>
                <Input type="number" min={1} className="w-28" value={next.devis} onChange={(e) => { setSaved(false); setNext((n) => ({ ...n, devis: e.target.value })) }} />
              </Field>
            </div>
          </Card>
        )}

        <Card className="gap-5">
          <h2 className="font-semibold">Factures</h2>
          <Field label="Délai de paiement (jours)" hint="Sert au suivi des retards dans le portail. Sur la facture, le délai figure dans les conditions."><Input type="number" min={0} className="w-28" {...bind('payment_terms_days')} /></Field>
          <Field label="Notes par défaut"><Textarea rows={2} {...bind('invoice_notes')} /></Field>
          <Field label="Conditions par défaut"><Textarea rows={3} {...bind('invoice_terms')} /></Field>
        </Card>

        <Card className="gap-5">
          <h2 className="font-semibold">Devis</h2>
          <Field label="Validité (jours)"><Input type="number" min={0} className="w-28" {...bind('quote_validity_days')} /></Field>
          <Field label="Notes par défaut"><Textarea rows={2} {...bind('quote_notes')} /></Field>
          <Field label="Conditions de la proposition par défaut"><Textarea rows={8} {...bind('quote_terms')} /></Field>
        </Card>
      </div>
    </form>
  )
}
