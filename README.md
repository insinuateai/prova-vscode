# Prova for VS Code

> Formally verify AI reasoning chains without leaving your editor.

Drop any chain-of-thought into an editor, select it, hit **⌘⌥P** (macOS) or **Ctrl+Alt+P**, and get a formal verdict in seconds. `VALID` reasoning produces a tamper-evident certificate you can link to. `INVALID` reasoning is highlighted in place with the exact failure type and the step that breaks.

Powered by [Prova](https://prova.cobound.dev) — the reasoning-validity engine used by the `cobound/prova-action` GitHub Action and the `prova-mcp` MCP server.

---

## What it does

| Command | Default shortcut | What happens |
|---|---|---|
| Prova: Verify Selected Reasoning | `⌘⌥P` / `Ctrl+Alt+P` | Verifies the current selection. Inline diagnostic on INVALID. |
| Prova: Verify Clipboard | — | Verifies whatever's on your clipboard (e.g. a pasted model response). |
| Prova: Open Last Certificate | — | Opens the most recent certificate URL in your browser. |
| Prova: Clear Diagnostics | — | Removes Prova error markers from the current workspace. |
| Prova: Set API Key | — | Stores your API key in the OS secret store. |

Every run updates a status bar badge (`✓ Prova VALID · PRV-2026-A7X4`) that links to the certificate.

## Install

From the Marketplace: search for **Prova Reasoning Verifier**.

From a `.vsix`:

```bash
code --install-extension prova-vscode-0.1.0.vsix
```

## Configure

1. Create an API key at <https://prova.cobound.dev/dashboard>.
2. Run **Prova: Set API Key** (stored in VS Code's secret store).

Optional settings (`settings.json`):

```jsonc
{
  "prova.apiBaseUrl": "https://api.prova.cobound.dev",
  "prova.retain": false,
  "prova.domain": "legal",
  "prova.sourceUrlFromFile": true,
  "prova.openCertificateOnSuccess": false
}
```

You can also export `PROVA_API_KEY` in your shell — the extension will pick it up automatically if the secret store is empty.

## How verdicts work

Prova extracts the argument graph from your reasoning, runs it through the `cobound-validator` engine, and computes `H₁(K; ℤ)`. A valid argument has `H₁ = 0`; anything else is one of three named failures: **circular**, **contradiction**, or **unsupported leap**. The certificate includes the failing step and a reproducible trace. Full background: <https://prova.cobound.dev/docs>.

## Requirements

- VS Code 1.85 or later
- A Prova API key (free tier available)

## License

MIT. See [LICENSE](./LICENSE).
