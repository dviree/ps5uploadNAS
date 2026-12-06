---
title: "Upstream 13.x: new workflows with automatic triggers"
author: Claude
date: 2026-12-06
branch: main
cost: { minutes: 46, tokens: 777569 }
id: l-44d05004
scope: repo
status: active
src: agent
touches:
  - ".github/workflows/issue-triage.yml"
  - ".github/workflows/scorecard.yml"
  - ".github/workflows/stats-snapshot.yml"
  - ".github/workflows/uptime.yml"
  - ".github/workflows/codeql.yml"
---

Decided (upstream 13.1.10 merge): upstream 13.x adds .github/workflows/issue-triage.yml (issues, issue_comment), scorecard.yml (branch_protection_rule, schedule, push), stats-snapshot.yml (schedule) and uptime.yml (a schedule every 30 minutes), and puts push/pull_request/schedule back into codeql.yml and release-cache.yml. Each became `workflow_dispatch` only, because this fork's rule (CLAUDE.md) is that only docker-engine.yml runs by itself; otherwise every push to main starts CodeQL, Scorecard and a cache build next to the image build. After every upstream merge, list each workflow's `on:` keys and fix any new automatic one.
