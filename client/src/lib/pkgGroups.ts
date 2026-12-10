// PKG Installer's grouping: the packages found in the server's folders, one group per game (its
// Title ID), with the game, its updates and its DLC inside; or one group per folder; or one list.
// Filtered by kind and by what the PS5 has, sorted as chosen. Pure, for the screen and its tests.

import type { FoundPkg } from "./pkgScan";
import { titleIdOf, type PkgCheck } from "./pkgInstallPlan";

export type PkgKind = "game" | "update" | "dlc" | "unknown";
export type PkgState = "installed" | "missing" | "checking" | "unknown";
export type KindFilter = "all" | PkgKind;
export type ShowFilter = "all" | "missing" | "installed";
export type PkgSort = "name" | "largest" | "missing" | "titleid";
export type PkgGroupBy = "game" | "folder" | "none";

export interface PkgItem {
  pkg: FoundPkg;
  check: PkgCheck | undefined;
  kind: PkgKind;
  state: PkgState;
  titleId: string;
  /** The name shown for the package: its header's title, else its cleaned file name. */
  label: string;
}

export interface PkgGroup {
  key: string;
  title: string;
  titleId: string;
  platform: string;
  /** The packages shown (after the kind and installed filters). */
  items: PkgItem[];
  /** Every package of the group, for its status and summary whatever is filtered out. */
  all: PkgItem[];
  size: number;
  installed: number;
  missing: number;
}

const TITLE_ID = /\b([A-Z]{4}\d{5})\b/i;

/** The game's Title ID: from the header's content ID, else from the file name ("[PPSA01234]",
 *  "EP1004-PPSA38500_00-…"). "" when neither has one. */
export function pkgTitleId(p: FoundPkg, check: PkgCheck | undefined): string {
  const fromHead = check?.contentId ? titleIdOf(check.contentId) : "";
  if (fromHead) return fromHead;
  const m = TITLE_ID.exec(p.name.replace(/_/g, " "));
  return m ? m[1].toUpperCase() : "";
}

/** Spel, uppdatering or DLC: the header's CATEGORY (gd, gp, ac), else what the file name or its
 *  folder says. */
export function pkgKind(p: FoundPkg, check: PkgCheck | undefined): PkgKind {
  const c = (check?.category ?? "").toLowerCase();
  if (c === "gd" || c === "gde") return "game";
  if (c === "gp") return "update";
  if (c === "ac") return "dlc";
  if (check && check.relation !== "checking" && c) return "unknown";
  const s = `${p.folder}/${p.name}`.toLowerCase();
  if (/\b(dlc|addon|add-on)\b/.test(s)) return "dlc";
  if (/\b(update|patch|upd)\b|-a0\d{3}-v\d/.test(s)) return "update";
  return "unknown";
}

/** What the PS5 has of it, for the filters: installed, missing (not there, newer, or its game is
 *  missing), still checking, or unknown. */
export function pkgState(check: PkgCheck | undefined): PkgState {
  switch (check?.relation) {
    case "checking":
      return "checking";
    case "installed":
    case "same":
    case "older":
      return "installed";
    case "not-installed":
    case "newer":
    case "base-missing":
      return "missing";
    case undefined:
      return "checking";
    default:
      return "unknown";
  }
}

/** A readable name from a package file name: no extension, no content ID prefix, no bracketed
 *  ids or versions, no trailing underscores. */
export function cleanPkgName(name: string): string {
  let s = name.replace(/\.f?pkg$/i, "");
  // A content ID file name: "EP1004-PPSA38500_00-GTAVPS5000000000" keeps nothing readable.
  if (/^[A-Z]{2}\d{4}-[A-Z]{4}\d{5}_\d{2}-/i.test(s)) {
    const rest = s
      .replace(/^[A-Z]{2}\d{4}-[A-Z]{4}\d{5}_\d{2}-/i, "")
      .replace(/0{4,}\d*$/, "");
    s = /[a-z]{3}/i.test(rest) ? rest : "";
  }
  s = s
    .replace(/^\d{4,}\s*-\s*/, "") // "261202 - The Last of Us"
    .replace(/[[(]\s*[A-Z]{4}\d{5}[^\])]*[\])]/gi, "") // "[PPSA04609]", "(CUSA00900_00)"
    .replace(/[[(]\s*v?\d+(\.\d+)+[^\])]*[\])]/gi, "") // "[v1.02]"
    .replace(/\b[A-Z]{4}\d{5}\b/gi, "")
    .replace(/[_]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s\-–:]+$/, "")
    .trim();
  return s;
}

function itemOf(p: FoundPkg, check: PkgCheck | undefined): PkgItem {
  return {
    pkg: p,
    check,
    kind: pkgKind(p, check),
    state: pkgState(check),
    titleId: pkgTitleId(p, check),
    label: check?.title || cleanPkgName(p.name) || p.name,
  };
}

