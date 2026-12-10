import { describe, expect, it } from "vitest";

import type { PkgCheck } from "./pkgInstallPlan";
import type { FoundPkg } from "./pkgScan";
import {
  cleanPkgName,
  groupPkgs,
  kindCounts,
  pkgItems,
  pkgKind,
  pkgState,
  pkgTitleId,
} from "./pkgGroups";

const pkg = (name: string, folder = "", size = 1000, root = "/pkgs"): FoundPkg => ({
  name,
  path: `${root}/${folder ? `${folder}/` : ""}${name}`,
  size,
  root,
  folder,
});
const check = (
  contentId: string,
  category: string,
  relation: PkgCheck["relation"],
  version = "01.000",
): PkgCheck => ({ contentId, category, relation, version, installedVer: null, platform: "ps5" });

describe("cleanPkgName", () => {
  it("drops extensions, bracketed ids, versions and number prefixes", () => {
    expect(cleanPkgName("Game Two [PPSA04609].pkg")).toBe("Game Two");
    expect(cleanPkgName("261202 - Some Game Part I.pkg")).toBe("Some Game Part I");
    expect(cleanPkgName("Some_Game_(CUSA00900_00)_[v1.02].fpkg")).toBe("Some Game");
  });
  it("keeps nothing of a bare content ID file name", () => {
    expect(cleanPkgName("EP1004-PPSA38500_00-GTAVPS50000000000.pkg")).toBe("GTAVPS5");
    expect(cleanPkgName("EP1004-PPSA38500_00-0000000000000000.pkg")).toBe("");
  });
});

describe("kind, state and Title ID", () => {
  it("reads the header's category, else the file name and folder", () => {
    expect(pkgKind(pkg("a.pkg"), check("UP0000-PPSA00001_00-A", "gd", "installed"))).toBe("game");
    expect(pkgKind(pkg("a.pkg"), check("UP0000-PPSA00001_00-A", "gp", "installed"))).toBe("update");
    expect(pkgKind(pkg("a.pkg"), check("UP0000-PPSA00001_00-A", "ac", "installed"))).toBe("dlc");
    expect(pkgKind(pkg("Costume.pkg", "dlc/Game"), undefined)).toBe("dlc");
    expect(pkgKind(pkg("Game Update v1.02.pkg"), undefined)).toBe("update");
    expect(pkgKind(pkg("Game.pkg"), undefined)).toBe("unknown");
  });
  it("counts newer and a missing game as missing, older as installed", () => {
    expect(pkgState(check("x", "gd", "not-installed"))).toBe("missing");
    expect(pkgState(check("x", "gp", "newer"))).toBe("missing");
    expect(pkgState(check("x", "ac", "base-missing"))).toBe("missing");
    expect(pkgState(check("x", "gd", "older"))).toBe("installed");
    expect(pkgState(check("x", "gd", "checking"))).toBe("checking");
    expect(pkgState(check("x", "gd", "unknown"))).toBe("unknown");
  });
  it("takes the Title ID from the header, else the name", () => {
    expect(pkgTitleId(pkg("x.pkg"), check("UP0000-PPSA00001_00-A", "gd", "installed"))).toBe("PPSA00001");
    expect(pkgTitleId(pkg("EP1004-PPSA38500_00-G.pkg"), undefined)).toBe("PPSA38500");
    expect(pkgTitleId(pkg("Game [ppsa04609].pkg"), undefined)).toBe("PPSA04609");
    expect(pkgTitleId(pkg("Game.pkg"), undefined)).toBe("");
  });
});

