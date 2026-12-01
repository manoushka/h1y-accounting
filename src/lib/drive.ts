import { api } from '@/lib/api'

export type DriveStatus = {
  connected: boolean
  email: string | null
  folder_id: string | null
  folder_name: string | null
  api_key: string | null
  app_id: string
}

type PickerDoc = { id: string; name: string }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type G = any

let gapiReady: Promise<void> | null = null

/** Charge l'API Google Picker (une fois). */
function loadPicker(): Promise<void> {
  if (gapiReady) return gapiReady
  gapiReady = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://apis.google.com/js/api.js'
    s.onload = () => (window as G).gapi.load('picker', { callback: () => resolve(), onerror: () => reject(new Error('Picker indisponible')) })
    s.onerror = () => {
      gapiReady = null
      reject(new Error('Impossible de charger Google Picker'))
    }
    document.head.appendChild(s)
  })
  return gapiReady
}

/** Ouvre le sélecteur Google pour choisir le dossier du studio. */
export async function pickFolder(status: DriveStatus): Promise<PickerDoc | null> {
  if (!status.api_key) throw new Error('Clé API Google manquante.')
  const [{ access_token }] = await Promise.all([api<{ access_token: string }>('/drive/token'), loadPicker()])
  const google = (window as G).google
  return new Promise((resolve) => {
    const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(true)
      .setMimeTypes('application/vnd.google-apps.folder')
    const picker = new google.picker.PickerBuilder()
      .setTitle('Dossier du studio pour les pièces jointes')
      .setLocale('fr')
      .addView(view)
      .addView(new google.picker.DocsView(google.picker.ViewId.FOLDERS).setEnableDrives(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder'))
      .setOAuthToken(access_token)
      .setDeveloperKey(status.api_key)
      .setAppId(status.app_id)
      .setCallback((data: G) => {
        if (data.action === google.picker.Action.PICKED) resolve({ id: data.docs[0].id, name: data.docs[0].name })
        else if (data.action === google.picker.Action.CANCEL) resolve(null)
      })
      .build()
    picker.setVisible(true)
  })
}

/** Envoie un fichier comme pièce jointe d'une dépense. */
export async function uploadExpenseFile(expenseId: number, file: File) {
  const body = new FormData()
  body.append('file', file)
  const res = await fetch(`/api/expenses/${expenseId}/file`, { method: 'POST', body })
  const data = (await res.json().catch(() => ({}))) as { error?: string; file_name?: string; file_url?: string }
  if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`)
  return data
}
