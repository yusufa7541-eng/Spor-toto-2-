import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Layers,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import {
  getBlendedWeights,
  getFavoriteOutcome,
  getMatchRiskTags,
  isSurprisePick,
  PICK_OPTIONS
} from '../engine/totoEngine';
import {
  BulletinMode,
  FilterConfig,
  FilterPreset,
  GenerationResult,
  MatchItem,
  PickOption,
  SystemMode,
  YouTubeChannel
} from '../types/toto';
import { MatchAnalysisPane } from './MatchAnalysisPane';
import { TeamCrest } from './TeamCrest';

interface BulletinTabProps {
  weekNo: number;
  matches: MatchItem[];
  selections: Record<number, PickOption[]>;
  expandedMatchIds: Set<number>;
  onToggleExpandMatch: (id: number) => void;
  onClearExpandedMatches: () => void;
  onTogglePick: (matchId: number, opt: PickOption) => void;
  onSetAllFavorites: () => void;
  onSetSmartValuePicks: () => void;
  onClearSelections: () => void;
  bulletinMode: BulletinMode;
  onChangeBulletinMode: (mode: BulletinMode) => void;
  matchResults: Record<number, PickOption | null>;
  matchScores: Record<number, string>;
  onSetMatchResult: (matchId: number, res: PickOption | null) => void;
  onSetMatchScore: (matchId: number, score: string) => void;
  onClearMatchResults: () => void;
  customBanko: Record<number, PickOption>;
  onToggleCustomBanko: (matchId: number, opt: PickOption) => void;
  userNotes: Record<number, string>;
  onUpdateNote: (matchId: number, note: string) => void;
  unitPrice: number;
  onChangeUnitPrice: (price: number) => void;
  filters: FilterConfig;
  onChangeFilters: (next: FilterConfig) => void;
  onResetFilters: () => void;
  systemMode: SystemMode;
  onChangeSystemMode: (mode: SystemMode) => void;
  customGroupIds: Set<number>;
  onToggleCustomGroup: (matchId: number) => void;
  customPresets: FilterPreset[];
  onApplyPreset: (preset: FilterPreset) => void;
  onSavePreset: () => void;
  onDeletePreset: (id: string) => void;
  generation: GenerationResult;
  onRunGenerate: () => void;
  onSaveCoupon: (sourceName: string, cols: PickOption[][], isPlayed: boolean) => void;
  onOpenPacker: () => void;
  ytChannels: YouTubeChannel[];
  onUpdateSquadInfo: (
    matchId: number,
    patch: { missingHome: string; missingAway: string; lineupHome: string; lineupAway: string }
  ) => void;
  onShowToast: (msg: string) => void;
}

const BUILTIN_PRESETS: FilterPreset[] = [
  {
    id: 'low',
    name: 'Düşük Risk (1–3 Sürpriz)',
    totalSurpMin: 1,
    totalSurpMax: 3,
    drawMin: 0,
    drawMax: 2,
    upsetMin: 0,
    upsetMax: 1
  },
  {
    id: 'std',
    name: 'Dengeli (2–6 Sürpriz)',
    totalSurpMin: 2,
    totalSurpMax: 6,
    drawMin: 1,
    drawMax: 4,
    upsetMin: 0,
    upsetMax: 3
  },
  {
    id: 'high',
    name: 'Sürpriz Avcısı (4–8 Sürpriz)',
    totalSurpMin: 4,
    totalSurpMax: 8,
    drawMin: 2,
    drawMax: 5,
    upsetMin: 1,
    upsetMax: 4
  }
];

