/** « 1 234,56 » ou « 1234.56 » → cents. Vide ou invalide → 0. */
export const toCents = (s: string | number | null | undefined) => {
  const n = Number(String(s ?? '').replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

/** cents → « 1234,5 » pour un champ de saisie (vide si 0 et `blankZero`). */
export const fromCents = (c: number | null | undefined, blankZero = false) => {
  if (c == null || (blankZero && c === 0)) return ''
  return (c / 100).toFixed(2).replace(/\.00$/, '').replace('.', ',')
}
