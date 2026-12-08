---
title: "PKG Installer: one card per game, grouped in lib/pkgGroups.ts"
author: Claude
date: 2026-12-08
branch: main
cost: { minutes: 24, tokens: 1683989 }
id: l-88d79df9
scope: repo
status: active
src: agent
touches:
  - "client/src/screens/PkgInstaller/index.tsx"
  - "client/src/lib/pkgGroups.ts"
---

Decided (owner, 2026-12-08, after mockups): client/src/screens/PkgInstaller/index.tsx shows one card per game (Title ID from the header's content ID, else from the file name), with its game, updates and DLC inside, because the flat list per folder was long and unsorted. lib/pkgGroups.ts does the grouping (groupPkgs, pkgItems, cleanPkgName, pkgKind, pkgState): a group's name, status and summary come from all its packages (`all`), not only those the filters show, otherwise a "Missing" filter that hides the installed game named the group after a DLC and called it "Not installed". Kind chips (All, Games, Updates, DLC, Unknown), Missing/Installed/Everything, sort (name, largest, most missing, Title ID) and group by (game, folder, one list) are kept per browser under ps5upload.pkginst.view. No "newest first": /api/local/list-dir has no modification time. Icons come from GameIcon (the PS5's icon for installed titles, initials otherwise).
