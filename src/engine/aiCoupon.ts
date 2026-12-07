import { createDefaultFilters } from '../data/initialWeek21';
import {
  AiCouponData,
  FilterConfig,
  MatchItem,
  PickOption,
  SystemMode,
  YouTubeChannel
} from '../types/toto';
import { generateFilteredColumns, getBlendedWeights } from './totoEngine';

export interface AiGenerationParams {
  matches: MatchItem[];
  ytChannels: YouTubeChannel[];
  unitPrice: number;
  minTL: number;
  maxTL: number;
  strategy: 'balanced' | 'safe' | 'contrarian';
}

interface MatchUncertaintyInfo {
  m: MatchItem;
  top1: [PickOption, number];
  top2: [PickOption, number];
  top3: [PickOption, number];
  entropy: number; // 0..1 normalized Shannon entropy
  margin: number; // top1 - top2 in %
  uncertainty: number; // 0..100 composite uncertainty score
  ytSpread: number; // number of distinct picks across YouTube channels
}

function evaluateMatchUncertainties(
  matches: MatchItem[],
  ytChannels: YouTubeChannel[]
): MatchUncertaintyInfo[] {
  return matches.map((m) => {
    const bw = getBlendedWeights(m, ytChannels);
    const total = Math.max(1, bw.weights['1'] + bw.weights.X + bw.weights['2']);
    const probs = [bw.weights['1'] / total, bw.weights.X / total, bw.weights['2'] / total];
    const entropy =
      -probs.reduce((acc, p) => (p > 0.001 ? acc + p * Math.log(p) : acc), 0) /
      Math.log(3);

    const sorted = (
      [
        ['1', bw.weights['1']],
        ['X', bw.weights.X],
        ['2', bw.weights['2']]
      ] as [PickOption, number][]
    ).sort((a, b) => b[1] - a[1]);

    const ytDistinct = new Set<PickOption>();
    ytChannels.forEach((ch) => {
      (ch.picks[m.id] ?? []).forEach((o) => ytDistinct.add(o));
    });

    const margin = sorted[0][1] - sorted[1][1];
    // Composite uncertainty: entropy (60%) + narrow margin (30%) + YouTube disagreement (10%)
    const marginFactor = Math.max(0, 1 - margin / 55);
    const ytFactor = ytDistinct.size >= 3 ? 1 : ytDistinct.size === 2 ? 0.5 : 0;
    const uncertainty = Math.round((entropy * 0.6 + marginFactor * 0.3 + ytFactor * 0.1) * 100);

    return {
      m,
      top1: sorted[0],
      top2: sorted[1],
      top3: sorted[2],
      entropy,
      margin,
      uncertainty,
      ytSpread: ytDistinct.size
    };
  });
}

/**
 * Generates an uncertainty-driven, deeply filtered AI coupon inside [minTL, maxTL].
 * - Does NOT hardcode Kapalı/Çifte/Banko counts: assigns 3-way / 2-way / 1-way dynamically
 *   based on each match's entropy, margin, form parity, and YouTube disagreement.
 * - Expands the raw base coverage wide enough to include genuine uncertain matches,
 *   then applies multi-layer statistical filters (expected surprise bell-curve, draws, upsets,
 *   home/away balance, consecutive streaks, and uncertain-cluster constraints) down to budget.
 */
