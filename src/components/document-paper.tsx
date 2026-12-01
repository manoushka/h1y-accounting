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

  return (
    <article className={cn('doc', p.className)}>
      <div className="doc-page">
        {/* En-tête */}
        <header className="doc-grid">
          <h1 className="doc-title">
            <span className="doc-gray">{docLabel[p.type]}</span>
            <span className="doc-title-num">{p.number ?? 'Brouillon'}</span>
          </h1>
          <div className="doc-from">
            <div><span className="doc-label">De</span>{seller.name}</div>
            <div className="doc-party-addr">{partyLines(seller).map((l) => <div key={l}>{l}</div>)}</div>
          </div>
          <div className="doc-to">
            <div><span className="doc-label">À</span>{bill.company}</div>
            <div className="doc-party-addr">{partyLines(bill).map((l) => <div key={l}>{l}</div>)}</div>
          </div>
          <div className="doc-date">
            <span className="doc-label">Date</span>
            {formatDate(p.issueDate) || '—'}
          </div>
        </header>

        {/* Lignes */}
        <section className="doc-lines">
          {groups.length === 0 && <div className="doc-gray" style={{ padding: '2rem 0', textAlign: 'center' }}>Aucune ligne</div>}
          {groups.map((g, gi) => (
            <div key={gi} className="doc-group">
              <div className="doc-grid doc-section">
                <div className="doc-section-title">{g.title || ''}</div>
                <div className="doc-qty doc-label">Qté</div>
                <div className="doc-price doc-label">Prix unitaire</div>
                <div className="doc-amount doc-label">Montant</div>
              </div>
              {g.items.map((l, i) => (
                <div key={i} className="doc-grid doc-row">
                  <div className="doc-desc">
                    <div>{l.description}</div>
                    {l.details && <div className="doc-details">{l.details}</div>}
                  </div>
                  <div className="doc-qty">
                    {formatQty(l.quantity)}
                    {unitOnDocument(l.unit) ? ` ${unitOnDocument(l.unit)}` : ''}
                  </div>
                  <div className="doc-price">{formatAmount(l.unit_price_cents)}</div>
                  <div className="doc-amount">{formatAmount(Math.round(l.quantity * l.unit_price_cents))}</div>
                </div>
              ))}
            </div>
          ))}
        </section>

        {/* Totaux */}
        <section className="doc-grid doc-totals">
          <div className="doc-totals-box">
            <div className="doc-totals-info">
              <div className="doc-line"><span>Sous-total</span><span>{formatAmount(p.subtotal)}</span></div>
              {p.taxable ? (
                <>
                  <div className="doc-line"><span>TPS (5 %)</span><span>{formatAmount(p.gst)}</span></div>
                  <div className="doc-line"><span>TVQ (9,975 %)</span><span>{formatAmount(p.qst)}</span></div>
                </>
              ) : (
                <div className="doc-line doc-gray"><span>Taxes</span><span>Non applicables</span></div>
              )}
            </div>
            <div className="doc-total"><span>Total</span><span>{formatAmount(p.total)}</span></div>
            {((isInvoice && paid > 0) || (!isInvoice && p.depositPct) || p.acceptedAt) && (
              <div className="doc-totals-after">
                {isInvoice && paid > 0 && (
                  <>
                    {p.payments?.map((pay) => (
                      <div key={pay.id} className="doc-line doc-gray">
                        <span>Paiement du {formatDate(pay.paid_on)}</span>
                        <span>−{formatAmount(pay.amount_cents)}</span>
                      </div>
                    ))}
                    <div className="doc-line" style={{ fontWeight: 600 }}><span>Solde dû</span><span>{formatAmount(p.total - paid)}</span></div>
                  </>
                )}
                {!isInvoice && p.depositPct ? (
                  <div className="doc-gray">Acompte de {p.depositPct} % à l’acceptation : {formatAmount(Math.round((p.total * p.depositPct) / 100))} (taxes incluses)</div>
                ) : null}
                {p.acceptedAt && <div>Accepté par {p.acceptedName} le {formatDate(p.acceptedAt)}.</div>}
              </div>
            )}
          </div>
        </section>

        {/* Pied de page : un seul gris */}
        {(p.notes || p.terms || (p.legalFooter && legal.length > 0)) && (
          <footer className="doc-footer">
            {p.notes && (
              <div>
                <strong>Notes</strong>
                <span style={{ whiteSpace: 'pre-line' }}>{p.notes}</span>
              </div>
            )}
            {p.terms && (
              <div>
                <strong>{isInvoice ? 'Conditions' : 'Conditions de la proposition'}</strong>
                <div style={{ whiteSpace: 'pre-line' }}>{p.terms}</div>
              </div>
            )}
            {p.legalFooter && legal.length > 0 && <div>{legal.join(' · ')}</div>}
          </footer>
        )}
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
