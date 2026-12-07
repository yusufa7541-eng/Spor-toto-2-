import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPSTREAM_STATE_URL = 'https://spor-toto-pq4n.onrender.com/api/state';
const CACHE_DIR = path.join(__dirname, '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'auto-sync-cache.json');

const BULLETIN_TTL_MS = 15 * 60 * 1000; // 15 minutes (percentages, live scores, YT)
const INTEL_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours (free ESPN + Google News RSS, zero API quota)

type FormRes = 'G' | 'B' | 'M';

interface MatchInput {
  id: number;
  home: string;
  away: string;
  date?: string;
  league?: string;
}

interface MatchIntelResultItem {
  id: number;
  missingHome: string;
  missingAway: string;
  lineupHome: string;
  lineupAway: string;
  highlight: string;
  formHome?: FormRes[];
  formAway?: FormRes[];
  last5Home?: { r: FormRes; text: string }[];
  last5Away?: { r: FormRes; text: string }[];
  standingsHome?: string;
  standingsAway?: string;
  sources: { title: string; uri: string }[];
}

interface AutoCacheState {
  bulletin: {
    data: Record<string, unknown> | null;
    fetchedAt: number;
  };
  intel: {
    signature: string;
    items: MatchIntelResultItem[];
    updatedAtISO: string;
    fetchedAt: number;
  };
}

let cacheState: AutoCacheState = {
  bulletin: { data: null, fetchedAt: 0 },
  intel: { signature: '', items: [], updatedAtISO: '', fetchedAt: 0 }
};

let inFlightBulletin: Promise<Record<string, unknown> | null> | null = null;
let inFlightIntel: Promise<void> | null = null;

function loadCacheFromDisk() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        if (parsed.bulletin) cacheState.bulletin = parsed.bulletin;
        if (parsed.intel) cacheState.intel = parsed.intel;
      }
    }
  } catch {
    // ignore corrupt cache file
  }
}

function saveCacheToDisk() {
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cacheState), 'utf-8');
  } catch {
    // ignore read-only disk
  }
}

function buildFixtureSignature(matches: MatchInput[]): string {
  return matches.map((m) => `${m.id}:${m.home}-${m.away}`).join('|');
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/đ/g, 'd')
    .trim();
}