export function buildAiCoupon(params: AiGenerationParams): AiCouponData {
  const { matches, ytChannels, unitPrice, minTL, maxTL, strategy } = params;

  const safeUnit = Math.max(1, unitPrice);
  const minCols = Math.max(1, Math.floor(minTL / safeUnit));
  const maxCols = Math.max(minCols, Math.floor(maxTL / safeUnit));
  const targetCols = Math.round((minCols + maxCols) / 2);

  const evaluated = evaluateMatchUncertainties(matches, ytChannels);
  // Sort descending by uncertainty so index 0 is the most unpredictable match
  const byUncertainty = [...evaluated].sort((a, b) => b.uncertainty - a.uncertainty);

  // 1) Organic uncertainty-based assignment (no fixed K/C counts!)
  const pickCounts = new Map<number, 1 | 2 | 3>();
  byUncertainty.forEach((item) => {
    const topProb = item.top1[1];
    const thirdProb = item.top3[1];
    if (
      topProb < 47 ||
      (item.entropy >= 0.89 && thirdProb >= 15) ||
      (item.ytSpread === 3 && topProb < 55)
    ) {
      pickCounts.set(item.m.id, 3); // Kapalı
    } else if (topProb < 68 || item.margin < 34 || item.ytSpread >= 2) {
      pickCounts.set(item.m.id, 2); // Çifte
    } else {
      pickCounts.set(item.m.id, 1); // Banko
    }
  });

  const computeRaw = () =>
    byUncertainty.reduce((acc, item) => acc * (pickCounts.get(item.m.id) ?? 1), 1);

  // 2) Ensure deep base pool: we WANT wide raw coverage (e.g. 12x..120x targetCols, up to 160,000 raw)
  // so deep statistical filters actually do meaningful elimination instead of rubber-stamping a tiny base.
  const minDesiredRaw = Math.max(targetCols * 14, 1500);
  const maxSafeRaw = 160000;

  // If organic picks yielded too few raw combinations, promote the next most uncertain Banko -> Çifte or Çifte -> Kapalı
  while (computeRaw() < minDesiredRaw) {
    const candidate = [...byUncertainty]
      .filter((item) => (pickCounts.get(item.m.id) ?? 1) < 3)
      .sort((a, b) => b.uncertainty - a.uncertainty)[0];
    if (!candidate) break;
    const cur = pickCounts.get(candidate.m.id) ?? 1;
    pickCounts.set(candidate.m.id, (cur + 1) as 2 | 3);
  }

  // If organic picks exploded beyond 160,000 raw combinations, trim only the LEAST uncertain 3->2 or 2->1
  while (computeRaw() > maxSafeRaw) {
    const leastUncertain = [...byUncertainty]
      .reverse()
      .find((item) => (pickCounts.get(item.m.id) ?? 1) > 1);
    if (!leastUncertain) break;
    const cur = pickCounts.get(leastUncertain.m.id) ?? 2;
    pickCounts.set(leastUncertain.m.id, (cur - 1) as 1 | 2);
  }

  const baseSelections: Record<number, PickOption[]> = {};
  let baseKapali = 0;
  let baseCifte = 0;
  let baseBanko = 0;

  byUncertainty.forEach((item) => {
    const cnt = pickCounts.get(item.m.id) ?? 1;
    if (cnt === 3) {
      baseKapali++;
      baseSelections[item.m.id] = [item.top1[0], item.top2[0], item.top3[0]];
    } else if (cnt === 2) {
      baseCifte++;
      baseSelections[item.m.id] = [item.top1[0], item.top2[0]];
    } else {
      baseBanko++;
      baseSelections[item.m.id] = [item.top1[0]];
    }
  });

  // 3) Build deep, probability-calibrated multi-layer filters
  const baseFilters = createDefaultFilters(matches);
  const trCount = matches.filter((m) => m.league === 'TR').length;
  const euCount = matches.filter((m) => m.league === 'EU').length;

  // Compute expected counts across the 15 matches given blended probabilities
  let expSurp = 0;
  let expDraw = 0;
  let expHome = 0;
  let expAway = 0;

  evaluated.forEach((item) => {
    const w = getBlendedWeights(item.m, ytChannels).weights;
    const tot = Math.max(1, w['1'] + w.X + w['2']);
    const p1 = w['1'] / tot;
    const pX = w.X / tot;
    const p2 = w['2'] / tot;
    const fav = Object.entries(item.m.pct).sort((a, b) => b[1] - a[1])[0][0] as PickOption;
    const pFav = fav === '1' ? p1 : fav === 'X' ? pX : p2;
    expSurp += 1 - pFav;
    expDraw += pX;
    expHome += p1;
    expAway += p2;
  });

  // Top 6 most uncertain matches form the AI's "Sürpriz Kümesi" (customGroupIds)
  const uncertainCluster = new Set(byUncertainty.slice(0, 6).map((x) => x.m.id));
  const clusterMultiCount = byUncertainty
    .slice(0, 6)
    .filter((x) => (pickCounts.get(x.m.id) ?? 1) >= 2).length;

  const shift = strategy === 'safe' ? -1 : strategy === 'contrarian' ? 1.5 : 0;
  const surpMin = Math.max(1, Math.round(expSurp - 1.5 + shift));
  const surpMax = Math.min(13, Math.max(surpMin + 2, Math.round(expSurp + 1.5 + shift)));
  const drawMin = Math.max(1, Math.round(expDraw - 1.3 + (strategy === 'contrarian' ? 0.5 : 0)));
  const drawMax = Math.min(8, Math.max(drawMin + 1, Math.round(expDraw + 1.2)));
  const upsetMin = strategy === 'contrarian' ? 1 : 0;
  const upsetMax = strategy === 'safe' ? 2 : strategy === 'contrarian' ? 5 : 3;

  const homeMin = Math.max(2, Math.round(expHome - 2.5));
  const homeMax = Math.min(13, Math.max(homeMin + 3, Math.round(expHome + 2.5)));
  const awayMin = Math.max(1, Math.round(expAway - 2.2));
  const awayMax = Math.min(11, Math.max(awayMin + 3, Math.round(expAway + 2.2)));

  const customMin = Math.min(clusterMultiCount, strategy === 'safe' ? 1 : 2);
  const customMax = Math.min(6, Math.max(customMin + 2, 5));

  const strictFilters: FilterConfig = {
    ...baseFilters,
    totalSurpMin: surpMin,
    totalSurpMax: surpMax,
    drawMin,
    drawMax,
    upsetMin,
    upsetMax,
    homeMin,
    homeMax,
    awayMin,
    awayMax,
    trSurpMin: trCount >= 4 ? 1 : 0,
    trSurpMax: trCount,
    trDrawMin: 0,
    trDrawMax: Math.max(0, Math.min(trCount, drawMax)),
    euSurpMin: euCount >= 6 ? Math.max(1, Math.round(surpMin * (euCount / 15) - 1)) : 0,
    euSurpMax: euCount,
    euDrawMin: 0,
    euDrawMax: Math.max(0, Math.min(euCount, drawMax)),
    maxSeq1: strategy === 'safe' ? 4 : 3,
    maxSeqX: 2,
    maxSeq2: 3,
    seqExcludeBanko: true,
    customMin,
    customMax
  };

  // Run deep filtering; if too tight (< minCols), step-relax gradually
  let activeFilters = { ...strictFilters };
  let result = generateFilteredColumns({
    matches,
    selections: baseSelections,
    filters: activeFilters,
    customBanko: {},
    customGroupIds: uncertainCluster,
    systemMode: 'exact' as SystemMode,
    ytChannels
  });

  if (result.columns.length < minCols) {
    // Relaxation Step 1: Widen custom cluster & streak bounds
    activeFilters = {
      ...activeFilters,
      customMin: Math.max(0, customMin - 1),
      customMax: 6,
      maxSeq1: 5,
      maxSeqX: 3,
      maxSeq2: 4,
      homeMin: Math.max(0, homeMin - 2),
      homeMax: Math.min(15, homeMax + 2),
      awayMin: Math.max(0, awayMin - 2),
      awayMax: Math.min(15, awayMax + 2)
    };
    result = generateFilteredColumns({
      matches,
      selections: baseSelections,
      filters: activeFilters,
      customBanko: {},
      customGroupIds: uncertainCluster,
      systemMode: 'exact',
      ytChannels
    });
  }

  if (result.columns.length < minCols) {
    // Relaxation Step 2: Widen surprise / draw / upset bands by +-2
    activeFilters = {
      ...activeFilters,
      totalSurpMin: Math.max(0, activeFilters.totalSurpMin - 2),
      totalSurpMax: Math.min(15, activeFilters.totalSurpMax + 2),
      drawMin: Math.max(0, activeFilters.drawMin - 1),
      drawMax: Math.min(15, activeFilters.drawMax + 2),
      upsetMin: 0,
      upsetMax: Math.min(15, activeFilters.upsetMax + 2),
      trSurpMin: 0,
      euSurpMin: 0
    };
    result = generateFilteredColumns({
      matches,
      selections: baseSelections,
      filters: activeFilters,
      customBanko: {},
      customGroupIds: uncertainCluster,
      systemMode: 'exact',
      ytChannels
    });
  }

  const rawCount = result.rawTotal || computeRaw();
  const filteredCount = result.filteredBeforeReduce;

  // 4) Budget fitting: if filtered pool > maxCols, combine top probability core with diverse spread
  let finalCols: PickOption[][];
  if (result.columns.length > maxCols) {
    // Take top high-probability columns while preserving diversity across the filtered pool
    const topHalfCount = Math.ceil(targetCols * 0.7);
    const diverseCount = targetCols - topHalfCount;
    const picked = result.columns.slice(0, topHalfCount);
    if (diverseCount > 0 && result.columns.length > topHalfCount) {
      const rest = result.columns.slice(topHalfCount, Math.min(result.columns.length, targetCols * 6));
      const step = Math.max(1, Math.floor(rest.length / diverseCount));
      for (let idx = 0; idx < rest.length && picked.length < targetCols; idx += step) {
        picked.push(rest[idx]);
      }
    }
    finalCols = picked.slice(0, targetCols);
  } else {
    finalCols = result.columns;
  }

  // Derive actual match picks represented in finalCols
  const actualSelections: Record<number, PickOption[]> = {};
  matches.forEach((m, i) => {
    const used = new Set<PickOption>();
    finalCols.forEach((col) => used.add(col[i]));
    actualSelections[m.id] = (['1', 'X', '2'] as PickOption[]).filter((o) => used.has(o));
    if (actualSelections[m.id].length === 0) {
      actualSelections[m.id] = baseSelections[m.id];
    }
  });

  const eliminatedPct =
    rawCount > 0 ? Math.max(0, Math.round(((rawCount - filteredCount) / rawCount) * 1000) / 10) : 0;

  const appliedFiltersSummary = `Taban: ${baseKapali}K · ${baseCifte}Ç · ${baseBanko}B | Sürpriz ${activeFilters.totalSurpMin}–${activeFilters.totalSurpMax} · Beraberlik ${activeFilters.drawMin}–${activeFilters.drawMax} · Ters ${activeFilters.upsetMin}–${activeFilters.upsetMax} · Belirsiz Küme ≥${activeFilters.customMin}S · Ardışık (1≤${activeFilters.maxSeq1}, X≤${activeFilters.maxSeqX}, 2≤${activeFilters.maxSeq2})`;

  return {
    selections: actualSelections,
    columns: finalCols,
    unitPrice: safeUnit,
    minTL,
    maxTL,
    strategy,
    generatedAtISO: new Date().toISOString(),
    stats: {
      rawCount,
      filteredCount,
      eliminatedPct,
      kapaliCount: baseKapali,
      cifteCount: baseCifte,
      bankoCount: baseBanko,
      appliedFiltersSummary
    }
  };
}
