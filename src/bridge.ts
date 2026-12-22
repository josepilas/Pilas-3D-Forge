/** The complete local automation surface. No scripts, filesystem paths or URLs. */
export type Request =
  | { action: 'inspect' }
  | { action: 'schema' }
  | { action: 'capture'; view?: string }
  | { action: 'apply'; revision: number; commands: unknown[] }
  | { action: 'dsl'; source: string; revision: number; dryRun?: boolean; parameters?: Record<string, number> }
  | { action: 'undo' | 'redo'; revision: number }
  | { action: 'select' | 'focus'; id: string | null }
  | { action: 'view'; view: string }
  | { action: 'pick'; u: number; v: number }
  | { action: 'verify'; spec?: unknown }

export type BridgeStatus = 'connecting' | 'connected' | 'disconnected' | 'error'

/** Connect only on explicit user action. Never save a pairing code or reconnect automatically. */
export function connectBridge(
  code: string,
  handler: (request: Request) => Promise<unknown>,
  onStatus: (status: BridgeStatus) => void,
): () => void {
  const match = /^(\d{4,5}):([a-f0-9]{32})([a-f0-9]{32})$/.exec(code.trim())
  if (!match || Number(match[1]) < 1024 || Number(match[1]) > 65535) {
    throw new Error('Cole o código completo fornecido por forge_pairing.')
  }
  if (typeof location !== 'undefined' && !['127.0.0.1', 'localhost'].includes(location.hostname)) {
    throw new Error('Use o editor local em 127.0.0.1 ou localhost para parear.')
  }

  // Only the first random secret leaves this tab. The listener must supply the
  // second one before it can read the scene, even if an old port was reused.
  const [, port, secret, proof] = match
  const socket = new WebSocket(`ws://127.0.0.1:${port}/forge`, `pilas.${secret}`)
  let ready = false
  let stopped = false
  const timer = setTimeout(() => stop('error'), 8000)

  function stop(status: 'disconnected' | 'error') {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    socket.close()
    onStatus(status)
  }

  socket.onerror = () => stop('error')
  socket.onclose = () => stop(ready ? 'disconnected' : 'error')
  socket.onmessage = async ({ data }) => {
    if (stopped) return
    try {
      if (typeof data !== 'string' || data.length > 1024 * 1024) return stop('error')
      if (!ready) {
        if (data !== proof) return stop('error')
        clearTimeout(timer)
        ready = true
        onStatus('connected')
        return
      }

      const { id, request } = JSON.parse(data)
      if (!Number.isSafeInteger(id) || typeof request?.action !== 'string') return stop('error')
      let reply: string
      try {
        const result = await handler(request)
        reply = JSON.stringify({ id, result })
      } catch (e) {
        reply = JSON.stringify({ id, error: e instanceof Error ? e.message : 'Editor command failed.' })
      }
      if (!stopped && socket.readyState === WebSocket.OPEN) socket.send(reply)
    } catch {
      stop('error')
    }
  }
  onStatus('connecting')
  return () => stop('disconnected')
}
