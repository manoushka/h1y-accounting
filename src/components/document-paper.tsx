import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { docLabel, formatAmount, formatDate, formatQty, partyLines, type DocLine, type DocType, type Party, type Payment } from '@/lib/documents'

export type PaperProps = {
  type: DocType
  number: string | null
  title: string | null
  issueDate: string | null
  dueDate?: string | null
  validUntil?: string | null
  seller: Party | null
  billTo: Party | null
  lines: DocLine[]
  taxable: boolean
  subtotal: number
  gst: number
  qst: number
  total: number
  payments?: Payment[]
  paid?: number
  notes: string | null
  terms: string | null
  depositPct?: number | null
  acceptedAt?: string | null
  acceptedName?: string | null
  className?: string
}

function Label({ children }: { children: ReactNode }) {
  return <div className="text-[10px] leading-4 text-neutral-400">{children}</div>
}

function ColHead() {
  return (
    <>
      <div className="text-right text-[10px] text-neutral-400 sm:text-left">Qté</div>
      <div className="hidden text-right text-[10px] text-neutral-400 sm:block">Prix unitaire</div>
      <div className="text-right text-[10px] text-neutral-400">Montant</div>
    </>
  )
}

const grid = 'grid grid-cols-[1fr_4rem_6rem] gap-x-4 sm:grid-cols-[1fr_5rem_7rem_7rem]'

/** Mise en page d'un devis ou d'une facture, inspirée du devis Anges Québec. */
export function DocumentPaper(p: PaperProps) {
  // Regroupe les lignes par section (les lignes avant la 1re section forment un groupe sans titre).
  const groups: { title: string | null; items: DocLine[] }[] = []
  for (const l of p.lines) {
    if (l.kind === 'section') groups.push({ title: l.description, items: [] })
    else {
      if (!groups.length) groups.push({ title: null, items: [] })
      groups[groups.length - 1].items.push(l)
    }
  }
  const seller = p.seller ?? {}
  const bill = p.billTo ?? {}
  const paid = p.paid ?? 0
  const isInvoice = p.type === 'facture'

  return (
    <article className={cn('bg-white px-6 py-8 text-[13px] leading-snug text-neutral-900 sm:px-12 sm:py-12', p.className)}>
      {/* En-tête */}
      <header className="grid gap-8 sm:grid-cols-[1fr_1.2fr]">
        <div className="min-w-0">
          <div className="text-3xl font-semibold tracking-tight text-neutral-400 sm:text-[2.5rem] sm:leading-tight">{docLabel[p.type]}</div>
          <div className="text-3xl font-semibold tracking-tight whitespace-nowrap sm:text-[2.5rem] sm:leading-tight">{p.number ? `N°${p.number}` : 'Brouillon'}</div>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 text-[12px]">
          <div className="flex gap-2">
            <Label>De</Label>
            <div>
              <div className="font-medium">{seller.name}</div>
              {partyLines(seller).map((l) => <div key={l}>{l}</div>)}
              {seller.neq && <div className="text-neutral-500">NEQ {seller.neq}</div>}
              {seller.phone && <div className="text-neutral-500">{seller.phone}</div>}
              {seller.email && <div className="text-neutral-500">{seller.email}</div>}
            </div>
          </div>
          <div className="flex gap-2">
            <Label>À</Label>
            <div>
              <div className="font-medium">{bill.company}</div>
              {bill.contact_name && <div>{bill.contact_name}</div>}
              {partyLines(bill).map((l) => <div key={l}>{l}</div>)}
              {bill.email && <div className="text-neutral-500">{bill.email}</div>}
            </div>
          </div>
          <div className="flex gap-2">
            <Label>Date</Label>
            <div>{formatDate(p.issueDate) || '—'}</div>
          </div>
          {isInvoice ? (
            <div className="flex gap-2">
              <Label>Échéance</Label>
              <div>{formatDate(p.dueDate) || '—'}</div>
            </div>
          ) : (
            <div className="flex gap-2">
              <Label>Valide jusqu’au</Label>
              <div>{formatDate(p.validUntil) || '—'}</div>
            </div>
          )}
        </div>
      </header>

      {p.title && (
        <div className="mt-12 flex gap-2">
          <Label>Mandat</Label>
          <div className="text-base font-medium">{p.title}</div>
        </div>
      )}

      {/* Lignes */}
      <section className="mt-10 flex flex-col gap-8">
        {groups.length === 0 && <div className="py-8 text-center text-neutral-400">Aucune ligne</div>}
        {groups.map((g, gi) => (
          <div key={gi} className="break-inside-avoid-page">
            <div className={cn(grid, 'items-end border-b-2 border-neutral-900 pb-2')}>
              <div className="text-xl font-semibold tracking-tight sm:text-2xl">{g.title ?? (gi === 0 ? 'Services' : '')}</div>
              <ColHead />
            </div>
            {g.items.map((l, i) => (
              <div key={i} className={cn(grid, 'break-inside-avoid border-b border-neutral-200 py-3')}>
                <div>
                  <div>{l.description}</div>
                  {l.details && <div className="mt-0.5 whitespace-pre-line text-neutral-500">{l.details}</div>}
                </div>
                <div className="text-right whitespace-nowrap sm:text-left">
                  {formatQty(l.quantity)}
                  {l.unit ? ` ${l.unit}` : ''}
                </div>
                <div className="hidden whitespace-nowrap text-right sm:block">{formatAmount(l.unit_price_cents)}</div>
                <div className="text-right whitespace-nowrap tabular-nums">{formatAmount(Math.round(l.quantity * l.unit_price_cents))}</div>
              </div>
            ))}
          </div>
        ))}
      </section>

      {/* Totaux */}
      <section className="mt-8 ml-auto w-full break-inside-avoid sm:w-1/2">
        <dl className="flex flex-col gap-1.5 text-[12px]">
          <div className="flex justify-between"><dt>Sous-total</dt><dd className="tabular-nums">{formatAmount(p.subtotal)}</dd></div>
          {p.taxable ? (
            <>
              <div className="flex justify-between"><dt>TPS (5 %)</dt><dd className="tabular-nums">{formatAmount(p.gst)}</dd></div>
              <div className="flex justify-between"><dt>TVQ (9,975 %)</dt><dd className="tabular-nums">{formatAmount(p.qst)}</dd></div>
            </>
          ) : (
            <div className="flex justify-between text-neutral-500"><dt>Taxes</dt><dd>Non applicables</dd></div>
          )}
        </dl>
        <div className="mt-3 flex items-baseline justify-between border-t-2 border-neutral-900 pt-3">
          <span className="text-2xl font-semibold tracking-tight">Total</span>
          <span className="text-2xl font-semibold tracking-tight tabular-nums">{formatAmount(p.total)}</span>
        </div>
        {isInvoice && paid > 0 && (
          <dl className="mt-3 flex flex-col gap-1.5 text-[12px]">
            {p.payments?.map((pay) => (
              <div key={pay.id} className="flex justify-between text-neutral-500">
                <dt>Paiement du {formatDate(pay.paid_on)}</dt>
                <dd className="tabular-nums">−{formatAmount(pay.amount_cents)}</dd>
              </div>
            ))}
            <div className="flex justify-between font-semibold"><dt>Solde dû</dt><dd className="tabular-nums">{formatAmount(p.total - paid)}</dd></div>
          </dl>
        )}
        {!isInvoice && p.depositPct ? (
          <div className="mt-3 text-[12px] text-neutral-500">
            Acompte de {p.depositPct} % à l’acceptation : {formatAmount(Math.round((p.total * p.depositPct) / 100))} (taxes incluses)
          </div>
        ) : null}
      </section>

      {p.acceptedAt && (
        <div className="mt-8 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-[12px] text-emerald-900">
          Accepté par <strong>{p.acceptedName}</strong> le {formatDate(p.acceptedAt)}.
        </div>
      )}

      {/* Notes et conditions */}
      {(p.notes || p.terms) && (
        <footer className="mt-12 flex flex-col gap-4 border-t border-neutral-200 pt-6 text-[11px] leading-relaxed text-neutral-500">
          {p.notes && (
            <div>
              <span className="font-semibold">Notes : </span>
              <span className="whitespace-pre-line">{p.notes}</span>
            </div>
          )}
          {p.terms && (
            <div>
              <div className="mb-1 font-semibold">{isInvoice ? 'Conditions' : 'Conditions de la proposition'}</div>
              <div className="whitespace-pre-line">{p.terms}</div>
            </div>
          )}
        </footer>
      )}
      {(seller.gst_number || seller.qst_number) && (
        <div className="mt-6 text-[10px] text-neutral-400">
          {[seller.gst_number && `TPS : ${seller.gst_number}`, seller.qst_number && `TVQ : ${seller.qst_number}`].filter(Boolean).join(' · ')}
        </div>
      )}
    </article>
  )
}