const KIND_ORDER: Record<PkgKind, number> = {
  game: 0,
  update: 1,
  dlc: 2,
  unknown: 3,
};

/** The counts the kind chips show, before the kind filter. */
export function kindCounts(items: PkgItem[]): Record<KindFilter, number> {
  const out: Record<KindFilter, number> = {
    all: items.length,
    game: 0,
    update: 0,
    dlc: 0,
    unknown: 0,
  };
  for (const i of items) out[i.kind] += 1;
  return out;
}

/** Every package as an item, with the search applied (file name, folder, Title ID). */
export function pkgItems(
  pkgs: FoundPkg[],
  checks: Map<string, PkgCheck>,
  query: string,
): PkgItem[] {
  const q = query.trim().toLowerCase();
  return pkgs
    .map((p) => itemOf(p, checks.get(p.path)))
    .filter(
      (i) =>
        !q ||
        i.pkg.name.toLowerCase().includes(q) ||
        i.pkg.folder.toLowerCase().includes(q) ||
        i.label.toLowerCase().includes(q) ||
        i.titleId.toLowerCase().includes(q),
    );
}

/** Whether an item is shown under `show`: one still checking or unknown is shown under
 *  "missing" too, as it may well be. */
function shownBy(show: ShowFilter, i: PkgItem): boolean {
  if (show === "all") return true;
  if (show === "installed") return i.state === "installed";
  return i.state !== "installed";
}

/** The groups the screen shows. */
export function groupPkgs(
  items: PkgItem[],
  opts: {
    kind: KindFilter;
    show: ShowFilter;
    sort: PkgSort;
    groupBy: PkgGroupBy;
  },
): PkgGroup[] {
  const keyOf = (i: PkgItem) =>
    opts.groupBy === "none"
      ? "all"
      : opts.groupBy === "folder"
        ? [i.pkg.root, i.pkg.folder].filter(Boolean).join("/")
        : i.titleId || `name:${i.label.toLowerCase()}`;
  // A game's name comes from all its packages, so a filter that hides the game itself (its
  // DLC under "missing") still names the group after the game.
  const allByKey = new Map<string, PkgItem[]>();
  for (const i of items)
    allByKey.set(keyOf(i), [...(allByKey.get(keyOf(i)) ?? []), i]);
  const shown = items.filter(
    (i) =>
      (opts.kind === "all" || i.kind === opts.kind) && shownBy(opts.show, i),
  );
  const byKey = new Map<string, PkgItem[]>();
  for (const i of shown)
    byKey.set(keyOf(i), [...(byKey.get(keyOf(i)) ?? []), i]);
  const groups: PkgGroup[] = [];
  for (const [key, list] of byKey) {
    list.sort(
      (a, b) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
        a.label.localeCompare(b.label, undefined, { numeric: true }),
    );
    const all = allByKey.get(key) ?? list;
    // A game and its updates carry the game's own name; DLC carry the add-on's.
    const named = (k: PkgKind) =>
      all.find((i) => i.kind === k && i.check?.title)?.label;
    const game = all.find((i) => i.kind === "game");
    const titleId = opts.groupBy === "game" ? (list[0]?.titleId ?? "") : "";
    const title =
      opts.groupBy === "folder"
        ? key || "/"
        : opts.groupBy === "none"
          ? ""
          : named("game") ||
            named("update") ||
            game?.label ||
            mostCommon(
              all.filter((i) => i.kind !== "dlc").map((i) => i.label),
            ) ||
            mostCommon(all.map((i) => i.label)) ||
            titleId;
    groups.push({
      key,
      title,
      titleId,
      platform: (
        all.find((i) => i.check?.platform)?.check?.platform ?? ""
      ).toUpperCase(),
      items: list,
      all,
      size: all.reduce((n, i) => n + i.pkg.size, 0),
      installed: all.filter((i) => i.state === "installed").length,
      missing: all.filter((i) => i.state === "missing").length,
    });
  }
  const byName = (a: PkgGroup, b: PkgGroup) =>
    a.title.localeCompare(b.title, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  const cmp: Record<PkgSort, (a: PkgGroup, b: PkgGroup) => number> = {
    name: byName,
    largest: (a, b) => b.size - a.size || byName(a, b),
    missing: (a, b) => b.missing - a.missing || byName(a, b),
    titleid: (a, b) => a.titleId.localeCompare(b.titleId) || byName(a, b),
  };
  return groups.sort(cmp[opts.sort]);
}

function mostCommon(names: string[]): string {
  const n = new Map<string, number>();
  for (const s of names) if (s) n.set(s, (n.get(s) ?? 0) + 1);
  return (
    [...n.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].length - b[0].length,
    )[0]?.[0] ?? ""
  );
}
