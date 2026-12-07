import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Layers,
  Pencil,
  RefreshCw,
  Scissors,
  Trash2,
  X
} from 'lucide-react';
import { MatchItem, PickOption, PlayedCoupon } from '../types/toto';

interface PlayedTabProps {
  matches: MatchItem[];
  matchResults: Record<number, PickOption | null>;
  playedCoupons: PlayedCoupon[];
  activeCouponId: string;
  onSelectCouponId: (id: string) => void;
  generatedColumns: PickOption[][];
  onToggleStatus: (id: string) => void;
  onRenameCoupon: (id: string, nextTitle: string) => void;
  onDedupeCoupons: (onlyPlayed: boolean) => void;
  onDeleteCoupon: (id: string) => void;
  onOpenPacker: (couponId: string, couponName: string, cols: PickOption[][], unitPrice: number) => void;
  onArchiveWeek: (cols: PickOption[][], unitPrice: number, isPlayed: boolean) => void;
}

export const PlayedTab: React.FC<PlayedTabProps> = ({
  matches,
  matchResults,
  playedCoupons,
  activeCouponId,
  onSelectCouponId,
  generatedColumns,
  onToggleStatus,
  onRenameCoupon,
  onDedupeCoupons,
  onDeleteCoupon,
  onOpenPacker,
  onArchiveWeek
}) => {
  const [showOnlyPlayed, setShowOnlyPlayed] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const reallyPlayedList = useMemo(
    () => playedCoupons.filter((c) => c.isPlayed),
    [playedCoupons]
  );

  const realColsTotal = useMemo(
    () => reallyPlayedList.reduce((acc, c) => acc + (c.columns?.length ?? 0), 0),
    [reallyPlayedList]
  );

  const realCostTotal = useMemo(
    () =>
      reallyPlayedList.reduce(
        (acc, c) => acc + (c.columns?.length ?? 0) * (c.unitPrice || 10),
        0
      ),
    [reallyPlayedList]
  );

  const visibleCoupons = showOnlyPlayed ? reallyPlayedList : playedCoupons;

  // Resolve active coupon columns cleanly without silent fallback to stale drafts when filtered
  const activeCoupon = useMemo(() => {
    if (activeCouponId === 'current' && !showOnlyPlayed) {
      return {
        id: 'current',
        name: `Taslak: Aktif Bülten (${generatedColumns.length} Kolon)`,
        unitPrice: 10,
        isPlayed: false,
        columns: generatedColumns
      };
    }
    const found = visibleCoupons.find((c) => c.id === activeCouponId) ?? visibleCoupons[0];
    if (found) return found;
    if (!showOnlyPlayed && generatedColumns.length > 0) {
      return {
        id: 'current',
        name: `Taslak: Aktif Bülten (${generatedColumns.length} Kolon)`,
        unitPrice: 10,
        isPlayed: false,
        columns: generatedColumns
      };
    }
    return null;
  }, [activeCouponId, showOnlyPlayed, visibleCoupons, generatedColumns]);

  const targetCols = activeCoupon?.columns ?? [];
  const playedMatchesCount = matches.filter((m) => !!matchResults[m.id]).length;

  const evaluation = useMemo(() => {
    let c15 = 0;
    let c14 = 0;
    let c13 = 0;
    let c12 = 0;
    let cLost = 0;

    const rows = targetCols.map((col, idx) => {
      let correct = 0;
      let wrong = 0;
      for (let i = 0; i < matches.length; i++) {
        const res = matchResults[matches[i].id];
        if (!res) continue;
        if (col[i] === res) correct++;
        else wrong++;
      }

      let status = "15'e Gidiyor";
      let tier: '15' | '14' | '13' | '12' | 'lost' = '15';
      if (wrong === 0) {
        c15++;
        if (playedMatchesCount === 15) status = '15 BİLDİ';
      } else if (wrong === 1) {
        c14++;
        tier = '14';
        status = playedMatchesCount === 15 ? '14 BİLDİ' : "14'e Gidiyor";
      } else if (wrong === 2) {
        c13++;
        tier = '13';
        status = playedMatchesCount === 15 ? '13 BİLDİ' : "13'e Gidiyor";
      } else if (wrong === 3) {
        c12++;
        tier = '12';
        status = playedMatchesCount === 15 ? '12 BİLDİ' : "12'ye Gidiyor";
      } else {
        cLost++;
        tier = 'lost';
        status = 'Kaybetti';
      }

      return { idx, col, correct, wrong, status, tier };
    });

    // Sort highest hits / fewest wrongs first
    rows.sort((a, b) => a.wrong - b.wrong || b.correct - a.correct);

    return { rows, c15, c14, c13, c12, cLost };
  }, [targetCols, matches, matchResults, playedMatchesCount]);

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-100">
              Oynadığım Kuponlar &amp; Canlı Hit Matrisi
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Canlı Takip modunda maç sonuçlarını girdikçe tüm kolonların 15/14/13/12 durumu anında güncellenir.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 rounded-lg bg-slate-950 border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setShowOnlyPlayed(true)}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showOnlyPlayed
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sadece Oynadıklarım
              </button>
              <button
                type="button"
                onClick={() => setShowOnlyPlayed(false)}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !showOnlyPlayed
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Tümü (Taslak Dahil)
              </button>
            </div>

            <select
              aria-label="Kupon Seç"
              value={activeCoupon?.id ?? 'none'}
              onChange={(e) => onSelectCouponId(e.target.value)}
              className="text-xs font-medium bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 max-w-xs focus:border-emerald-500 focus:outline-none"
            >
              {!showOnlyPlayed && generatedColumns.length > 0 && (
                <option value="current">
                  Taslak: Aktif Bülten ({generatedColumns.length} Kolon)
                </option>
              )}
              {visibleCoupons.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.isPlayed ? '[Oynandı] ' : '[Taslak] '}
                  {c.name}
                </option>
              ))}
              {visibleCoupons.length === 0 && (showOnlyPlayed || generatedColumns.length === 0) && (
                <option value="none">Kayıtlı kupon bulunmuyor</option>
              )}
            </select>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div className="text-xs text-slate-300 tabular-nums">
            Bu Hafta Gerçekten Oynanan:{' '}
            <strong className="text-slate-100">
              {reallyPlayedList.length} kupon · {realColsTotal} kolon
            </strong>{' '}
            <span aria-hidden="true">·</span> Toplam Harcama:{' '}
            <strong className="font-mono text-emerald-400">
              {realCostTotal.toLocaleString('tr-TR')} TL
            </strong>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeCoupon && activeCoupon.columns.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onOpenPacker(
                    activeCoupon.id,
                    activeCoupon.name,
                    activeCoupon.columns,
                    activeCoupon.unitPrice || 10
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Siteye Kolay Giriş</span>
              </button>
            )}

            {activeCoupon && activeCoupon.id !== 'current' && (
              <>
                {editingId === activeCoupon.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onRenameCoupon(activeCoupon.id, editTitle);
                      setEditingId(null);
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Yeni kupon adı"
                      autoFocus
                      className="w-40 px-2.5 py-1.5 rounded-lg text-xs bg-slate-950 border border-emerald-500 text-slate-100 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="İsmi kaydet"
                      className="p-2 rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="İptal"
                      className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(activeCoupon.id);
                      setEditTitle(activeCoupon.name.replace(/\s*\([^)]*\)\s*$/, '').trim());
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Adını Değiştir</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleStatus(activeCoupon.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{activeCoupon.isPlayed ? 'Taslağa Al' : 'Oynandı İşaretle'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCoupon(activeCoupon.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-950 text-rose-400 border border-slate-700 hover:border-rose-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Kuponu Sil</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => onDedupeCoupons(showOnlyPlayed)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Çakışan Kolonları Temizle</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onArchiveWeek(
                  targetCols,
                  activeCoupon?.unitPrice || 10,
                  activeCoupon?.isPlayed ?? true
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Haftayı Arşivle</span>
            </button>
          </div>
        </div>

        {/* Quick Named Coupon Tabs */}
        {visibleCoupons.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-slate-400">Kayıtlı Kuponlar:</span>
            {visibleCoupons.map((c) => {
              const selected = activeCoupon?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectCouponId(c.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selected
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-semibold'
                      : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        )}

        {/* 15 / 14 / 13 / 12 / Lost Counters (High-contrast dark cards) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
            <div className="text-xs text-slate-400">Sonuçlanan Maç</div>
            <div className="text-lg font-mono font-bold text-slate-100 mt-1 tabular-nums">
              {playedMatchesCount} / {matches.length}
            </div>
          </div>
          <div className="bg-emerald-950/40 border border-emerald-800/60 rounded-xl p-3">
            <div className="text-xs text-emerald-300">15&apos;e Giden</div>
            <div className="text-lg font-mono font-bold text-emerald-400 mt-1 tabular-nums">
              {evaluation.c15}
            </div>
          </div>
          <div className="bg-teal-950/40 border border-teal-800/60 rounded-xl p-3">
            <div className="text-xs text-teal-300">14&apos;e Giden</div>
            <div className="text-lg font-mono font-bold text-teal-400 mt-1 tabular-nums">
              {evaluation.c14}
            </div>
          </div>
          <div className="bg-amber-950/40 border border-amber-800/60 rounded-xl p-3">
            <div className="text-xs text-amber-300">13&apos;e Giden</div>
            <div className="text-lg font-mono font-bold text-amber-400 mt-1 tabular-nums">
              {evaluation.c13}
            </div>
          </div>
          <div className="bg-orange-950/40 border border-orange-800/60 rounded-xl p-3">
            <div className="text-xs text-orange-300">12&apos;ye Giden</div>
            <div className="text-lg font-mono font-bold text-orange-400 mt-1 tabular-nums">
              {evaluation.c12}
            </div>
          </div>
          <div className="bg-rose-950/40 border border-rose-800/60 rounded-xl p-3">
            <div className="text-xs text-rose-300">Kaybeden</div>
            <div className="text-lg font-mono font-bold text-rose-400 mt-1 tabular-nums">
              {evaluation.cLost}
            </div>
          </div>
        </div>
      </div>

      {/* Column x Match Hit Matrix */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              {activeCoupon ? activeCoupon.name : 'Kolon & Maç Doğru / Yanlış Matrisi'}
            </h3>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            {targetCols.length} kolon gösteriliyor
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950/80 text-slate-300 border-b border-slate-800">
              <tr>
                <th className="px-3 py-2.5 font-medium">Kolon</th>
                <th className="px-2.5 py-2.5 text-center font-medium">D / Y</th>
                <th className="px-3 py-2.5 text-center font-medium">Durum</th>
                {matches.map((m) => (
                  <th
                    key={m.id}
                    title={`${m.home} – ${m.away}`}
                    className="px-2 py-2.5 text-center font-mono font-medium"
                  >
                    <div>{m.id}</div>
                    {matchResults[m.id] && (
                      <div className="text-[10px] text-emerald-400 font-bold">
                        {matchResults[m.id]}
                      </div>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 tabular-nums font-mono">
              {evaluation.rows.length === 0 ? (
                <tr>
                  <td colSpan={18} className="px-4 py-10 text-center text-slate-500 font-sans">
                    Takip edilecek kupon bulunamadı. Bülten veya YZ Kupon sekmesinden kupon oluşturup kaydedin.
                  </td>
                </tr>
              ) : (
                evaluation.rows.slice(0, 150).map((row) => {
                  const statusColor =
                    row.tier === '15'
                      ? 'text-emerald-400'
                      : row.tier === '14'
                        ? 'text-teal-400'
                        : row.tier === '13'
                          ? 'text-amber-400'
                          : row.tier === '12'
                            ? 'text-orange-400'
                            : 'text-rose-400';

                  return (
                    <tr key={row.idx} className="hover:bg-slate-800/30">
                      <td className="px-3 py-2 text-slate-400">#{row.idx + 1}</td>
                      <td className="px-2.5 py-2 text-center">
                        <span className="text-emerald-400 font-bold">{row.correct}</span>
                        <span className="text-slate-600 mx-0.5">/</span>
                        <span className="text-rose-400 font-bold">{row.wrong}</span>
                      </td>
                      <td className={`px-3 py-2 text-center font-sans font-semibold whitespace-nowrap ${statusColor}`}>
                        {row.status}
                      </td>
                      {row.col.map((pick, mi) => {
                        const res = matchResults[matches[mi].id];
                        const cellCls = !res
                          ? 'text-slate-300'
                          : pick === res
                            ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                            : 'bg-rose-500/20 text-rose-300 font-bold';
                        return (
                          <td key={mi} className={`px-2 py-2 text-center ${cellCls}`}>
                            {pick}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
