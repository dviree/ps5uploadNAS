// PKG Installer (More › PKG Installer): every install package in the engine's folders (in
// Docker, the NAS folders mounted into the container: PS4 packages, backports, DLC, updates,
// packages Convert made), with Install on each. Install hands the package to Upload &
// Install, which streams it to the PS5 as a package dropped there. Each package says what the
// PS5 already has (its header read, then the console's install preflight, as Upload & Install
// checks a package), and Install all sends what is missing or newer, games first. Packages are
// shown one card per game (its Title ID): the game, its updates and its DLC inside, filtered by
// kind and by what the PS5 has, sorted as chosen (lib/pkgGroups.ts).

/** Where the view choices are kept, per browser. */
const VIEW_KEY = "ps5upload.pkginst.view.v2";
interface ViewPrefs {
  kind: KindFilter;
  show: ShowFilter;
  sort: PkgSort;
  groupBy: PkgGroupBy;
}
const DEFAULT_VIEW: ViewPrefs = {
  kind: "all",
  show: "all",
  sort: "name",
  groupBy: "game",
};
function loadView(): ViewPrefs {
  try {
    return {
      ...DEFAULT_VIEW,
      ...(JSON.parse(safeGetItem(VIEW_KEY) ?? "{}") as Partial<ViewPrefs>),
    };
  } catch {
    return DEFAULT_VIEW;
  }
}
/** Rows an open card shows before "Show N more". */
const FIRST_ROWS = 7;

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ListChecks,
  Package,
  RefreshCw,
  Search,
} from "lucide-react";

import { localFs } from "../../api/localFs";
import { pkgInstallPreflight } from "../../api/ps5";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorCard,
  GameIcon,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  Spinner,
} from "../../components";
import type { BadgeTone } from "../../components/Badge";
import { transferAddr } from "../../lib/addr";
import { formatBytes } from "../../lib/format";
import { invoke } from "../../lib/invokeLogged";
import {
  checkFrom,
  planInstallAll,
  type PkgCheck,
} from "../../lib/pkgInstallPlan";
import { scanPackages, type FoundPkg } from "../../lib/pkgScan";
import {
  groupPkgs,
  kindCounts,
  pkgItems,
  type KindFilter,
  type PkgGroup,
  type PkgGroupBy,
  type PkgItem,
  type PkgSort,
  type ShowFilter,
} from "../../lib/pkgGroups";
import { safeGetItem, safeSetItem } from "../../lib/safeStorage";
import { useConnectionStore } from "../../state/connection";
import { usePkgLibrary } from "../../state/pkgLibrary";
import { streamPackages } from "../Upload/streamPackages";
import { useTr } from "../../state/lang";

interface SplitHead {
  total_size?: number;
  head?: {
    content_id?: string;
    category?: string;
    app_ver?: string;
    platform?: string;
    package_type?: string;
    fingerprint?: string;
    title?: string;
  };
}

// Kept while the app runs, so coming back to the page shows what was read before at once.
// Headers by path and size (a changed file is read again); the console's answers by console too.
const headCache = new Map<string, SplitHead | null>();
const relationCache = new Map<string, PkgCheck>();
const headKey = (p: FoundPkg) => `${p.path}|${p.size}`;
const relationKey = (host: string, p: FoundPkg) => `${host}|${headKey(p)}`;

/** Read one package's header on the server (no console needed). */
async function readHead(p: FoundPkg): Promise<SplitHead | null> {
  const key = headKey(p);
  if (headCache.has(key)) return headCache.get(key) ?? null;
  const meta = await invoke<SplitHead>("pkg_metadata_split", {
    path: p.path,
  }).catch(() => null);
  headCache.set(key, meta);
  return meta;
}

/** What the header says, before the console has answered. */
function headerOnly(meta: SplitHead | null): PkgCheck {
  return {
    ...checkFrom(meta?.head, null),
    relation: meta?.head?.content_id ? "checking" : "unknown",
  };
}

