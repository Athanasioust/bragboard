import { useRef, useState } from 'react'
import { Download, FileJson, FileSpreadsheet, Upload } from 'lucide-react'
import { useData, type ExportPayload } from '../state/DataContext'
import { download, parseImport, previewImport, sessionsToCsv, toExportPayload, type ImportPreview } from '../lib/exportImport'
import { todayISO } from '../lib/date'
import { ConfirmDialog, ErrorText, errorMessage } from './ui'

export function DataTools() {
  const { data, isAdmin, importData } = useData()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ payload: ExportPayload; preview: ImportPreview[]; name: string } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  async function onFile(file: File) {
    setError(null)
    setDone(null)
    try {
      const payload = parseImport(await file.text())
      setPending({ payload, preview: previewImport(data, payload), name: file.name })
    } catch (e) {
      setError(errorMessage(e))
      setPending(null)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function runImport() {
    if (!pending) return
    setBusy(true)
    try {
      await importData(pending.payload)
      setDone(`Imported ${pending.payload.sessions.length} games from ${pending.name}.`)
      setPending(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <section className="card flex flex-col gap-3">
      <div>
        <div className="font-bold">Your data</div>
        <div className="muted text-sm">
          {data.players.length} players · {data.games.length} games · {data.sessions.length} plays
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          className="btn-secondary"
          onClick={() => download(`bragboard-${todayISO()}.json`, JSON.stringify(toExportPayload(data), null, 2), 'application/json')}
        >
          <FileJson size={16} /> Export JSON
        </button>
        <button className="btn-secondary" onClick={() => download(`bragboard-sessions-${todayISO()}.csv`, sessionsToCsv(data), 'text/csv')}>
          <FileSpreadsheet size={16} /> Export CSV
        </button>
      </div>

      {isAdmin && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])}
          />
          <button className="btn-secondary" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Import JSON
          </button>
        </>
      )}

      <ErrorText>{error}</ErrorText>
      {done && <div className="rounded-xl bg-green-500/10 px-3 py-2 text-sm text-green-600 dark:text-green-400">{done}</div>}

      {pending && (
        <div className="animate-fade-up rounded-xl border border-brand-500/40 bg-brand-500/5 p-3">
          <div className="mb-2 text-sm font-bold">Preview: {pending.name}</div>
          <table className="w-full text-sm">
            <thead className="muted text-left text-xs">
              <tr>
                <th className="font-semibold"></th>
                <th className="text-right font-semibold">In file</th>
                <th className="text-right font-semibold">New</th>
                <th className="text-right font-semibold">Overwrite</th>
              </tr>
            </thead>
            <tbody>
              {pending.preview.map((p) => (
                <tr key={p.table}>
                  <td className="py-0.5 font-semibold">{p.table}</td>
                  <td className="text-right tabular-nums">{p.total}</td>
                  <td className="text-right tabular-nums text-green-600 dark:text-green-400">{p.added}</td>
                  <td className="text-right tabular-nums text-amber-600 dark:text-amber-400">{p.updated}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted mt-2 text-xs">Rows with the same id are overwritten. Nothing is deleted.</p>
          <div className="mt-3 flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setPending(null)}>Cancel</button>
            <button className="btn-primary" onClick={() => setConfirming(true)}>
              <Download size={16} /> Import
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title="Import this data?"
        message={pending ? `This adds or overwrites ${pending.payload.sessions.length} games, ${pending.payload.players.length} players and ${pending.payload.games.length} games in the collection.` : ''}
        confirmLabel="Import"
        danger={false}
        busy={busy}
        onConfirm={runImport}
        onCancel={() => setConfirming(false)}
      />
    </section>
  )
}
