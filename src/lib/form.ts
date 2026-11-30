import { useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router'
import { api } from '@/lib/api'

type Values = Record<string, string | number | boolean | null>

/** État d'un formulaire + enregistrement (création ou modification). */
export function useResourceForm<T extends Values>(opts: { initial: T; endpoint: string; id?: string; detailPath: (id: number | string) => string }) {
  const [values, setValues] = useState<T>(opts.initial)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const navigate = useNavigate()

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
      if (opts.id) {
        await api(`${opts.endpoint}/${opts.id}`, { method: 'PATCH', body: values })
        navigate(opts.detailPath(opts.id))
      } else {
        const row = await api<{ id: number }>(opts.endpoint, { method: 'POST', body: values })
        navigate(opts.detailPath(row.id))
      }
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return { values, setValues, bind, set, submit, error, saving }
}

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
