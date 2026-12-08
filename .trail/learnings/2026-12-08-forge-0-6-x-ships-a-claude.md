---
title: "Forge 0.6.x ships a static Linux CLI, not a tar.gz"
author: Claude
date: 2026-12-08
branch: main
cost: { minutes: 38, tokens: 141293 }
id: l-a16146ba
scope: repo
status: active
src: agent
touches:
  - BACKLOG.md
  - SNAPSHOT.md
  - client/e2e/pkg-installer.spec.ts
  - client/src/i18n/locales/en.ts
  - client/src/screens/PkgInstaller/index.tsx
  - scripts/i18n-known-missing.json
  - scripts/i18n-source-hashes.json
  - client/src/lib/pkgGroups.test.ts
  - client/src/lib/pkgGroups.ts
  - client/src/lib/pkgInstallPlan.ts
---

From v0.5.7, quer3q/ps5-dump-forge releases the Linux CLI as a bare static binary
`ps5-dump-forge-cli-<v>-linux-<x86-64|arm64>` (listed in SHA256SUMS); the Linux GUI is an
AppImage. vendor/ps5-lz4-nas/nas-lz4/install-forge.py downloads that file directly and
tools/quer3q_update.py checks it against SHA256SUMS. ampr-emu-ng v0.5.x needs Rust 1.100.0 and
payload SDK v0.45 (copy quer3q's ps5/Dockerfile pins into the ng-runtime stage). The image's
own NG build overwrites Forge's vendored libSceAmpr-ng.sprx at /opt/ps5lz4.