function normalizeTeamName(raw: string): string {
  return normalizeText(raw)
    .replace(/\b(fc|cf|sc|ac|as|rc|rb|fk|sk|sv|afc|bsc|1907|lizbon|cp)\b/g, ' ')
    .replace(/\bb\.\s*/g, 'borussia ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function teamMatchScore(target: string, candidate: string): number {
  const a = normalizeTeamName(target);
  const b = normalizeTeamName(candidate);
  if (!a || !b) return 0;
  if (a === b) return 100;
  if (a.includes(b) || b.includes(a)) return 85;
  const aliases: Record<string, string[]> = {
    'borussia dortmund': ['b dortmund', 'dortmund'],
    'borussia leverkusen': ['bayer leverkusen', 'leverkusen'],
    'bayer leverkusen': ['borussia leverkusen', 'leverkusen'],
    internazionale: ['inter', 'inter milan'],
    'paris saint germain': ['psg', 'paris sg'],
    'manchester united': ['man utd', 'man united'],
    'manchester city': ['man city'],
    'atletico madrid': ['atletico', 'atletico de madrid'],
    sporting: ['sporting cp', 'sporting lisbon', 'sporting lizbon'],
    lask: ['lask linz'],
    'bodo glimt': ['bodo', 'bodoe glimt'],
    'aek athens': ['aek']
  };
  for (const [key, list] of Object.entries(aliases)) {
    const group = [key, ...list];
    if (group.some((g) => a.includes(g)) && group.some((g) => b.includes(g))) {
      return 80;
    }
  }
  const tokensA = a.split(' ').filter((t) => t.length >= 3);
  const tokensB = b.split(' ').filter((t) => t.length >= 3);
  const hits = tokensA.filter((t) => tokensB.some((tb) => tb.includes(t) || t.includes(tb))).length;
  return hits > 0 ? Math.min(70, hits * 35) : 0;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

interface SgInjuryRow {
  player: string;
  games: number;
}

interface SgTeamBlock {
  title: string;
  isUefa: boolean;
  rows: SgInjuryRow[];
}

const SG_LEAGUE_URLS: { url: string; isUefa: boolean }[] = [
  { url: 'https://www.sportsgambler.com/injuries/football/uefa-champions-league/', isUefa: true },
  { url: 'https://www.sportsgambler.com/injuries/football/uefa-europa-league/', isUefa: true },
  { url: 'https://www.sportsgambler.com/injuries/football/uefa-europa-conference-league/', isUefa: true },
  { url: 'https://www.sportsgambler.com/injuries/football/turkey-super-lig/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/england-premier-league/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/spain-la-liga/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/italy-serie-a/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/germany-bundesliga/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/france-ligue-1/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/netherlands-eredivisie/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/portugal-primeira-liga/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/belgium-first-division-a/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/austria-bundesliga/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/greece-super-league/', isUefa: false },
  { url: 'https://www.sportsgambler.com/injuries/football/norway-eliteserien/', isUefa: false }
];

async function fetchSportsGamblerAll(): Promise<SgTeamBlock[]> {
  const results = await Promise.all(
    SG_LEAGUE_URLS.map(async ({ url, isUefa }) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        const r = await fetch(url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        clearTimeout(timeout);
        if (!r.ok) return [] as SgTeamBlock[];
        const html = await r.text();
        const blocks = html.split(/<div class="injury-block">/i).slice(1);
        return blocks.map((b) => {
          const title = decodeHtmlEntities(
            (b.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
          );
          const rows: SgInjuryRow[] = [
            ...b.matchAll(/<div class="inj-container(?! inj-titles)[^>]*>([\s\S]*?)<\/div>/g)
          ]
            .map((m) => {
              const rowHtml = m[1];
              const player = decodeHtmlEntities(
                (rowHtml.match(/class="inj-player"[^>]*>([\s\S]*?)<\/span>/)?.[1] || '')
                  .replace(/<[^>]+>/g, '')
                  .trim()
              );
              const gamesRaw = (
                rowHtml.match(/class="inj-game[^"]*"[^>]*>([\s\S]*?)<\/span>/)?.[1] || ''
              )
                .replace(/<[^>]+>/g, '')
                .trim();
              const parsed = parseInt(gamesRaw, 10);
              return { player, games: Number.isFinite(parsed) && parsed > 0 ? parsed : 0 };
            })
            .filter((row) => row.player.length > 0);
          return { title, isUefa, rows };
        });
      } catch {
        return [] as SgTeamBlock[];
      }
    })
  );
  return results.flat();
}

const ESPN_DOMESTIC_LEAGUES = [
  'tur.1',
  'eng.1',
  'esp.1',
  'ita.1',
  'ger.1',
  'fra.1',
  'ned.1',
  'por.1',
  'bel.1',
  'gre.1',
  'aut.1',
  'nor.1'
];

interface EspnRosterPlayer {
  name: string;
  norm: string;
  appearances: number;
}

async function fetchEspnTeamAppearances(
  teamNames: string[]
): Promise<Map<string, EspnRosterPlayer[]>> {
  const result = new Map<string, EspnRosterPlayer[]>();
  const leagueTeams: { league: string; id: string; displayName: string }[] = [];

  await Promise.all(
    ESPN_DOMESTIC_LEAGUES.map(async (lg) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        const r = await fetch(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/teams?limit=50`,
          { signal: controller.signal }
        );
        clearTimeout(timeout);
        if (!r.ok) return;
        const j = (await r.json()) as {
          sports?: Array<{
            leagues?: Array<{
              teams?: Array<{ team?: { id?: string; displayName?: string } }>;
            }>;
          }>;
        };
        for (const item of j.sports?.[0]?.leagues?.[0]?.teams ?? []) {
          if (item.team?.id && item.team?.displayName) {
            leagueTeams.push({ league: lg, id: item.team.id, displayName: item.team.displayName });
          }
        }
      } catch {
        // ignore league list error
      }
    })
  );

  const matchedTargets: { teamName: string; league: string; id: string }[] = [];
  for (const tName of teamNames) {
    let best: { league: string; id: string; score: number } | null = null;
    for (const lt of leagueTeams) {
      const sc = teamMatchScore(tName, lt.displayName);
      if (sc >= 75 && (!best || sc > best.score)) {
        best = { league: lt.league, id: lt.id, score: sc };
      }
    }
    if (best) {
      matchedTargets.push({ teamName: tName, league: best.league, id: best.id });
    }
  }

  for (let i = 0; i < matchedTargets.length; i += 6) {
    const batch = matchedTargets.slice(i, i + 6);
    await Promise.all(
      batch.map(async (target) => {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 7000);
          const r = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${target.league}/teams/${target.id}/roster`,
            { signal: controller.signal }
          );
          clearTimeout(timeout);
          if (!r.ok) return;
          const j = (await r.json()) as {
            athletes?: Array<{
              fullName?: string;
              displayName?: string;
              statistics?: {
                splits?: {
                  categories?: Array<{
                    stats?: Array<{ name?: string; value?: number }>;
                  }>;
                };
              };
            }>;
          };
          const players: EspnRosterPlayer[] = (j.athletes ?? [])
            .map((a) => {
              const name = a.fullName || a.displayName || '';
              const apps =
                a.statistics?.splits?.categories
                  ?.flatMap((c) => c.stats ?? [])
                  .find((s) => s.name === 'appearances')?.value ?? 0;
              return {
                name,
                norm: normalizeText(name).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(),
                appearances: Number.isFinite(apps) ? Math.round(apps) : 0
              };
            })
            .filter((p) => p.name.length > 0);
          result.set(target.teamName, players);
        } catch {
          // ignore roster error
        }
      })
    );
  }

  return result;
}