const SYSTEM_MODES: { id: SystemMode; label: string; desc: string }[] = [
  {
    id: 'exact',
    label: 'Tam Filtre',
    desc: 'Filtrelere uyan tüm kolonları olasılık sırasına göre listeler.'
  },
  {
    id: 'g14',
    label: '14 Garantili',
    desc: 'Filtrelenmiş havuz içinden her kolona en fazla 1 farkla 14 garantili indirgeme yapar.'
  },
  {
    id: 'g13',
    label: '13 Garantili',
    desc: 'Filtrelenmiş havuz içinde en az 13 bilen kolon garantisiyle maliyeti düşürür.'
  },
  {
    id: 'g12',
    label: '12 Garantili',
    desc: 'Geniş kapsamlı oyunlarda en az 12 bilen kolon garantisiyle minimum kolon üretir.'
  }
];

export const BulletinTab: React.FC<BulletinTabProps> = ({
  weekNo,
  matches,
  selections,
  expandedMatchIds,
  onToggleExpandMatch,
  onClearExpandedMatches,
  onTogglePick,
  onSetAllFavorites,
  onSetSmartValuePicks,
  onClearSelections,
  bulletinMode,
  onChangeBulletinMode,
  matchResults,
  matchScores,
  onSetMatchResult,
  onSetMatchScore,
  onClearMatchResults,
  customBanko,
  onToggleCustomBanko,
  userNotes,
  onUpdateNote,
  unitPrice,
  onChangeUnitPrice,
  filters,
  onChangeFilters,
  onResetFilters,
  systemMode,
  onChangeSystemMode,
  customGroupIds,
  onToggleCustomGroup,
  customPresets,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  generation,
  onRunGenerate,
  onSaveCoupon,
  onOpenPacker,
  ytChannels,
  onUpdateSquadInfo,
  onShowToast
}) => {
  const [couponNameInput, setCouponNameInput] = useState('');
  const trCount = useMemo(() => matches.filter((m) => m.league === 'TR').length, [matches]);
  const euCount = useMemo(() => matches.filter((m) => m.league === 'EU').length, [matches]);

  const stats = useMemo(() => {
    let selectedCount = 0;
    let banko = 0;
    let cifte = 0;
    let kapali = 0;
    let rawCols = 1;
    let partialCols = 1;

    matches.forEach((m) => {
      const len = (selections[m.id] ?? []).length;
      if (len > 0) {
        selectedCount++;
        partialCols *= len;
      }
      if (len === 1) banko++;
      else if (len === 2) cifte++;
      else if (len === 3) kapali++;
      rawCols *= len;
    });

    const activeCols =
      selectedCount === matches.length
        ? generation.columns.length
        : selectedCount > 0
          ? partialCols
          : 0;

    return {
      selectedCount,
      banko,
      cifte,
      kapali,
      rawCols,
      activeCols
    };
  }, [matches, selections, generation.columns.length]);

  const expandedMatches = useMemo(
    () => matches.filter((m) => expandedMatchIds.has(m.id)),
    [matches, expandedMatchIds]
  );

  const matchDistribution = useMemo(() => {
    return matches.map((m, i) => {
      let c1 = 0;
      let cX = 0;
      let c2 = 0;
      generation.columns.forEach((col) => {
        if (col[i] === '1') c1++;
        else if (col[i] === 'X') cX++;
        else c2++;
      });
      return { id: m.id, home: m.home, c1, cX, c2 };
    });
  }, [matches, generation.columns]);

  const updateNum = (field: keyof FilterConfig, rawVal: string, min: number, max: number) => {
    const parsed = parseInt(rawVal, 10);
    const val = isNaN(parsed) ? min : Math.max(min, Math.min(max, parsed));
    onChangeFilters({ ...filters, [field]: val });
  };

  const handleCopyColumns = () => {
    if (generation.columns.length === 0) {
      onShowToast('Kopyalanacak üretilmiş kolon bulunmuyor.');
      return;
    }
    const text = generation.columns.map((c, idx) => `${idx + 1}: ${c.join('-')}`).join('\n');
    navigator.clipboard?.writeText(text).then(() => {
      onShowToast(`${generation.columns.length} kolon panoya kopyalandı.`);
    });
  };

  const handleDownload = (ext: 'txt' | 'csv') => {
    if (generation.columns.length === 0) {
      onShowToast('İndirilecek üretilmiş kolon bulunmuyor.');
      return;
    }
    const content =
      ext === 'csv'
        ? ['Kolon,' + matches.map((m) => `M${m.id}`).join(','), ...generation.columns.map((c, i) => `${i + 1},${c.join(',')}`)].join('\n')
        : generation.columns.map((c, i) => `#${i + 1}\t${c.join(' - ')}`).join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spor-toto-hafta-${weekNo}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const surpriseBand =
    generation.surpriseIndex < 35
      ? { label: 'Favori Odaklı', cls: 'text-emerald-400' }
      : generation.surpriseIndex < 65
        ? { label: 'Dengeli İkramiye', cls: 'text-amber-400' }
        : { label: 'Sürpriz / Devir Avcısı', cls: 'text-rose-400' };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5">
          <div className="text-xs text-slate-400">Seçilen Maç</div>
          <div className="text-lg font-display font-bold text-slate-100 mt-1 tabular-nums">
            {stats.selectedCount} / {matches.length}
          </div>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5">
          <div className="text-xs text-slate-400">Dağılım (B · Ç · K)</div>
          <div className="text-base font-display font-bold text-slate-100 mt-1 tabular-nums">
            {stats.banko}B · {stats.cifte}Ç · {stats.kapali}K
          </div>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5">
          <div className="text-xs text-slate-400">Ham Kolon</div>
          <div className="text-lg font-mono font-bold text-slate-200 mt-1 tabular-nums">
            {stats.rawCols.toLocaleString('tr-TR')}
          </div>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5">
          <div className="text-xs text-slate-400">Filtreli Kolon</div>
          <div className="text-lg font-mono font-bold text-emerald-400 mt-1 tabular-nums">
            {generation.columns.length.toLocaleString('tr-TR')}
          </div>
        </div>

        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5">
          <label htmlFor="unit-price-select" className="block text-xs text-slate-400">
            Kolon Bedeli
          </label>
          <select
            id="unit-price-select"
            value={unitPrice}
            onChange={(e) => onChangeUnitPrice(Number(e.target.value))}
            className="mt-1 w-full text-xs font-mono font-semibold bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100 focus:border-emerald-500 focus:outline-none"
          >
            <option value={10}>10 TL (Güncel)</option>
            <option value={5}>5 TL</option>
            <option value={1}>1 TL</option>
          </select>
        </div>

        <div className="bg-emerald-950/60 border border-emerald-800/70 rounded-xl p-3.5">
          <div className="text-xs text-emerald-300/90">Toplam Tutar</div>
          <div className="text-lg font-mono font-bold text-emerald-400 mt-1 tabular-nums">
            {(stats.activeCols * unitPrice).toLocaleString('tr-TR')} TL
          </div>
        </div>
      </div>

      {/* Main Split-Pane: 15 Matches (7 cols) + Sticky Analysis (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden">
          {/* Toolbar Header */}
          <div className="px-3.5 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                {weekNo}. Hafta Bülteni
              </h2>
              <p className="hidden sm:block text-[11px] text-slate-400">
                Satıra tıklayarak maç analizini sağ panelde inceleyin.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex p-0.5 rounded-lg bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeBulletinMode('play')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    bulletinMode === 'play'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Kupon Yapma
                </button>
                <button
                  type="button"
                  onClick={() => onChangeBulletinMode('live')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    bulletinMode === 'live'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Canlı Takip
                </button>
              </div>

              {bulletinMode === 'play' ? (
                <>
                  <button
                    type="button"
                    onClick={onSetAllFavorites}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Favoriler
                  </button>
                  <button
                    type="button"
                    onClick={onSetSmartValuePicks}
                    title="Model + YouTube ağırlıklı çifte/banko başlangıcı doldur"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Karma</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClearSelections}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-950/80 text-rose-400 border border-slate-700 hover:border-rose-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Temizle
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onClearMatchResults}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-950/80 text-rose-400 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Skorları Sıfırla
                </button>
              )}
            </div>
          </div>

          {/* 15 Minimal Match Rows */}
          <div className="divide-y divide-slate-800/70">
            {matches.map((m) => {
              const sel = selections[m.id] ?? [];
              const isOpen = expandedMatchIds.has(m.id);
              const fav = getFavoriteOutcome(m, customBanko);
              const isCustomFav = !!customBanko[m.id];
              const evalData = getBlendedWeights(m, ytChannels);
              const riskTags = getMatchRiskTags(m, evalData);
              const liveRes = matchResults[m.id] ?? null;

              return (
                <div key={m.id} className={isOpen ? 'bg-slate-800/35' : ''}>
                  <div className="px-3 py-1.5 sm:py-2 hover:bg-slate-800/25 transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleExpandMatch(m.id)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <span className="w-5 h-5 rounded bg-slate-800/90 border border-slate-700/80 text-[10px] font-mono font-bold text-slate-300 flex items-center justify-center shrink-0 group-hover:border-emerald-500/60">
                          {m.id}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold text-slate-100 truncate leading-snug group-hover:text-emerald-300 transition-colors">
                            {m.home} – {m.away}
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1 flex-wrap leading-tight tabular-nums">
                            <span>{m.league === 'TR' ? 'TR' : 'Avrupa'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{m.date}</span>
                            {riskTags.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-300 truncate">{riskTags.join(' · ')}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>

                      {bulletinMode === 'play' ? (
                        <div className="flex items-center gap-1 shrink-0">
                          {PICK_OPTIONS.map((opt) => {
                            const active = sel.includes(opt);
                            const activeCls =
                              opt === '1'
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : opt === 'X'
                                  ? 'bg-amber-600 text-white border-amber-500'
                                  : 'bg-blue-600 text-white border-blue-500';
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => onTogglePick(m.id, opt)}
                                className={`w-9 h-8 sm:h-9 rounded-md border text-[11px] font-bold flex flex-col items-center justify-center leading-none transition-colors cursor-pointer ${
                                  active
                                    ? activeCls
                                    : 'bg-slate-950/70 text-slate-300 border-slate-700/90 hover:border-slate-500'
                                }`}
                              >
                                <span>{opt}</span>
                                <span className="text-[9px] font-mono font-normal opacity-80 mt-0.5 tabular-nums">
                                  %{m.pct[opt]}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="text"
                            value={matchScores[m.id] ?? ''}
                            onChange={(e) => onSetMatchScore(m.id, e.target.value)}
                            placeholder="2-1"
                            aria-label={`${m.home} - ${m.away} skor`}
                            className="w-12 h-8 text-center text-[11px] font-mono bg-slate-950 border border-slate-700 rounded-md text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                          />
                          {PICK_OPTIONS.map((opt) => {
                            const active = liveRes === opt;
                            const activeCls =
                              opt === '1'
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : opt === 'X'
                                  ? 'bg-amber-600 text-white border-amber-500'
                                  : 'bg-blue-600 text-white border-blue-500';
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => onSetMatchResult(m.id, active ? null : opt)}
                                className={`w-8 h-8 rounded-md border text-[11px] font-bold transition-colors cursor-pointer ${
                                  active
                                    ? activeCls
                                    : 'bg-slate-950/70 text-slate-300 border-slate-700 hover:border-slate-500'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Minimal sub-row: Analysis toggle & Filter Banko */}
                    <div className="flex items-center justify-between gap-2 pl-7 mt-1 text-[11px] text-slate-400">
                      <button
                        type="button"
                        onClick={() => onToggleExpandMatch(m.id)}
                        className={`font-medium cursor-pointer transition-colors ${
                          isOpen
                            ? 'text-amber-400 hover:text-amber-300'
                            : 'text-emerald-400 hover:text-emerald-300'
                        }`}
                      >
                        {isOpen ? 'Analizi Kapat' : 'Analizi Aç'}
                      </button>

                      <div className="inline-flex items-center gap-1">
                        <span className="text-[10px] text-slate-500">Banko:</span>
                        {PICK_OPTIONS.map((bOpt) => {
                          const isB = fav === bOpt;
                          return (
                            <button
                              key={bOpt}
                              type="button"
                              onClick={() => onToggleCustomBanko(m.id, bOpt)}
                              className={`w-5 h-5 rounded border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                                isB
                                  ? isCustomFav
                                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                                    : 'bg-emerald-600 text-white border-emerald-500'
                                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-600'
                              }`}
                            >
                              {bOpt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Mobile inline analysis */}
                  {isOpen && (
                    <div className="lg:hidden px-4 py-4 bg-slate-950/70 border-t border-slate-800">
                      <MatchAnalysisPane
                        match={m}
                        ytChannels={ytChannels}
                        userNote={userNotes[m.id] ?? ''}
                        onUpdateNote={onUpdateNote}
                        onUpdateSquadInfo={onUpdateSquadInfo}
                        compact
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Desktop Sticky Multi-Match Analysis Pane */}
        <aside className="hidden lg:block lg:col-span-5 lg:sticky lg:top-20 space-y-4 max-h-[calc(100vh-8rem)] overflow-y-auto pr-1">
          {expandedMatches.length === 0 ? (
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-200">Açık maç analizi yok</p>
              <p className="text-xs text-slate-400">
                Soldaki bültenden bir veya birden fazla maça tıklayarak analizlerini yan yana inceleyebilirsiniz.
              </p>
            </div>
          ) : (
            <>
              {expandedMatches.length > 1 && (
                <div className="flex items-center justify-between px-1 text-xs text-slate-400">
                  <span>{expandedMatches.length} maç analizi açık</span>
                  <button
                    type="button"
                    onClick={onClearExpandedMatches}
                    className="text-rose-400 hover:text-rose-300 font-medium cursor-pointer"
                  >
                    Tümünü Kapat
                  </button>
                </div>
              )}
              {expandedMatches.map((m) => (
                <div
                  key={m.id}
                  className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 relative"
                >
                  <div className="flex justify-end mb-2">
                    <button
                      type="button"
                      onClick={() => onToggleExpandMatch(m.id)}
                      aria-label={`${m.home} - ${m.away} analizini kapat`}
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Kapat</span>
                    </button>
                  </div>
                  <MatchAnalysisPane
                    match={m}
                    ytChannels={ytChannels}
                    userNote={userNotes[m.id] ?? ''}
                    onUpdateNote={onUpdateNote}
                    onUpdateSquadInfo={onUpdateSquadInfo}
                  />
                </div>
              ))}
            </>
          )}
        </aside>
      </div>

      {/* Filter & Guarantee Reduction Engine */}
      {bulletinMode === 'play' && (
        <section id="filter-console" className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal className="w-4 h-4 text-emerald-400" />
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-100">
                  Kupon Filtreleme &amp; Garantili İndirgeme
                </h3>
                <p className="text-xs text-slate-400">
                  Dal-sınır (branch-and-bound) motoru gereksiz kombinasyonları anında eler ve olasılığa göre sıralar.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Filtreleri Sıfırla</span>
              </button>
              <button
                type="button"
                onClick={onRunGenerate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                <span>Filtrele &amp; Kolon Üret</span>
              </button>
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* Presets Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-400 mr-1">Hazır Şablonlar:</span>
                {BUILTIN_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onApplyPreset(p)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {p.name}
                  </button>
                ))}
                {customPresets.map((cp) => (
                  <div key={cp.id} className="inline-flex items-center rounded-lg bg-slate-800 border border-emerald-700/60 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onApplyPreset(cp)}
                      className="px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {cp.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePreset(cp.id)}
                      aria-label={`${cp.name} şablonunu sil`}
                      className="px-2 py-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-700 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={onSavePreset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Şablon Kaydet</span>
              </button>
            </div>

            {/* System Mode Bar */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-400 mr-2">Sistem Modu:</span>
                {SYSTEM_MODES.map((sm) => (
                  <button
                    key={sm.id}
                    type="button"
                    onClick={() => onChangeSystemMode(sm.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      systemMode === sm.id
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {sm.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-400">
                {SYSTEM_MODES.find((s) => s.id === systemMode)?.desc}
              </p>
            </div>

            {/* 3 Filter Parameter Columns */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Group 1: Global 15-match distribution */}
              <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
                <h4 className="font-semibold text-slate-200 pb-2 border-b border-slate-800">
                  15 Maç Genel Dağılım
                </h4>
                {(
                  [
                    ['Toplam Sürpriz (X + Ters)', 'totalSurpMin', 'totalSurpMax', 15],
                    ['Beraberlik (X) Sayısı', 'drawMin', 'drawMax', 15],
                    ['Ters (Sert) Sürpriz', 'upsetMin', 'upsetMax', 15],
                    ['Toplam Ev Sahibi (1)', 'homeMin', 'homeMax', 15],
                    ['Toplam Deplasman (2)', 'awayMin', 'awayMax', 15]
                  ] as [string, keyof FilterConfig, keyof FilterConfig, number][]
                ).map(([label, minK, maxK, maxBound]) => (
                  <div key={minK} className="flex items-center justify-between gap-2">
                    <span className="text-slate-300">{label}</span>
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <input
                        type="number"
                        min={0}
                        max={maxBound}
                        value={filters[minK] as number}
                        onChange={(e) => updateNum(minK, e.target.value, 0, maxBound)}
                        className="w-12 px-1.5 py-1 text-center font-mono bg-slate-900 border border-slate-700 rounded text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                      <span className="text-slate-500">–</span>
                      <input
                        type="number"
                        min={0}
                        max={maxBound}
                        value={filters[maxK] as number}
                        onChange={(e) => updateNum(maxK, e.target.value, 0, maxBound)}
                        className="w-12 px-1.5 py-1 text-center font-mono bg-slate-900 border border-slate-700 rounded text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Group 2: Dynamic TR & EU League Bounds */}
              <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
                <h4 className="font-semibold text-slate-200 pb-2 border-b border-slate-800">
                  Lig Bazlı Dağılım (TR: {trCount} · EU: {euCount})
                </h4>
                {(
                  [
                    [`TR (${trCount} Maç) Sürpriz`, 'trSurpMin', 'trSurpMax', trCount],
                    [`TR (${trCount} Maç) Beraberlik`, 'trDrawMin', 'trDrawMax', trCount],
                    [`Avrupa (${euCount} Maç) Sürpriz`, 'euSurpMin', 'euSurpMax', euCount],
                    [`Avrupa (${euCount} Maç) Beraberlik`, 'euDrawMin', 'euDrawMax', euCount]
                  ] as [string, keyof FilterConfig, keyof FilterConfig, number][]
                ).map(([label, minK, maxK, bound]) => (
                  <div key={minK} className="flex items-center justify-between gap-2">
                    <span className={bound === 0 ? 'text-slate-500' : 'text-slate-300'}>{label}</span>
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <input
                        type="number"
                        min={0}
                        max={bound}
                        disabled={bound === 0}
                        value={filters[minK] as number}
                        onChange={(e) => updateNum(minK, e.target.value, 0, bound)}
                        className="w-12 px-1.5 py-1 text-center font-mono bg-slate-900 border border-slate-700 rounded text-slate-100 disabled:opacity-40 focus:border-emerald-500 focus:outline-none"
                      />
                      <span className="text-slate-500">–</span>
                      <input
                        type="number"
                        min={0}
                        max={bound}
                        disabled={bound === 0}
                        value={filters[maxK] as number}
                        onChange={(e) => updateNum(maxK, e.target.value, 0, bound)}
                        className="w-12 px-1.5 py-1 text-center font-mono bg-slate-900 border border-slate-700 rounded text-slate-100 disabled:opacity-40 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Group 3: Streak Limits & Custom Group */}
              <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
                <h4 className="font-semibold text-slate-200 pb-2 border-b border-slate-800">
                  Ardışık Limit &amp; Özel Grup
                </h4>
                {(
                  [
                    ['Maks. Art Arda (1)', 'maxSeq1'],
                    ['Maks. Art Arda (X)', 'maxSeqX'],
                    ['Maks. Art Arda (2)', 'maxSeq2']
                  ] as [string, keyof FilterConfig][]
                ).map(([label, key]) => (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <span className="text-slate-300">{label}</span>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={filters[key] as number}
                      onChange={(e) => updateNum(key, e.target.value, 1, 15)}
                      className="w-14 px-1.5 py-1 text-center font-mono bg-slate-900 border border-slate-700 rounded text-slate-100 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                ))}

                <label className="flex items-center gap-2 pt-1 text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.seqExcludeBanko}
                    onChange={(e) =>
                      onChangeFilters({ ...filters, seqExcludeBanko: e.target.checked })
                    }
                    className="rounded border-slate-600 accent-emerald-500"
                  />
                  <span>Bankolar ardışığa dahil değil</span>
                </label>

                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-300">Özel Grup Sürpriz</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={15}
                        value={filters.customMin}
                        onChange={(e) => updateNum('customMin', e.target.value, 0, 15)}
                        className="w-11 px-1 py-0.5 text-center font-mono bg-slate-900 border border-slate-700 rounded text-slate-100"
                      />
                      <span className="text-slate-500">–</span>
                      <input
                        type="number"
                        min={0}
                        max={15}
                        value={filters.customMax}
                        onChange={(e) => updateNum('customMax', e.target.value, 0, 15)}
                        className="w-11 px-1 py-0.5 text-center font-mono bg-slate-900 border border-slate-700 rounded text-slate-100"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {matches.map((m) => {
                      const active = customGroupIds.has(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onToggleCustomGroup(m.id)}
                          className={`w-6 h-6 rounded text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                              : 'bg-slate-900 text-slate-400 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {m.id}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Generated Columns Output */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-100">Üretilen Kolonlar</h4>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {stats.selectedCount < 15
                      ? `Tüm 15 maç seçildiğinde otomatik hesaplanır (${stats.selectedCount}/15 seçili).`
                      : generation.columns.length > 0
                        ? `Ham ${generation.rawTotal.toLocaleString('tr-TR')} → Filtreli ${generation.filteredBeforeReduce.toLocaleString('tr-TR')} → Sonuç ${generation.columns.length.toLocaleString('tr-TR')} kolon (${(generation.columns.length * unitPrice).toLocaleString('tr-TR')} TL) · ${generation.durationMs} ms`
                        : `Ham ${generation.rawTotal.toLocaleString('tr-TR')} kolondan mevcut filtrelere uyan kolon kalmadı.`}
                  </p>
                  {generation.columns.length > 0 && (
                    <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2 pt-0.5 tabular-nums">
                      <span>
                        Sürpriz Endeksi: <strong className="font-mono">{generation.surpriseIndex}/100</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Ort. {generation.avgSurprise} sürpriz/kolon</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${surpriseBand.cls}`}>{surpriseBand.label}</span>
                      {systemMode !== 'exact' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400 font-medium">Havuz Kapsaması: %{generation.coveragePct}</span>
                        </>
                      )}
                      {generation.truncated && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-400">En yüksek olasılıklı 25.000 kolon işlendi</span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={couponNameInput}
                    onChange={(e) => setCouponNameInput(e.target.value)}
                    placeholder="Kupon adı (ör. Sürpriz Sistem)"
                    aria-label="Kaydedilecek kupon adı"
                    className="w-48 px-3 py-2 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSaveCoupon(couponNameInput.trim() || 'Oynanan Kupon', generation.columns, true);
                      if (generation.columns.length > 0) setCouponNameInput('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Gerçekten Oynadım</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSaveCoupon(couponNameInput.trim() || 'Taslak Kupon', generation.columns, false);
                      if (generation.columns.length > 0) setCouponNameInput('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Taslak Kaydet</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenPacker}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Siteye Kolay Giriş</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyColumns}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Kopyala</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('txt')}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>.TXT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('csv')}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.CSV</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-3 max-h-60 overflow-y-auto space-y-1.5 text-xs font-mono">
                  {generation.columns.length === 0 ? (
                    <div className="text-slate-500 py-8 text-center font-sans">
                      {stats.selectedCount < 15
                        ? '15 maçın tamamı için en az 1 tercih seçtiğinizde kolonlar otomatik üretilir.'
                        : 'Bu filtre sınırlarına uyan kolon bulunamadı. Sürpriz veya beraberlik aralığını genişletin.'}
                    </div>
                  ) : (
                    generation.columns.slice(0, 120).map((col, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950/60 border border-slate-800/80 tabular-nums"
                      >
                        <span className="text-slate-500 w-10">#{idx + 1}</span>
                        <span className="tracking-widest font-bold text-slate-100">
                          {col.join(' - ')}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {col.filter((o, i) => isSurprisePick(matches[i], o, customBanko)).length}S
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-3 max-h-60 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-1.5 font-medium">Maç</th>
                        <th className="py-1.5 text-center font-mono text-emerald-400">1</th>
                        <th className="py-1.5 text-center font-mono text-amber-400">X</th>
                        <th className="py-1.5 text-center font-mono text-blue-400">2</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 tabular-nums font-mono">
                      {matchDistribution.map((row) => (
                        <tr key={row.id}>
                          <td className="py-1.5 font-sans font-medium text-slate-300 truncate max-w-[140px]">
                            {row.id}. {row.home}
                          </td>
                          <td className="py-1.5 text-center text-emerald-400">{row.c1}</td>
                          <td className="py-1.5 text-center text-amber-400">{row.cX}</td>
                          <td className="py-1.5 text-center text-blue-400">{row.c2}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Compact Floating Live Coupon Cost Dock */}
      {bulletinMode === 'play' && (
        <div
          role="region"
          aria-label="Anlık Kupon Bedeli Özeti"
          className="fixed bottom-15 md:bottom-3 left-3 right-3 md:left-auto md:right-5 z-30 bg-[#090e1a]/95 backdrop-blur-md border border-slate-700/80 rounded-xl shadow-2xl px-3 py-1.5 flex items-center justify-between gap-3 tabular-nums"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] text-slate-400">Bedel:</span>
              <span
                className={`text-sm font-mono font-bold ${
                  stats.selectedCount === matches.length && generation.columns.length === 0
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }`}
              >
                {(stats.activeCols * unitPrice).toLocaleString('tr-TR')} TL
              </span>
            </div>

            <span className="text-slate-700">·</span>

            <div className="text-[11px] text-slate-300 truncate">
              {stats.selectedCount < matches.length ? (
                <span>
                  <strong className="font-mono text-slate-100">
                    {stats.activeCols.toLocaleString('tr-TR')}
                  </strong>{' '}
                  olası ({stats.selectedCount}/{matches.length})
                </span>
              ) : (
                <span>
                  <strong className="font-mono text-emerald-300">
                    {generation.columns.length.toLocaleString('tr-TR')}
                  </strong>{' '}
                  kolon
                  <span className="hidden sm:inline text-slate-500">
                    {' '}
                    (Ham {stats.rawCols.toLocaleString('tr-TR')})
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                document.getElementById('filter-console')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-2 py-1 rounded-md text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
            >
              Filtre
            </button>
            <button
              type="button"
              disabled={generation.columns.length === 0}
              onClick={() =>
                onSaveCoupon(couponNameInput.trim() || 'Oynanan Kupon', generation.columns, true)
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3 h-3" />
              <span>Kaydet</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