describe("groupPkgs", () => {
  const pkgs = [
    pkg("Alpha [PPSA00001].pkg", "", 3000),
    pkg("Alpha Update [PPSA00001].pkg", "", 500),
    pkg("Costume A.pkg", "dlc/Alpha", 10),
    pkg("Costume B.pkg", "dlc/Alpha", 10),
    pkg("Beta [PPSA00002].pkg", "", 9000),
    pkg("Mystery.pkg", "", 1),
  ];
  const checks = new Map<string, PkgCheck>([
    [pkgs[0].path, check("UP0000-PPSA00001_00-A", "gd", "installed")],
    [pkgs[1].path, check("UP0000-PPSA00001_00-A", "gp", "newer", "01.020")],
    [pkgs[2].path, check("UP0000-PPSA00001_00-ACOSTUMEA", "ac", "installed")],
    [pkgs[3].path, check("UP0000-PPSA00001_00-ACOSTUMEB", "ac", "not-installed")],
    [pkgs[4].path, check("UP0000-PPSA00002_00-B", "gd", "not-installed")],
    [pkgs[5].path, check("", "", "unknown")],
  ]);
  const items = pkgItems(pkgs, checks, "");
  const opts = { kind: "all", show: "all", sort: "name", groupBy: "game" } as const;

  it("puts a game, its updates and its DLC in one group, game first", () => {
    const groups = groupPkgs(items, opts);
    expect(groups.map((g) => g.title)).toEqual(["Alpha", "Beta", "Mystery"]);
    const alpha = groups[0];
    expect(alpha.titleId).toBe("PPSA00001");
    expect(alpha.platform).toBe("PS5");
    expect(alpha.items.map((i) => i.kind)).toEqual(["game", "update", "dlc", "dlc"]);
    expect([alpha.installed, alpha.missing]).toEqual([2, 2]);
  });

  it("counts kinds for the chips and filters by kind and by what the PS5 has", () => {
    expect(kindCounts(items)).toEqual({ all: 6, game: 2, update: 1, dlc: 2, unknown: 1 });
    expect(groupPkgs(items, { ...opts, kind: "dlc" }).map((g) => g.items.length)).toEqual([2]);
    const missing = groupPkgs(items, { ...opts, show: "missing" });
    // The unknown package may be missing too, so it stays.
    expect(missing.map((g) => g.title)).toEqual(["Alpha", "Beta", "Mystery"]);
    expect(missing[0].items.map((i) => i.label)).toEqual(["Alpha Update", "Costume B"]);
    expect(groupPkgs(items, { ...opts, show: "installed" }).map((g) => g.items.length)).toEqual([2]);
  });

  it("sorts by size, by what is missing, and searches names and Title IDs", () => {
    expect(groupPkgs(items, { ...opts, sort: "largest" }).map((g) => g.title)).toEqual(["Beta", "Alpha", "Mystery"]);
    expect(groupPkgs(items, { ...opts, sort: "missing" })[0].title).toBe("Alpha");
    expect(groupPkgs(pkgItems(pkgs, checks, "ppsa00002"), opts).map((g) => g.title)).toEqual(["Beta"]);
  });

  it("groups by folder or not at all", () => {
    expect(groupPkgs(items, { ...opts, groupBy: "folder" }).map((g) => g.title)).toEqual(["/pkgs", "/pkgs/dlc/Alpha"]);
    expect(groupPkgs(items, { ...opts, groupBy: "none" }).map((g) => g.items.length)).toEqual([6]);
  });

  it("names a group after the header title of its game or update, never a DLC's", () => {
    const named = (cid: string, cat: string, title: string): PkgCheck => ({ ...check(cid, cat, "not-installed"), title });
    const list = [pkg("a.pkg"), pkg("b.pkg"), pkg("c.pkg")];
    const checks = new Map<string, PkgCheck>([
      [list[0].path, named("UP0000-PPSA38500_00-EXTRA00000000001", "ac", "EXTRA")],
      [list[1].path, named("UP0000-PPSA38500_00-EXTRA00000000002", "ac", "EXTRA")],
      [list[2].path, named("UP0000-PPSA38500_00-GAMEPATCH0000001", "gp", "Some Game")],
    ]);
    const its = pkgItems(list, checks, "");
    expect(its.map((i) => i.label)).toEqual(["EXTRA", "EXTRA", "Some Game"]);
    expect(groupPkgs(its, opts).map((g) => g.title)).toEqual(["Some Game"]);
  });
});
