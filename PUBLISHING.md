# Publishing

Manual release flow for the `cobound.prova-vscode` Marketplace listing. No CI yet — the Marketplace PAT and the Open VSX token are not stored in GitHub Actions secrets today, so publishing runs from a trusted laptop.

## Prerequisites

1. Access to the `cobound` publisher on both registries:
   - VS Code Marketplace: <https://marketplace.visualstudio.com/manage/publishers/cobound>
   - Open VSX (for Cursor / VSCodium / Gitpod): <https://open-vsx.org/user-settings/namespaces>
2. A Personal Access Token for each registry (Azure DevOps PAT with `Marketplace > Manage` for VS Code; an Open VSX access token).
3. `@vscode/vsce` and `ovsx` available via `npx` (they are pulled on demand — no install needed).

## Release steps

```bash
cd prova-vscode

# 1. Bump version (0.1.0 → 0.1.1) and update CHANGELOG.md.
#    Keep the top entry dated and describe user-visible changes only.
npm version patch --no-git-tag-version

# 2. Build and package. The .vsix is the artifact both registries accept.
npm run compile
npx --yes @vscode/vsce package --no-dependencies

# 3. Publish to the VS Code Marketplace.
export VSCE_PAT=...      # Azure DevOps PAT for cobound publisher
npx --yes @vscode/vsce publish --no-dependencies

# 4. Publish to Open VSX so Cursor / VSCodium pick it up.
export OVSX_PAT=...
npx --yes ovsx publish prova-vscode-*.vsix

# 5. Tag and push.
git add package.json CHANGELOG.md
git commit -m "Release v$(node -p "require('./package.json').version")"
git tag "v$(node -p "require('./package.json').version")"
git push origin main --tags
```

## After-release checks

- Marketplace listing version matches the tag.
- `code --install-extension cobound.prova-vscode --force` installs the new version cleanly.
- The README preview on the Marketplace page renders correctly (Azure DevOps uses a stricter markdown subset than GitHub).
