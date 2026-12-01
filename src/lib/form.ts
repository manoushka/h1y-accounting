import { useEffect, useState, type ChangeEvent } from 'react'
import { api } from '@/lib/api'

type Values = Record<string, string | number | boolean | null>

/** Remplit le formulaire avec une fiche chargée, en ne gardant que les champs du formulaire. */
export function pick<T extends Values>(initial: T, row: Record<string, unknown>): T {
  const out = { ...initial }
  for (const k of Object.keys(initial) as (keyof T)[]) {
    if (row[k as string] !== undefined) out[k] = row[k as string] as T[keyof T]
  }
  return out
}

export async function confirmDelete(endpoint: string, label: string) {
  if (!window.confirm(`Supprimer ${label} ? Cette action est définitive.`)) return false
  await api(endpoint, { method: 'DELETE' })
  return true
}

/** Formulaire dans un panneau latéral : se remplit à l'ouverture, enregistre puis ferme. */
export function useSheetForm<T extends Values>(opts: {
  open: boolean
  initial: T
  row?: Record<string, unknown>
  endpoint: string
  onClose: () => void
  onSaved: (id: number) => void
}) {
  const { open, initial, row, endpoint, onClose, onSaved } = opts
  const [values, setValues] = useState<T>(initial)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setError(null)
    setSaving(false)
    setValues(row ? pick(initial, row) : initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row])

  const bind = (key: keyof T & string) => ({
    name: key,
    value: values[key] == null ? '' : String(values[key]),
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setValues((v) => ({ ...v, [key]: e.target.value })),
  })
  const set = (key: keyof T & string, value: T[keyof T]) => setValues((v) => ({ ...v, [key]: value }))

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const id = row?.id as number | undefined
      const saved = id
        ? (await api(`${endpoint}/${id}`, { method: 'PATCH', body: values }), id)
        : (await api<{ id: number }>(endpoint, { method: 'POST', body: values })).id
      onClose()
      onSaved(saved)
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return { values, bind, set, submit, error, saving }
}
