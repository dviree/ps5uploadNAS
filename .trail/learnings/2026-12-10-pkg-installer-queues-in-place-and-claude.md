---
title: PKG Installer queues in place and draws groups after every header
author: Claude
date: 2026-12-10
branch: main
cost: { minutes: 24, tokens: 381903 }
id: l-75436895
scope: repo
status: active
src: agent
touches:
  - ".github/pr/drives-after.png"
  - ".github/pr/drives-before.png"
  - ".github/scripts/uptime.mjs"
  - ".github/scripts/uptime.test.mjs"
  - API.md
  - AUTOMATION.md
  - CHANGELOG.md
  - Makefile
  - SELF_HOSTING.md
  - VERSION
---

PKG Installer (client/src/screens/PkgInstaller) no longer hands packages to Upload & Install
(/send): Install, Install missing and Install all call the per-console store's installStream
through screens/Upload/streamPackages, and the row shows "In queue" until the install ends,
then that package is asked about again. Headers (pkg_metadata_split, server-side, no console)
are read first for every package, eight at a time, and groups are drawn only then, so kind,
Title ID and the group name (header TITLE of the game, else an update; a DLC's TITLE is its own
name) never move while loading. Console answers are cached per console+path+size for the
session; a dropped connection keeps them (nothing goes back to "Checking…"); Rescan clears them.
