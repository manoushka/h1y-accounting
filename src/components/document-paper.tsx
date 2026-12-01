import './document-paper.css'
import { cn } from '@/lib/utils'
import { unitOnDocument, docLabel, formatAmount, formatDate, formatQty, partyLines, type DocLine, type DocType, type Party, type Payment } from '@/lib/documents'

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
  legalFooter?: boolean
  className?: string
}

/** Mise en page d'un devis ou d'une facture, d'après la soumission Anges Québec (grille de 8 colonnes). */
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
  const legal = [seller.neq && `NEQ ${seller.neq}`, seller.gst_number && `TPS ${seller.gst_number}`, seller.qst_number && `TVQ ${seller.qst_number}`].filter(Boolean)

  const lines = (party: Party) => partyLines(party).join('\n')

  return (
    <article className={cn('doc', p.className)}>
      <div className="doc-page">
        {/* En-tête : titre (col. 1) · De + Date (col. Qté) · À (col. Prix unitaire) */}
        <header className="doc-head">
          <h1 className="doc-title doc-c1">
            <span className="doc-title-t is-type">{docLabel[p.type]}</span>
            <span className="doc-title-t">{p.number ?? 'Brouillon'}</span>
          </h1>
          <div className="doc-head-col doc-c2">
            <div className="doc-party">
              <div className="doc-labeled"><span className="doc-label">De</span><span className="doc-t">{seller.name}</span></div>
              <div className="doc-t doc-pre">{lines(seller)}</div>
            </div>
            <div className="doc-labeled"><span className="doc-label">Date</span><span className="doc-t">{p.issueDate?.slice(0, 10) || '—'}</span></div>
          </div>
          <div className="doc-party doc-c2">
            <div className="doc-labeled"><span className="doc-label">À</span><span className="doc-t">{bill.company}</span></div>
            <div className="doc-t doc-pre">{lines(bill)}</div>
          </div>
        </header>

        <div className="doc-content">
          <div className="doc-lines">
            {groups.length === 0 && <div className="doc-t doc-gray">Aucune ligne</div>}
            {groups.map((g, gi) => (
              <section key={gi} className="doc-section">
                <div className="doc-row-flex doc-section-head">
                  <div className="doc-c1 doc-section-t">{g.title || ''}</div>
                  <div className="doc-c2 doc-label">Qté</div>
                  <div className="doc-c3"><span className="doc-label">Prix unitaire</span></div>
                  <div className="doc-c4"><span className="doc-label">Montant</span></div>
                </div>
                {g.items.map((l, i) => (
                  <div key={i} className="doc-row-flex doc-line">
                    <div className="doc-c1 doc-desc">
                      <div className="doc-t">{l.description}</div>
                      {l.details && <div className="doc-t doc-gray doc-pre">{l.details}</div>}
                    </div>
                    <div className="doc-c2 doc-t">
                      {formatQty(l.quantity)}
                      {unitOnDocument(l.unit) ? ` ${unitOnDocument(l.unit)}` : ''}
                    </div>
                    <div className="doc-c3"><span className="doc-t doc-nowrap">{formatAmount(l.unit_price_cents)}</span></div>
                    <div className="doc-c4"><span className="doc-t doc-nowrap">{formatAmount(Math.round(l.quantity * l.unit_price_cents))}</span></div>
                  </div>
                ))}
              </section>
            ))}

            {/* Totaux (colonnes 5 à 8) */}
            <div className="doc-totals">
              <div className="doc-totals-info">
                <div className="doc-pair doc-t"><span>Sous-total</span><span>{formatAmount(p.subtotal)}</span></div>
                {p.taxable ? (
                  <>
                    <div className="doc-pair doc-t"><span>TPS (5 %)</span><span>{formatAmount(p.gst)}</span></div>
                    <div className="doc-pair doc-t"><span>TVQ (9,975 %)</span><span>{formatAmount(p.qst)}</span></div>
                  </>
                ) : (
                  <div className="doc-pair doc-t doc-gray"><span>Taxes</span><span>Non applicables</span></div>
                )}
              </div>
              <div className="doc-total doc-pair doc-total-t"><span>Total</span><span>{formatAmount(p.total)}</span></div>
              {isInvoice && paid > 0 && (
                <div className="doc-totals-info" style={{ borderTop: 0, paddingTop: 0 }}>
                  {p.payments?.map((pay) => (
                    <div key={pay.id} className="doc-pair doc-t doc-gray">
                      <span>Paiement du {formatDate(pay.paid_on)}</span>
                      <span>−{formatAmount(pay.amount_cents)}</span>
                    </div>
                  ))}
                  <div className="doc-pair doc-t" style={{ fontWeight: 600 }}><span>Solde dû</span><span>{formatAmount(p.total - paid)}</span></div>
                </div>
              )}
              {!isInvoice && p.depositPct ? (
                <div className="doc-t doc-gray">Acompte de {p.depositPct} % à l’acceptation : {formatAmount(Math.round((p.total * p.depositPct) / 100))} (taxes incluses)</div>
              ) : null}
              {p.acceptedAt && <div className="doc-t">Accepté par {p.acceptedName} le {formatDate(p.acceptedAt)}.</div>}
            </div>
          </div>

          {/* Pied de page : un seul gris */}
          {(p.notes || p.terms || (p.legalFooter && legal.length > 0)) && (
            <footer className="doc-footer">
              {p.notes && (
                <div className="doc-foot-block">
                  <div className="doc-foot-t is-title">Notes</div>
                  <div className="doc-foot-t">{p.notes}</div>
                </div>
              )}
              {p.terms && (
                <div className="doc-foot-block">
                  <div className="doc-foot-t is-title">{isInvoice ? 'Conditions' : 'Conditions de la proposition'}</div>
                  <div className="doc-foot-t">{p.terms}</div>
                </div>
              )}
              {p.legalFooter && legal.length > 0 && <div className="doc-foot-t">{legal.join(' · ')}</div>}
            </footer>
          )}
        </div>
      </div>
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
    show_legal_footer?: number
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
    legalFooter: doc.show_legal_footer === undefined ? doc.type === 'facture' : !!doc.show_legal_footer,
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
