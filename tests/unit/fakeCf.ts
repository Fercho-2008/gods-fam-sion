// Cloudflare de mentira: el almacén (KV) en un Map, con los mismos caminos y respuestas que el de verdad
export function fakeCf(opts: { deny?: boolean } = {}) {
  const kv = new Map<string, string>()
  const spaces: { id: string; title: string }[] = []
  const calls: string[] = []
  const f = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    calls.push(method + ' ' + url.replace(/^.*\/accounts\/[^/]+/, ''))
    if (opts.deny) return new Response('{"success":false}', { status: 403 })
    if (url.includes('/storage/kv/namespaces?')) return Response.json({ success: true, result: spaces })
    if (url.endsWith('/storage/kv/namespaces') && method === 'POST') {
      const ns = { id: 'ns' + (spaces.length + 1), title: JSON.parse(String(init.body)).title }
      spaces.push(ns)
      return Response.json({ success: true, result: ns })
    }
    const m = url.match(/namespaces\/([^/]+)\/values\/(.+)$/)
    if (m && method === 'PUT') {
      // como el de verdad: solo acepta el formulario con «value» (con texto suelto respondía 404)
      if (!(init.body instanceof FormData)) return new Response('{"success":false}', { status: 404 })
      kv.set(m[1] + '/' + m[2], String(init.body.get('value')))
      return Response.json({ success: true })
    }
    if (m) return kv.has(m[1] + '/' + m[2]) ? new Response(kv.get(m[1] + '/' + m[2])) : new Response('not found', { status: 404 })
    return new Response('?', { status: 400 })
  }) as unknown as typeof fetch
  return { f, kv, calls, spaces }
}
export const KEY = { account: 'c'.repeat(32), token: 't'.repeat(40) }
