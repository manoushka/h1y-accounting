import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, NativeSelect, Textarea } from '@/components/ui/input'
import { ErrorText, Field, PageHeader } from '@/components/page'
import { api, useApi } from '@/lib/api'
import { provinces } from '@/lib/labels'

type S = Record<string, string | null>

export function SettingsPage() {
  const { data } = useApi<S>('/settings')
  const [v, setV] = useState<S>({})
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (data) setV(data)
  }, [data])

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
      setV(await api<S>('/settings', { method: 'PUT', body: v }))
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
          <h2 className="font-semibold">Factures</h2>
          <Field label="Délai de paiement (jours)"><Input type="number" min={0} className="w-28" {...bind('payment_terms_days')} /></Field>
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