function normalizePlayerName(name: string): string {
  return normalizeText(name).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function findPlayerAppearances(playerName: string, roster: EspnRosterPlayer[]): number {
  const normTarget = normalizePlayerName(playerName);
  if (!normTarget || roster.length === 0) return 0;

  const exact = roster.find((p) => p.norm === normTarget);
  if (exact) return exact.appearances;

  const tokens = normTarget.split(' ').filter((t) => t.length >= 2);
  const lastToken = tokens[tokens.length - 1];
  const firstInitial = tokens[0]?.[0];

  const matchByLast = roster.filter((p) => {
    const pTokens = p.norm.split(' ');
    const pLast = pTokens[pTokens.length - 1];
    if (pLast === lastToken && lastToken.length >= 4) {
      if (tokens.length === 1) return true;
      return !firstInitial || pTokens[0]?.[0] === firstInitial;
    }
    return p.norm.includes(normTarget) || normTarget.includes(p.norm);
  });

  if (matchByLast.length > 0) {
    return Math.max(...matchByLast.map((p) => p.appearances));
  }
  return 0;
}

interface EspnEventRef {
  league: string;
  eventId: string;
  homeName: string;
  awayName: string;
}

async function collectEspnEvents(matches: MatchInput[]): Promise<EspnEventRef[]> {
  const leagues = [
    'uefa.champions',
    'uefa.europa',
    'uefa.europa.conf',
    'tur.1',
    'eng.1',
    'esp.1',
    'ita.1',
    'ger.1',
    'fra.1'
  ];

  // Collect YYYYMMDD dates from matches (DD.MM) + today/next 2 days
  const dateSet = new Set<string>();
  const now = new Date();
  const year = now.getUTCFullYear();
  for (let offset = 0; offset <= 4; offset++) {
    const d = new Date(now.getTime() + offset * 86400000);
    dateSet.add(d.toISOString().slice(0, 10).replace(/-/g, ''));
  }
  for (const m of matches) {
    const dt = (m.date || '').match(/^(\d{2})\.(\d{2})/);
    if (dt) {
      dateSet.add(`${year}${dt[2]}${dt[1]}`);
    }
  }

  const dates = Array.from(dateSet).slice(0, 5);
  const refs: EspnEventRef[] = [];
  const seenIds = new Set<string>();

  // Fetch default scoreboards + match dates for UEFA & TR first
  const primaryLeagues = leagues.slice(0, 4);
  const fetches: Promise<void>[] = [];

  for (const lg of leagues) {
    const queryDates = primaryLeagues.includes(lg) ? ['', ...dates] : [''];
    for (const dt of queryDates) {
      const qs = dt ? `?dates=${dt}` : '';
      fetches.push(
        (async () => {
          try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 7000);
            const r = await fetch(
              `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard${qs}`,
              { signal: controller.signal }
            );
            clearTimeout(timeout);
            if (!r.ok) return;
            const d = (await r.json()) as {
              events?: Array<{
                id?: string;
                competitions?: Array<{
                  competitors?: Array<{ homeAway?: string; team?: { displayName?: string } }>;
                }>;
              }>;
            };
            for (const ev of d.events ?? []) {
              if (!ev.id || seenIds.has(ev.id)) continue;
              const comps = ev.competitions?.[0]?.competitors ?? [];
              const homeC = comps.find((c) => c.homeAway === 'home');
              const awayC = comps.find((c) => c.homeAway === 'away');
              if (homeC?.team?.displayName && awayC?.team?.displayName) {
                seenIds.add(ev.id);
                refs.push({
                  league: lg,
                  eventId: ev.id,
                  homeName: homeC.team.displayName,
                  awayName: awayC.team.displayName
                });
              }
            }
          } catch {
            // ignore individual league fetch error
          }
        })()
      );
    }
  }

  await Promise.all(fetches);
  return refs;
}