/** Ask the console what it has of one package whose header was read. */
async function askConsole(
  meta: SplitHead | null,
  host: string,
): Promise<PkgCheck> {
  const head = meta?.head;
  if (!head?.content_id) return headerOnly(meta);
  const pre = await pkgInstallPreflight(transferAddr(host), head.content_id, {
    packageType: head.package_type ?? null,
    size: meta?.total_size,
    fingerprint: head.fingerprint,
  }).catch(() => null);
  return checkFrom(head, pre);
}

export default function PkgInstallerScreen() {
  const tr = useTr();
  const host = useConnectionStore((s) => s.host?.trim() ?? "");
  const payloadUp = useConnectionStore(
    (s) => s.payloadStatus === "up" && !!s.host?.trim(),
  );
  const [checks, setChecks] = useState<Map<string, PkgCheck>>(new Map());
  // Every header read: groups are drawn only then, so nothing moves while the page loads.
  const [headsRead, setHeadsRead] = useState(0);
  const [headsDone, setHeadsDone] = useState(false);
  // Packages sent to the console's queue from this page, until their install ends.
  const [sent, setSent] = useState<Set<string>>(new Set());
  const installStream = usePkgLibrary(host, (s) => s.installStream);
  const [pkgs, setPkgs] = useState<FoundPkg[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<ViewPrefs>(loadView);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [full, setFull] = useState<Set<string>>(new Set());
  const updateView = (patch: Partial<ViewPrefs>) =>
    setView((v) => {
      const next = { ...v, ...patch };
      safeSetItem(VIEW_KEY, JSON.stringify(next));
      return next;
    });
  const toggle = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  };

  const scan = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      const roots = await localFs.storageRoots();
      setPkgs(await scanPackages(roots, (p) => localFs.listDir(p)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  }, []);
  useEffect(() => {
    void scan();
  }, [scan]);

  // First every header, on the server: kind, Title ID and name, so the groups are known
  // before they are drawn. Eight at a time; ones read before come from the cache.
  useEffect(() => {
    if (!pkgs) return;
    let cancelled = false;
    setHeadsDone(false);
    setHeadsRead(0);
    void (async () => {
      const next = new Map<string, PkgCheck>();
      for (let i = 0; i < pkgs.length && !cancelled; i += 8) {
        const batch = pkgs.slice(i, i + 8);
        const done = await Promise.all(batch.map(readHead));
        batch.forEach((p, n) => next.set(p.path, headerOnly(done[n])));
        if (!cancelled) setHeadsRead(Math.min(i + 8, pkgs.length));
      }
      if (cancelled) return;
      setChecks((prev) => {
        // Keep what the console already said (a rescan of the same files).
        for (const [path, c] of prev)
          if (c.relation !== "checking" && next.has(path))
            next.set(path, { ...next.get(path)!, ...c });
        return next;
      });
      setHeadsDone(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [pkgs]);

  /** Ask the console about these packages, four at a time, and show each answer. */
  const askAbout = useCallback(
    async (list: FoundPkg[], isCancelled: () => boolean = () => false) => {
      for (let i = 0; i < list.length && !isCancelled(); i += 4) {
        const batch = list.slice(i, i + 4);
        const done = await Promise.all(
          batch.map(async (p) => {
            const c = await askConsole(await readHead(p), host);
            if (c.relation !== "unknown")
              relationCache.set(relationKey(host, p), c);
            return [p.path, c] as const;
          }),
        );
        if (isCancelled()) return;
        setChecks((prev) => {
          const next = new Map(prev);
          for (const [path, c] of done) next.set(path, c);
          return next;
        });
      }
    },
    [host],
  );

  // Then what the PS5 has of each. Answers given before show at once; only the rest are asked.
  // A dropped connection keeps what is shown (nothing goes back to "Checking…").
  useEffect(() => {
    if (!pkgs || !headsDone || !payloadUp || !host) return;
    let cancelled = false;
    const known = new Map<string, PkgCheck>();
    const ask: FoundPkg[] = [];
    for (const p of pkgs) {
      const c = relationCache.get(relationKey(host, p));
      if (c) known.set(p.path, c);
      else ask.push(p);
    }
    if (known.size)
      setChecks((prev) => {
        const next = new Map(prev);
        for (const [path, c] of known) next.set(path, c);
        return next;
      });
    void askAbout(ask, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [pkgs, headsDone, payloadUp, host, askAbout]);

  /** Send packages to the console's queue without leaving the page, then ask the PS5 again
   *  about each once its install ends. */
  const sendToQueue = (
    list: { path: string; size: number; check?: PkgCheck }[],
  ) => {
    if (!list.length || !host) return;
    setSent((s) => new Set([...s, ...list.map((p) => p.path)]));
    const settled = streamPackages(
      installStream,
      host,
      list.map((p) => ({
        path: p.path,
        category: p.check?.category || undefined,
        contentId: p.check?.contentId || undefined,
        size: p.size,
      })),
      true,
    );
    void Promise.allSettled(settled).then(() => {
      const paths = new Set(list.map((p) => p.path));
      for (const p of pkgs ?? [])
        if (paths.has(p.path)) relationCache.delete(relationKey(host, p));
      setSent((s) => new Set([...s].filter((path) => !paths.has(path))));
      void askAbout((pkgs ?? []).filter((p) => paths.has(p.path)));
    });
  };

  const checking = [...checks.values()].some((c) => c.relation === "checking");
  const plan = useMemo(
    () =>
      planInstallAll(
        (pkgs ?? []).flatMap((p) => {
          const check = checks.get(p.path);
          return check ? [{ ...p, check }] : [];
        }),
      ),
    [pkgs, checks],
  );

  const statusOf = (p: FoundPkg): { text: string; tone: BadgeTone } | null => {
    const c = checks.get(p.path);
    if (!c) return null;
    const v = c.installedVer ? ` v${c.installedVer}` : "";
    switch (c.relation) {
      case "checking":
        return {
          text: tr("pkginst.st.checking", undefined, "Checking…"),
          tone: "neutral",
        };
      case "not-installed":
        return {
          text: tr("pkginst.st.not_installed", undefined, "Not installed"),
          tone: "accent",
        };
      case "newer":
        return {
          text: tr("pkginst.st.newer", { v }, "Newer than PS5's{v}"),
          tone: "accent",
        };
      case "same":
      case "installed":
        return {
          text: tr("pkginst.st.installed", { v }, "Installed{v}"),
          tone: "good",
        };
      case "older":
        return {
          text: tr("pkginst.st.older", { v }, "Older than PS5's{v}"),
          tone: "warn",
        };
      case "base-missing":
        return {
          text: tr("pkginst.st.base_missing", undefined, "Game not on the PS5"),
          tone: "warn",
        };
      default:
        return {
          text: tr("pkginst.st.unknown", undefined, "Unknown"),
          tone: "neutral",
        };
    }
  };

  const installAll = () =>
    sendToQueue(plan.install.filter((p) => !sent.has(p.path)));

  const items = useMemo(
    () => pkgItems(pkgs ?? [], checks, search),
    [pkgs, checks, search],
  );
  const counts = useMemo(() => kindCounts(items), [items]);
  const groups = useMemo(() => groupPkgs(items, view), [items, view]);

  /** Install what is missing in one group, in the order the PS5 needs it. */
  const installGroup = (g: PkgGroup) => {
    const list = planInstallAll(
      g.all.flatMap((i) => (i.check ? [{ ...i.pkg, check: i.check }] : [])),
    ).install.filter((p) => !sent.has(p.path));
    sendToQueue(list);
  };

  const kindLabel: Record<PkgItem["kind"], string> = {
    game: tr("pkginst.kind.game", undefined, "GAME"),
    update: tr("pkginst.kind.update", undefined, "UPDATE"),
    dlc: tr("pkginst.kind.dlc", undefined, "DLC"),
    unknown: tr("pkginst.kind.unknown", undefined, "PKG"),
  };

  const groupStatus = (g: PkgGroup): { text: string; tone: BadgeTone } => {
    const total = g.all.length;
    if (g.all.some((i) => i.state === "checking"))
      return {
        text: tr("pkginst.st.checking", undefined, "Checking…"),
        tone: "neutral",
      };
    if (g.installed === total)
      return {
        text: tr("pkginst.grp.all_installed", undefined, "All installed"),
        tone: "good",
      };
    if (g.installed === 0 && g.missing > 0)
      return {
        text: tr("pkginst.st.not_installed", undefined, "Not installed"),
        tone: "accent",
      };
    return {
      text: tr(
        "pkginst.grp.some_installed",
        { n: g.installed, total },
        "{n} of {total} installed",
      ),
      tone: g.missing > 0 ? "warn" : "neutral",
    };
  };

  const groupSummary = (g: PkgGroup): string => {
    const n = (k: PkgItem["kind"]) => g.all.filter((i) => i.kind === k).length;
    const parts = [
      n("game") &&
        tr("pkginst.grp.games", { count: n("game") }, "{count} game"),
      n("update") &&
        tr("pkginst.grp.updates", { count: n("update") }, "{count} update"),
      n("dlc") && tr("pkginst.grp.dlc", { count: n("dlc") }, "{count} DLC"),
      n("unknown") &&
        tr("pkginst.grp.other", { count: n("unknown") }, "{count} other"),
    ].filter(Boolean);
    return [g.titleId, g.platform, parts.join(" + "), formatBytes(g.size)]
      .filter(Boolean)
      .join(" · ");
  };

  const kindChips: { value: KindFilter; label: string }[] = [
    { value: "all", label: tr("pkginst.f.all", undefined, "All") },
    { value: "game", label: tr("pkginst.f.games", undefined, "Games") },
    { value: "update", label: tr("pkginst.f.updates", undefined, "Updates") },
    { value: "dlc", label: tr("pkginst.f.dlc", undefined, "DLC") },
    { value: "unknown", label: tr("pkginst.f.unknown", undefined, "Unknown") },
  ];

  // One row per package: its kind and name, then what the PS5 has of it, its version and size.
  const row = (i: PkgItem) => {
    const status = statusOf(i.pkg);
    const done = i.state === "installed";
    const queued = sent.has(i.pkg.path);
    return (
      <li key={i.pkg.path} className="flex items-center gap-2 py-1.5">
        <span className="w-12 shrink-0 text-[10px] font-bold tracking-wide text-[var(--color-muted)]">
          {kindLabel[i.kind]}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm leading-tight" title={i.pkg.name}>
            {i.label}
          </div>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-tight text-[var(--color-muted)]">
            {/* What the PS5 has of it, always shown: installed (and which version), not
                installed, newer or older than the installed one, or still checking. */}
            {status && (
              <span className="min-w-0 max-w-full overflow-hidden">
                <Badge size="sm" tone={status.tone}>
                  {status.text}
                </Badge>
              </span>
            )}
            <span className="truncate" title={i.pkg.path}>
              {[
                i.check?.version ? `v${i.check.version}` : "",
                formatBytes(i.pkg.size),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        </div>
        {done ? (
          <span
            className="flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--color-good)]"
            title={tr("pkginst.on_ps5", undefined, "On the PS5")}
          >
            <Check size={16} aria-hidden />
            {tr("pkginst.on_ps5_short", undefined, "On PS5")}
          </span>
        ) : queued ? (
          <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--color-muted)]">
            <Spinner size={12} />
            {tr("pkginst.queued", undefined, "In queue")}
          </span>
        ) : (
          <Button
            size="sm"
            leftIcon={<Download size={14} />}
            disabled={!payloadUp}
            onClick={() =>
              sendToQueue([
                { path: i.pkg.path, size: i.pkg.size, check: i.check },
              ])
            }
          >
            {tr("pkginst.install", undefined, "Install")}
          </Button>
        )}
      </li>
    );
  };

  const groupCard = (g: PkgGroup) => {
    const isOpen =
      open.has(g.key) || view.groupBy !== "game" || groups.length === 1;
    const st = groupStatus(g);
    const missing = g.missing;
    const shownRows = full.has(g.key) ? g.items : g.items.slice(0, FIRST_ROWS);
    return (
      <div key={g.key} data-testid="pkginst-group">
        <Card>
          {view.groupBy !== "none" && (
            <button
              type="button"
              className="flex w-full items-center gap-3 text-start"
              aria-expanded={isOpen}
              onClick={() => setOpen((s) => toggle(s, g.key))}
            >
              {view.groupBy === "game" && (
                <GameIcon
                  host={host}
                  titleId={g.titleId || null}
                  label={g.title}
                  size={48}
                  rounded="rounded"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold" title={g.title}>
                  {g.title}
                </div>
                <div className="line-clamp-2 text-xs text-[var(--color-muted)]">
                  {groupSummary(g)}
                </div>
                <div className="mt-1">
                  <Badge size="sm" tone={st.tone}>
                    {st.text}
                  </Badge>
                </div>
              </div>
              {view.groupBy === "game" &&
                (isOpen ? (
                  <ChevronUp size={18} className="text-[var(--color-muted)]" />
                ) : (
                  <ChevronDown
                    size={18}
                    className="text-[var(--color-muted)]"
                  />
                ))}
            </button>
          )}
          {isOpen && (
            <>
              <ul className="mt-2 flex flex-col divide-y divide-[var(--color-border)]">
                {shownRows.map(row)}
              </ul>
              {g.items.length > shownRows.length && (
                <button
                  type="button"
                  className="mt-1 text-sm text-[var(--color-accent)]"
                  onClick={() => setFull((s) => toggle(s, g.key))}
                >
                  {tr(
                    "pkginst.show_more",
                    { count: g.items.length - shownRows.length },
                    "Show {count} more…",
                  )}
                </button>
              )}
              {view.groupBy === "game" && missing > 0 && (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2">
                  <span className="text-xs text-[var(--color-muted)]">
                    {tr(
                      "pkginst.grp.missing",
                      { count: missing },
                      "{count} missing on the PS5",
                    )}
                  </span>
                  <Button
                    size="sm"
                    variant="primary"
                    leftIcon={<ListChecks size={14} />}
                    disabled={!payloadUp}
                    onClick={() => installGroup(g)}
                  >
                    {tr(
                      "pkginst.grp.install_missing",
                      { count: missing },
                      "Install missing ({count})",
                    )}
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    );
  };

  return (
    <div className="app-page flex flex-col gap-4">
      <PageHeader
        icon={Package}
        title={tr("pkginst.title", undefined, "PKG Installer")}
        description={tr(
          "pkginst.subtitle",
          undefined,
          "Every package in the server's folders: games, backports, DLC and updates. Install adds one to the PS5's queue with Stream & install; you stay on this page.",
        )}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              leftIcon={<ListChecks size={14} />}
              onClick={installAll}
              disabled={!payloadUp || checking || plan.install.length === 0}
              title={tr(
                "pkginst.install_all_hint",
                undefined,
                "Installs what the PS5 doesn't have yet or has older: games, then updates, then DLC.",
              )}
            >
              {tr(
                "pkginst.install_all",
                { count: plan.install.length },
                "Install all ({count})",
              )}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw size={14} />}
              onClick={() => {
                // A rescan asks the console again about everything.
                for (const k of [...relationCache.keys()])
                  if (k.startsWith(`${host}|`)) relationCache.delete(k);
                void scan();
              }}
              disabled={scanning}
            >
              {tr("pkginst.rescan", undefined, "Rescan")}
            </Button>
          </div>
        }
      />
      {!payloadUp && (
        <ErrorCard
          title={tr(
            "pkginst.no_ps5",
            undefined,
            "Connect to the PS5 and start the helper to install packages.",
          )}
        />
      )}
      {error && <ErrorCard title={error} />}
      <Input
        aria-label={tr("pkginst.search", undefined, "Search packages")}
        placeholder={tr(
          "pkginst.search_games",
          undefined,
          "Search games, Title ID…",
        )}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        leftIcon={<Search size={14} />}
      />
      <div
        className="-mt-1 flex gap-1.5 overflow-x-auto pb-1"
        role="radiogroup"
        aria-label={tr("pkginst.f.kind", undefined, "Kind")}
      >
        {kindChips.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={view.kind === c.value}
            onClick={() => updateView({ kind: c.value })}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs ${
              view.kind === c.value
                ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-white"
                : "border-[var(--color-border)] text-[var(--color-muted)]"
            }`}
          >
            {c.label}{" "}
            <span className="font-semibold opacity-80">{counts[c.value]}</span>
          </button>
        ))}
      </div>
      <div className="-mt-1 flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          ariaLabel={tr("pkginst.f.show", undefined, "Show")}
          value={view.show}
          onChange={(v) => updateView({ show: v as ShowFilter })}
          segments={[
            {
              value: "missing",
              label: tr("pkginst.f.missing", undefined, "Missing"),
            },
            {
              value: "installed",
              label: tr("pkginst.f.installed", undefined, "Installed"),
            },
            {
              value: "all",
              label: tr("pkginst.f.every", undefined, "Everything"),
            },
          ]}
        />
        <div className="flex items-center gap-2">
          <Select
            aria-label={tr("pkginst.sort", undefined, "Sort")}
            block={false}
            value={view.sort}
            onChange={(e) => updateView({ sort: e.target.value as PkgSort })}
            options={[
              {
                value: "name",
                label: tr("pkginst.sort.name", undefined, "Name A–Z"),
              },
              {
                value: "largest",
                label: tr("pkginst.sort.largest", undefined, "Largest first"),
              },
              {
                value: "missing",
                label: tr(
                  "pkginst.sort.missing",
                  undefined,
                  "Most missing first",
                ),
              },
              {
                value: "titleid",
                label: tr("pkginst.sort.titleid", undefined, "Title ID"),
              },
            ]}
          />
          <Select
            aria-label={tr("pkginst.group_by", undefined, "Group")}
            block={false}
            value={view.groupBy}
            onChange={(e) =>
              updateView({ groupBy: e.target.value as PkgGroupBy })
            }
            options={[
              {
                value: "game",
                label: tr("pkginst.group.game", undefined, "Per game"),
              },
              {
                value: "folder",
                label: tr("pkginst.group.folder", undefined, "Per folder"),
              },
              {
                value: "none",
                label: tr("pkginst.group.none", undefined, "One list"),
              },
            ]}
          />
        </div>
      </div>
      {pkgs === null || (scanning && pkgs.length === 0) ? (
        <div className="flex items-center gap-2 text-sm text-[var(--color-muted)]">
          <Spinner size={14} />
          {tr("pkginst.scanning", undefined, "Looking for packages…")}
        </div>
      ) : pkgs.length > 0 && !headsDone ? (
        <div className="flex items-center gap-2 text-sm text-[var(--color-muted)]">
          <Spinner size={14} />
          {tr(
            "pkginst.reading",
            { n: headsRead, total: pkgs.length },
            "Reading packages… {n} of {total}",
          )}
        </div>
      ) : pkgs.length === 0 ? (
        <EmptyState
          icon={Package}
          title={tr("pkginst.none", undefined, "No packages found")}
          message={tr(
            "pkginst.none_body",
            undefined,
            "Put .pkg files in one of the server's folders, then Rescan.",
          )}
        />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Package}
          title={tr("pkginst.none_shown", undefined, "Nothing to show")}
          message={tr(
            "pkginst.none_shown_body",
            undefined,
            "No package matches the search and filters.",
          )}
        />
      ) : (
        <>
          <div className="text-xs uppercase tracking-wider text-[var(--color-muted)]">
            {tr(
              "pkginst.shown",
              {
                groups: groups.length,
                count: groups.reduce((n, g) => n + g.items.length, 0),
              },
              "{groups} groups · {count} packages",
            )}
          </div>
          {groups.map(groupCard)}
        </>
      )}
    </div>
  );
}