/** Construit les props du document à partir d'un document chargé (+ paramètres pour un brouillon). */
export function paperFromDoc(
  doc: {
    type: DocType
    number: string | null
    title: string | null
    issue_date: string | null
    due_date?: string | null
    valid_until?: string | null
    seller?: string | null
    bill_to?: string | null
    lines: DocLine[]
    taxable: number
    subtotal_cents: number
    gst_cents: number
    qst_cents: number
    total_cents: number
    payments?: Payment[]
    paid_cents?: number
    notes: string | null
    terms: string | null
    deposit_pct?: number | null
    accepted_at?: string | null
    accepted_name?: string | null
  },
  fallback?: { seller?: Party | null; billTo?: Party | null },
): PaperProps {
  const parse = (s?: string | null) => {
    try {
      return s ? (JSON.parse(s) as Party) : null
    } catch {
      return null
    }
  }
  return {
    type: doc.type,
    number: doc.number,
    title: doc.title,
    issueDate: doc.issue_date,
    dueDate: doc.due_date,
    validUntil: doc.valid_until,
    seller: parse(doc.seller) ?? fallback?.seller ?? null,
    billTo: parse(doc.bill_to) ?? fallback?.billTo ?? null,
    lines: doc.lines,
    taxable: !!doc.taxable,
    subtotal: doc.subtotal_cents,
    gst: doc.gst_cents,
    qst: doc.qst_cents,
    total: doc.total_cents,
    payments: doc.payments,
    paid: doc.paid_cents,
    notes: doc.notes,
    terms: doc.terms,
    depositPct: doc.deposit_pct,
    acceptedAt: doc.accepted_at,
    acceptedName: doc.accepted_name,
  }
}

/** Coordonnées du studio depuis les paramètres (pour l'aperçu d'un brouillon). */
export function sellerFromSettings(s: Record<string, string | null> | undefined): Party | null {
  if (!s) return null
  return {
    name: s.studio_name, address_line1: s.address_line1, address_line2: s.address_line2, city: s.city, province: s.province,
    postal_code: s.postal_code, country: s.country, neq: s.neq, phone: s.phone, email: s.email, website: s.website,
    gst_number: s.gst_number, qst_number: s.qst_number,
  }
}
