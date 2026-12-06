---
title: "NAS converter port 19124, the engine's HTTPS has 19114"
author: Claude
date: 2026-12-06
branch: main
cost: { minutes: 3, tokens: 18222 }
id: l-406b3b90
scope: repo
status: active
src: agent
touches:
  - "scripts/nas-supervisor.py"
  - "engine/crates/ps5upload-engine/src/nas_zstd.rs"
---

Decided (upstream 13.1.10 merge, docker-engine run on 318cb569): the vendored NAS converter's private UI now listens on 127.0.0.1:19124 (scripts/nas-supervisor.py, proxied by engine/crates/ps5upload-engine/src/nas_zstd.rs), because upstream 13.x turns on the engine's HTTPS listener on port 19114 (engine port + 1) in the web UI image. On 19114 the converter failed with "OSError: Address already in use", the supervisor stopped the container and the smoke test failed both web UI builds. Keep the two files on the same port, away from 19113/19114.
