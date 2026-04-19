/**
 * prova-vscode — verify AI reasoning chains from the editor.
 *
 * Adds commands that POST the selected text (or clipboard) to the Prova API,
 * render the verdict in a status bar item, and surface INVALID reasoning as
 * a diagnostic under the selection so the failing step is visible inline.
 */

import * as vscode from 'vscode'
import * as https from 'https'
import * as http from 'http'
import { URL } from 'url'

type Verdict = 'VALID' | 'INVALID'

interface Failure {
  type: string
  location?: string
  description?: string
  step_index?: number
  step_text?: string
}

interface Certificate {
  certificate_id: string
  verdict: Verdict
  confidence_score: number
  certificate_url: string
  prova_version?: string
  validator_version?: string
  failure?: Failure
}

const API_KEY_SECRET = 'prova.apiKey'
const LAST_CERT_KEY = 'prova.lastCertificate'

let statusBar: vscode.StatusBarItem
let diagnostics: vscode.DiagnosticCollection
let lastCertificateUrl: string | undefined

export function activate(context: vscode.ExtensionContext): void {
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100)
  statusBar.text = '$(shield) Prova'
  statusBar.tooltip = 'Verify the selected reasoning with Prova'
  statusBar.command = 'prova.verifySelection'
  statusBar.show()
  context.subscriptions.push(statusBar)

  diagnostics = vscode.languages.createDiagnosticCollection('prova')
  context.subscriptions.push(diagnostics)

  const stored = context.globalState.get<string>(LAST_CERT_KEY)
  if (stored) lastCertificateUrl = stored

  context.subscriptions.push(
    vscode.commands.registerCommand('prova.verifySelection', () => verifySelection(context)),
    vscode.commands.registerCommand('prova.verifyClipboard', () => verifyClipboard(context)),
    vscode.commands.registerCommand('prova.openCertificate', () => openLastCertificate()),
    vscode.commands.registerCommand('prova.clearDiagnostics', () => diagnostics.clear()),
    vscode.commands.registerCommand('prova.setApiKey', () => setApiKey(context)),
  )
}

export function deactivate(): void {
  statusBar?.dispose()
  diagnostics?.dispose()
}

// ---------------------------------------------------------------------------
// Command implementations
// ---------------------------------------------------------------------------

async function verifySelection(context: vscode.ExtensionContext): Promise<void> {
  const editor = vscode.window.activeTextEditor
  if (!editor) {
    vscode.window.showWarningMessage('Prova: open a file and select reasoning to verify.')
    return
  }
  const selection = editor.selection
  if (selection.isEmpty) {
    vscode.window.showWarningMessage('Prova: select the reasoning chain first.')
    return
  }
  const reasoning = editor.document.getText(selection)
  await runVerify(context, reasoning, {
    document: editor.document,
    range: selection,
  })
}

async function verifyClipboard(context: vscode.ExtensionContext): Promise<void> {
  const reasoning = await vscode.env.clipboard.readText()
  if (!reasoning.trim()) {
    vscode.window.showWarningMessage('Prova: clipboard is empty.')
    return
  }
  await runVerify(context, reasoning, {})
}

async function openLastCertificate(): Promise<void> {
  if (!lastCertificateUrl) {
    vscode.window.showInformationMessage('Prova: no certificate has been created in this session yet.')
    return
  }
  vscode.env.openExternal(vscode.Uri.parse(lastCertificateUrl))
}

async function setApiKey(context: vscode.ExtensionContext): Promise<void> {
  const key = await vscode.window.showInputBox({
    prompt: 'Paste your Prova API key',
    placeHolder: 'prova_live_...',
    password: true,
    ignoreFocusOut: true,
  })
  if (!key) return
  await context.secrets.store(API_KEY_SECRET, key.trim())
  vscode.window.showInformationMessage('Prova: API key saved to the secure store.')
}

// ---------------------------------------------------------------------------
// Core verify flow
// ---------------------------------------------------------------------------

interface AnchorContext {
  document?: vscode.TextDocument
  range?: vscode.Range
}

async function runVerify(
  context: vscode.ExtensionContext,
  reasoning: string,
  anchor: AnchorContext,
): Promise<void> {
  const apiKey = await resolveApiKey(context)
  if (!apiKey) return

  const cfg = vscode.workspace.getConfiguration('prova')
  const baseUrl = (cfg.get<string>('apiBaseUrl') || 'https://api.prova.cobound.dev').replace(/\/+$/, '')
  const retain = cfg.get<boolean>('retain') ?? false
  const domain = cfg.get<string>('domain') || ''
  const includeSource = cfg.get<boolean>('sourceUrlFromFile') ?? true
  const autoOpen = cfg.get<boolean>('openCertificateOnSuccess') ?? false

  const metadata: Record<string, unknown> = { source: 'vscode-extension' }
  if (domain) metadata.domain = domain
  if (includeSource && anchor.document && anchor.document.uri.scheme === 'file') {
    metadata.source_url = anchor.document.uri.fsPath
  }

  setStatus('$(sync~spin) Prova: verifying…', 'Verifying reasoning with Prova')

  let cert: Certificate
  try {
    cert = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Prova: verifying reasoning chain',
        cancellable: false,
      },
      () => postVerify(`${baseUrl}/verify`, apiKey, { reasoning, retain, metadata }),
    )
  } catch (err) {
    setStatus('$(error) Prova: request failed', String(err))
    vscode.window.showErrorMessage(`Prova: verification failed — ${errorMessage(err)}`)
    return
  }

  lastCertificateUrl = cert.certificate_url
  await context.globalState.update(LAST_CERT_KEY, cert.certificate_url)

  renderVerdict(cert, anchor)

  if (autoOpen) {
    vscode.env.openExternal(vscode.Uri.parse(cert.certificate_url))
  }
}

