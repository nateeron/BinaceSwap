import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = dirname(fileURLToPath(import.meta.url))
try {
  for (const line of readFileSync(resolve(root, '.env'), 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, '')
  }
} catch {}

const port = Number(process.env.MARGIN_API_PORT || 8787)
const key = process.env.BINANCE_API_KEY
const secret = process.env.BINANCE_API_SECRET
const server = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', 'http://localhost:5173')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }
  if (req.method !== 'GET' || req.url !== '/api/cross-margin/pairs') {
    res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'Not found' }))
  }
  if (!key || !secret) {
    res.writeHead(503, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify({ error: 'Add read-only BINANCE_API_KEY and BINANCE_API_SECRET to .env to load Cross Margin eligible pairs.' }))
  }
  try {
    const params = new URLSearchParams({ timestamp: String(Date.now()), recvWindow: '5000' })
    params.set('signature', createHmac('sha256', secret).update(params.toString()).digest('hex'))
    const response = await fetch('https://api.binance.com/sapi/v1/margin/allPairs?' + params, { headers: { 'X-MBX-APIKEY': key } })
    const body = await response.text()
    res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(body)
  } catch (error) {
    res.writeHead(502, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Could not reach Binance Margin API.' }))
  }
})
server.listen(port, '127.0.0.1', () => console.log('Cross Margin pair proxy listening on http://127.0.0.1:' + port))