function mapEspnResult(res?: string): FormRes {
  const r = (res || '').toUpperCase();
  if (r === 'W') return 'G';
  if (r === 'D') return 'B';
  return 'M';
}

interface EspnSummaryExtracted {
  formHome?: FormRes[];
  formAway?: FormRes[];
  last5Home?: { r: FormRes; text: string }[];
  last5Away?: { r: FormRes; text: string }[];
  lineupHome?: string;
  lineupAway?: string;
  missingHome?: string;
  missingAway?: string;
  standingsHome?: string;
  standingsAway?: string;
}

async function fetchEspnMatchSummary(
  ref: EspnEventRef,
  match: MatchInput
): Promise<EspnSummaryExtracted> {
  const out: EspnSummaryExtracted = {};
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const r = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${ref.league}/summary?event=${ref.eventId}`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);
    if (!r.ok) return out;
    const d = (await r.json()) as {
      lastFiveGames?: Array<{
        team?: { displayName?: string };
        events?: Array<{
          gameResult?: string;
          score?: string;
          opponent?: { displayName?: string };
        }>;
      }>;
      rosters?: Array<{
        homeAway?: string;
        team?: { displayName?: string };
        roster?: Array<{
          starter?: boolean;
          athlete?: { displayName?: string; shortName?: string };
        }>;
      }>;
      injuries?: Array<{
        team?: { displayName?: string };
        injuries?: Array<{
          status?: string;
          athlete?: { displayName?: string };
          details?: { type?: string };
        }>;
      }>;
      standings?: {
        groups?: Array<{
          standings?: {
            entries?: Array<{
              team?: string | { displayName?: string };
              stats?: Array<{ abbreviation?: string; displayValue?: string }>;
            }>;
          };
        }>;
      };
    };

    // Last 5 games
    for (const l5 of d.lastFiveGames ?? []) {
      const tName = l5.team?.displayName || '';
      const isHome = teamMatchScore(match.home, tName) >= teamMatchScore(match.away, tName);
      const parsed = (l5.events ?? []).slice(0, 5).map((e) => {
        const res = mapEspnResult(e.gameResult);
        return {
          r: res,
          text: `${e.opponent?.displayName || 'Rakip'} (${e.score || '-'})`
        };
      });
      if (parsed.length > 0) {
        if (isHome) {
          out.formHome = parsed.map((p) => p.r);
          out.last5Home = parsed;
        } else {
          out.formAway = parsed.map((p) => p.r);
          out.last5Away = parsed;
        }
      }
    }

    // Starting XI if already published on ESPN
    for (const rost of d.rosters ?? []) {
      const tName = rost.team?.displayName || '';
      const isHome =
        rost.homeAway === 'home' ||
        teamMatchScore(match.home, tName) > teamMatchScore(match.away, tName);
      const starters = (rost.roster ?? [])
        .filter((p) => p.starter && (p.athlete?.shortName || p.athlete?.displayName))
        .map((p) => p.athlete?.shortName || p.athlete?.displayName || '')
        .slice(0, 11);
      if (starters.length >= 7) {
        const txt = `İlk 11: ${starters.join(', ')}`;
        if (isHome) out.lineupHome = txt;
        else out.lineupAway = txt;
      }
    }

    // Official ESPN injuries if present (names only)
    for (const injGroup of d.injuries ?? []) {
      const tName = injGroup.team?.displayName || '';
      const isHome = teamMatchScore(match.home, tName) >= teamMatchScore(match.away, tName);
      const list = (injGroup.injuries ?? [])
        .slice(0, 6)
        .map((ij) => ij.athlete?.displayName || '')
        .filter(Boolean);
      if (list.length > 0) {
        if (isHome) out.missingHome = list.join(', ');
        else out.missingAway = list.join(', ');
      }
    }

    // Standings summary if present
    const entries = d.standings?.groups?.[0]?.standings?.entries ?? [];
    for (let idx = 0; idx < entries.length; idx++) {
      const ent = entries[idx];
      const tName = typeof ent.team === 'string' ? ent.team : ent.team?.displayName || '';
      const hScore = teamMatchScore(match.home, tName);
      const aScore = teamMatchScore(match.away, tName);
      if (hScore < 60 && aScore < 60) continue;
      const stat = (abbr: string) =>
        ent.stats?.find((s) => s.abbreviation === abbr)?.displayValue || '';
      const pts = stat('P') || stat('PTS');
      const gp = stat('GP');
      const rk = stat('RK') || stat('POS') || String(idx + 1);
      if (pts) {
        const summary = `${rk}. sıra · ${pts} P (${gp || '?'} maç)`;
        if (hScore >= aScore && !out.standingsHome) out.standingsHome = summary;
        if (aScore > hScore && !out.standingsAway) out.standingsAway = summary;
      }
    }
  } catch {
    // ignore ESPN summary failure
  }
  return out;
}

function findBestSgBlock(
  teamName: string,
  blocks: SgTeamBlock[],
  wantUefa: boolean
): SgTeamBlock | null {
  let best: { block: SgTeamBlock; score: number } | null = null;
  for (const b of blocks) {
    if (b.isUefa !== wantUefa) continue;
    const sc = teamMatchScore(teamName, b.title);
    if (sc >= 75 && (!best || sc > best.score)) {
      best = { block: b, score: sc };
    }
  }
  return best?.block ?? null;
}

function buildMissingSummary(
  teamName: string,
  isEuMatch: boolean,
  sgBlocks: SgTeamBlock[],
  espnRoster: EspnRosterPlayer[],
  espnInjuryNamesRaw?: string
): string {
  const uefaBlock = findBestSgBlock(teamName, sgBlocks, true);
  const domBlock = findBestSgBlock(teamName, sgBlocks, false);

  const primaryRows =
    isEuMatch && uefaBlock && uefaBlock.rows.length > 0
      ? uefaBlock.rows
      : domBlock?.rows ?? uefaBlock?.rows ?? [];

  const uefaMap = new Map<string, number>();
  for (const r of uefaBlock?.rows ?? []) {
    uefaMap.set(normalizePlayerName(r.player), r.games);
  }
  const domMap = new Map<string, number>();
  for (const r of domBlock?.rows ?? []) {
    domMap.set(normalizePlayerName(r.player), r.games);
  }

  const combined = new Map<string, { name: string; matches: number }>();

  for (const r of primaryRows) {
    const norm = normalizePlayerName(r.player);
    if (!norm || combined.has(norm)) continue;
    const espnApps = findPlayerAppearances(r.player, espnRoster);
    const domGames = Math.max(espnApps, domMap.get(norm) ?? 0);
    const uefaGames = uefaMap.get(norm) ?? 0;
    combined.set(norm, { name: r.player, matches: domGames + uefaGames });
  }

  if (espnInjuryNamesRaw) {
    for (const rawName of espnInjuryNamesRaw.split(',').map((s) => s.trim()).filter(Boolean)) {
      const norm = normalizePlayerName(rawName);
      if (!norm || combined.has(norm)) continue;
      const espnApps = findPlayerAppearances(rawName, espnRoster);
      const domGames = Math.max(espnApps, domMap.get(norm) ?? 0);
      const uefaGames = uefaMap.get(norm) ?? 0;
      combined.set(norm, { name: rawName, matches: domGames + uefaGames });
    }
  }

  const list = Array.from(combined.values())
    .sort((a, b) => b.matches - a.matches)
    .slice(0, 6);

  if (list.length === 0) return '';
  return list.map((p) => `${p.name} (${p.matches} maç)`).join(', ');
}

async function refreshFreeIntel(matches: MatchInput[]): Promise<void> {
  if (inFlightIntel || matches.length === 0) return inFlightIntel ?? undefined;
  const signature = buildFixtureSignature(matches);

  inFlightIntel = (async () => {
    try {
      const uniqueTeams = Array.from(
        new Set(matches.flatMap((m) => [m.home, m.away]).filter(Boolean))
      );

      const [espnEvents, sgBlocks] = await Promise.all([
        collectEspnEvents(matches),
        fetchSportsGamblerAll()
      ]);
      const espnRosterMap = await fetchEspnTeamAppearances(uniqueTeams);

      const items: MatchIntelResultItem[] = [];
      for (let i = 0; i < matches.length; i += 4) {
        const chunk = matches.slice(i, i + 4);
        const chunkResults = await Promise.all(
          chunk.map(async (m) => {
            let bestRef: EspnEventRef | null = null;
            let bestScore = 0;
            for (const ev of espnEvents) {
              const sDirect =
                teamMatchScore(m.home, ev.homeName) + teamMatchScore(m.away, ev.awayName);
              const sSwap =
                teamMatchScore(m.home, ev.awayName) + teamMatchScore(m.away, ev.homeName);
              const top = Math.max(sDirect, sSwap);
              if (top > bestScore) {
                bestScore = top;
                bestRef = ev;
              }
            }

            const espn =
              bestRef && bestScore >= 130
                ? await fetchEspnMatchSummary(bestRef, m)
                : ({} as EspnSummaryExtracted);

            const isEuMatch = m.league !== 'TR';
            const missingHome = buildMissingSummary(
              m.home,
              isEuMatch,
              sgBlocks,
              espnRosterMap.get(m.home) ?? [],
              espn.missingHome
            );
            const missingAway = buildMissingSummary(
              m.away,
              isEuMatch,
              sgBlocks,
              espnRosterMap.get(m.away) ?? [],
              espn.missingAway
            );

            return {
              id: m.id,
              missingHome,
              missingAway,
              lineupHome: espn.lineupHome || '',
              lineupAway: espn.lineupAway || '',
              highlight: '',
              formHome: espn.formHome,
              formAway: espn.formAway,
              last5Home: espn.last5Home,
              last5Away: espn.last5Away,
              standingsHome: espn.standingsHome,
              standingsAway: espn.standingsAway,
              sources: []
            } satisfies MatchIntelResultItem;
          })
        );
        items.push(...chunkResults);
      }

      cacheState.intel = {
        signature,
        items,
        updatedAtISO: new Date().toISOString(),
        fetchedAt: Date.now()
      };
      saveCacheToDisk();
    } finally {
      inFlightIntel = null;
    }
  })();

  return inFlightIntel;
}

async function fetchBulletinFromUpstream(): Promise<Record<string, unknown> | null> {
  if (inFlightBulletin) return inFlightBulletin;
  inFlightBulletin = (async () => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const response = await fetch(UPSTREAM_STATE_URL, {
        signal: controller.signal,
        headers: { Accept: 'application/json' }
      });
      clearTimeout(timeout);
      if (!response.ok) return cacheState.bulletin.data;
      const data = (await response.json()) as Record<string, unknown>;
      cacheState.bulletin = { data, fetchedAt: Date.now() };
      saveCacheToDisk();
      return data;
    } catch {
      return cacheState.bulletin.data;
    } finally {
      inFlightBulletin = null;
    }
  })();
  return inFlightBulletin;
}

async function runScheduledSync(waitForIntel = false) {
  const now = Date.now();
  const bulletinStale =
    !cacheState.bulletin.data || now - cacheState.bulletin.fetchedAt > BULLETIN_TTL_MS;
  const bulletinData = bulletinStale
    ? await fetchBulletinFromUpstream()
    : cacheState.bulletin.data;

  const rawMatches =
    bulletinData && Array.isArray(bulletinData.matches)
      ? (bulletinData.matches as MatchInput[])
      : [];

  if (rawMatches.length === 15) {
    const sig = buildFixtureSignature(rawMatches);
    const intelExpired =
      cacheState.intel.signature !== sig ||
      cacheState.intel.items.length === 0 ||
      now - cacheState.intel.fetchedAt > INTEL_TTL_MS;

    if (intelExpired) {
      const p = refreshFreeIntel(rawMatches);
      if (waitForIntel) {
        await p;
      }
    }
  }
}

async function startServer() {
  loadCacheFromDisk();

  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  // Unified zero-quota auto-cached endpoint: Render bulletin + ESPN form/standings/lineups + Google News RSS
  app.get('/api/auto-data', async (_req, res) => {
    try {
      await runScheduledSync(false);
      res.json({
        bulletin: cacheState.bulletin.data,
        bulletinFetchedAt: cacheState.bulletin.fetchedAt
          ? new Date(cacheState.bulletin.fetchedAt).toISOString()
          : null,
        intel: {
          items: cacheState.intel.items,
          updatedAtISO: cacheState.intel.updatedAtISO || null,
          nextRefreshISO: cacheState.intel.fetchedAt
            ? new Date(cacheState.intel.fetchedAt + INTEL_TTL_MS).toISOString()
            : null,
          pending: Boolean(inFlightIntel)
        }
      });
    } catch {
      res.status(502).json({ error: 'Otomatik veri servisine şu an ulaşılamıyor.' });
    }
  });

  app.get('/api/live-state', async (_req, res) => {
    const now = Date.now();
    const data =
      !cacheState.bulletin.data || now - cacheState.bulletin.fetchedAt > BULLETIN_TTL_MS
        ? await fetchBulletinFromUpstream()
        : cacheState.bulletin.data;
    if (!data) {
      res.status(502).json({ error: 'Upstream state unavailable' });
      return;
    }
    res.json(data);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
    setTimeout(() => {
      void runScheduledSync(false);
    }, 2000);
    setInterval(() => {
      void runScheduledSync(false);
    }, BULLETIN_TTL_MS);
  });
}

startServer();
