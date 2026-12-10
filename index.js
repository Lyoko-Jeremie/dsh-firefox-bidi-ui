/**
 * Host half of the Firefox BiDi session button.
 *
 * Two same-origin routes on the composition's `webServer`:
 * - GET  /plugin/firefox-bidi/status     reads `firefox_bidi_status`
 * - POST /plugin/firefox-bidi/disconnect calls `firefox_bidi_close_session`
 *
 * Both ask `ctx.connection.requestRejection` first: its Host/Origin fence and
 * browser authentication run before any MCP tool is reached, so a cross-site
 * page cannot read the status or end the user's session.
 */

const STATUS_PATH = '/plugin/firefox-bidi/status'
const DISCONNECT_PATH = '/plugin/firefox-bidi/disconnect'
const STATUS_TOOL = 'mcp__firefox-bidi__firefox_bidi_status'
const CLOSE_TOOL = 'mcp__firefox-bidi__firefox_bidi_close_session'
const TOOL_TIMEOUT_MS = 10_000

/** Cordis function-plugin name. */
export const name = 'firefox-bidi-ui'

/** The route carrier, the trust fence, and the tool dispatcher. */
export const inject = ['webServer', 'connection', 'tools']

/**
 * Write one JSON body and close the response.
 * @param {import('node:http').ServerResponse} res - response to complete.
 * @param {number} status - HTTP status code.
 * @param {unknown} payload - JSON-serializable body.
 * @returns {void}
 */
function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

/** @param {unknown} error @returns {string} */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Run one MCP tool outside any Agent turn and return its text projection.
 * @param {import('@deepseek-ai/cordis').Context} ctx - host context with `tools`.
 * @param {string} toolName - registered tool name.
 * @returns {Promise<string>} the tool's text content.
 */
async function callTool(ctx, toolName) {
  const batch = await ctx.tools.execute({
    calls: [{ type: 'tool-call', id: `firefox-bidi-ui-${Date.now()}`, name: toolName, arguments: '{}' }],
    signal: AbortSignal.timeout(TOOL_TIMEOUT_MS),
  })
  const settled = batch.results[0]
  if (settled === undefined) {
    throw new Error(`tool ${toolName} returned no result`)
  }
  const text = (settled.result.content ?? [])
    .filter(part => part.type === 'text')
    .map(part => part.text)
    .join('\n')
  if (settled.result.isError) {
    throw new Error(text || `tool ${toolName} failed`)
  }
  return text
}

/**
 * Register the status and disconnect routes.
 * @param {import('@deepseek-ai/cordis').Context} ctx - host context.
 * @returns {void}
 */
export function apply(ctx) {
  /**
   * Apply the composition's trust fence.
   * @param {import('node:http').IncomingMessage} req - incoming request.
   * @param {import('node:http').ServerResponse} res - response to reject.
   * @returns {boolean} whether the request was rejected.
   */
  const rejected = (req, res) => {
    const rejection = ctx.connection.requestRejection(req)
    if (rejection === undefined) {
      return false
    }
    res.statusCode = rejection
    res.end()
    return true
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: STATUS_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) {
        return
      }
      if (req.method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'method not allowed' })
        return
      }
      try {
        const text = await callTool(ctx, STATUS_TOOL)
        // The tool always answers JSON; a non-JSON body means the server
        // contract changed, which is reported instead of guessed at.
        const status = JSON.parse(text)
        sendJson(res, 200, { ok: true, status })
      } catch (error) {
        sendJson(res, 200, { ok: false, error: messageOf(error) })
      }
    },
  }), 'firefox-bidi-ui: GET status route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: DISCONNECT_PATH,
    handler: async (req, res) => {
      if (rejected(req, res)) {
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method not allowed' })
        return
      }
      try {
        const text = await callTool(ctx, CLOSE_TOOL)
        sendJson(res, 200, { ok: true, message: text })
      } catch (error) {
        sendJson(res, 200, { ok: false, error: messageOf(error) })
      }
    },
  }), 'firefox-bidi-ui: POST disconnect route')
}