async function resolveApiKey(context: vscode.ExtensionContext): Promise<string | undefined> {
  const envKey = process.env.PROVA_API_KEY
  if (envKey) return envKey
  const stored = await context.secrets.get(API_KEY_SECRET)
  if (stored) return stored
  const action = await vscode.window.showErrorMessage(
    'Prova: no API key configured. Create one at https://prova.cobound.dev/dashboard.',
    'Set API Key',
    'Open Dashboard',
  )
  if (action === 'Set API Key') await setApiKey(context)
  if (action === 'Open Dashboard') {
    vscode.env.openExternal(vscode.Uri.parse('https://prova.cobound.dev/dashboard'))
  }
  return undefined
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderVerdict(cert: Certificate, anchor: AnchorContext): void {
  const icon = cert.verdict === 'VALID' ? '$(pass-filled)' : '$(error)'
  statusBar.text = `${icon} Prova ${cert.verdict} · ${cert.certificate_id}`
  statusBar.tooltip = new vscode.MarkdownString(
    [
      `**Prova certificate** \`${cert.certificate_id}\``,
      '',
      `- Verdict: **${cert.verdict}**`,
      `- Confidence: ${cert.confidence_score}/100`,
      cert.prova_version ? `- Prova ${cert.prova_version}` : '',
      cert.validator_version ? `- Validator ${cert.validator_version}` : '',
      '',
      `[Open certificate](${cert.certificate_url})`,
    ]
      .filter(Boolean)
      .join('\n'),
  )
  statusBar.tooltip.isTrusted = true
  statusBar.command = 'prova.openCertificate'

  if (anchor.document && anchor.range) {
    updateDiagnostics(cert, anchor.document, anchor.range)
  } else {
    diagnostics.clear()
  }

  const summary =
    cert.verdict === 'VALID'
      ? `✅ Prova: reasoning is VALID (${cert.confidence_score}/100) · ${cert.certificate_id}`
      : `❌ Prova: reasoning is INVALID — ${cert.failure?.type ?? 'unknown failure'}`
  const actions = ['Open certificate']
  vscode.window
    .showInformationMessage(summary, ...actions)
    .then((choice) => {
      if (choice === 'Open certificate') {
        vscode.env.openExternal(vscode.Uri.parse(cert.certificate_url))
      }
    })
}

function updateDiagnostics(
  cert: Certificate,
  document: vscode.TextDocument,
  range: vscode.Range,
): void {
  diagnostics.delete(document.uri)
  if (cert.verdict === 'VALID') return

  const failure = cert.failure
  const description = failure?.description || 'Reasoning is structurally invalid.'
  const type = failure?.type || 'INVALID'
  const location = failure?.location ? ` (${failure.location})` : ''

  const diag = new vscode.Diagnostic(
    range,
    `Prova ${type}${location}: ${description}`,
    vscode.DiagnosticSeverity.Error,
  )
  diag.source = 'prova'
  diag.code = {
    value: cert.certificate_id,
    target: vscode.Uri.parse(cert.certificate_url),
  }
  diagnostics.set(document.uri, [diag])
}

function setStatus(text: string, tooltip: string): void {
  statusBar.text = text
  statusBar.tooltip = tooltip
  statusBar.command = 'prova.verifySelection'
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

interface VerifyPayload {
  reasoning: string
  retain: boolean
  metadata: Record<string, unknown>
}

function postVerify(url: string, apiKey: string, payload: VerifyPayload): Promise<Certificate> {
  return new Promise((resolve, reject) => {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      reject(new Error(`Invalid Prova API URL: ${url}`))
      return
    }
    const body = JSON.stringify(payload)
    const transport = parsed.protocol === 'http:' ? http : https
    const req = transport.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'http:' ? 80 : 443),
        path: parsed.pathname + parsed.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'User-Agent': 'prova-vscode',
          Authorization: `Bearer ${apiKey}`,
        },
      },
      (res) => {
        let raw = ''
        res.on('data', (c) => (raw += c))
        res.on('end', () => {
          if (!res.statusCode || res.statusCode >= 400) {
            reject(new Error(`HTTP ${res.statusCode}: ${raw.slice(0, 300)}`))
            return
          }
          try {
            resolve(JSON.parse(raw) as Certificate)
          } catch (err) {
            reject(new Error(`Malformed response: ${errorMessage(err)}`))
          }
        })
      },
    )
    req.on('error', reject)
    req.setTimeout(120_000, () => req.destroy(new Error('Prova API timed out after 120s')))
    req.write(body)
    req.end()
  })
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  try {
    return JSON.stringify(err)
  } catch {
    return String(err)
  }
}
