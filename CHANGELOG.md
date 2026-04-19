# Changelog

All notable changes to the Prova VS Code extension will be documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] — 2026-04-20

### Added
- Initial release of `prova-vscode`.
- Command **Prova: Verify Selected Reasoning** (default keybinding `⌘⌥P` / `Ctrl+Alt+P`) to verify the current selection via the Prova API and render the verdict inline.
- Command **Prova: Verify Clipboard** for verifying pasted model output without creating a file.
- Command **Prova: Open Last Certificate** to jump to the most recent certificate in the browser.
- Command **Prova: Clear Diagnostics** to drop Prova-owned problem markers.
- Command **Prova: Set API Key** storing the key in the OS secret store via `SecretStorage`.
- Status-bar verdict badge with certificate ID, confidence score, and a trusted-markdown tooltip linking to the full certificate page.
- Diagnostics surface for `INVALID` verdicts: anchors the failure type and description to the verified selection, with the certificate URL embedded as the code-action target.
- Settings: `prova.apiBaseUrl`, `prova.retain`, `prova.domain`, `prova.sourceUrlFromFile`, `prova.openCertificateOnSuccess`.
- `PROVA_API_KEY` environment-variable fallback for CI/sandbox sessions.
