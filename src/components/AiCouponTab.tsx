import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Copy, Cpu, Users } from 'lucide-react';
import { getBlendedWeights } from '../engine/totoEngine';
import {
  AiCouponData,
  MatchItem,
  PickOption,
  YouTubeChannel
} from '../types/toto';

interface AiCouponTabProps {
  matches: MatchItem[];
  ytChannels: YouTubeChannel[];
  userSelections: Record<number, PickOption[]>;
  aiCoupon: AiCouponData;
  unitPrice: number;
  onGenerateAi: (minTL: number, maxTL: number, strategy: 'balanced' | 'safe' | 'contrarian') => void;
  onLoadAiToBulletin: () => void;
  onSaveAiCoupon: (customName: string) => void;
  onApplyYtConsensus: () => void;
  onShowToast: (msg: string) => void;
}

export const AiCouponTab: React.FC<AiCouponTabProps> = ({
  matches,
  ytChannels,
  userSelections,
  aiCoupon,
  unitPrice,
  onGenerateAi,
  onLoadAiToBulletin,
  onSaveAiCoupon,
  onApplyYtConsensus,
  onShowToast
}) => {
  const [minTL, setMinTL] = useState(aiCoupon.minTL || 300);
  const [maxTL, setMaxTL] = useState(aiCoupon.maxTL || 400);
  const [strategy, setStrategy] = useState<'balanced' | 'safe' | 'contrarian'>(
    aiCoupon.strategy || 'balanced'
  );
  const [aiCouponName, setAiCouponName] = useState('');

  const cols = aiCoupon.columns;

  const handleCopy = () => {
    if (cols.length === 0) {
      onShowToast('Önce bütçeye uygun YZ kuponu oluşturun.');
      return;
    }
    const text = cols.map((c, i) => `${i + 1}: ${c.join('-')}`).join('\n');
    navigator.clipboard?.writeText(text).then(() => {
      onShowToast(`${cols.length} adet YZ kolonu panoya kopyalandı.`);
    });
  };

  // Compute overlap between user selections and AI selections
  const overlapCount = matches.filter((m) => {
    const my = userSelections[m.id] ?? [];
    const ai = aiCoupon.selections[m.id] ?? [];
    return my.length > 0 && my.some((o) => ai.includes(o));
  }).length;

  return (
    <div className="space-y-6">
      {/* AI Configuration Banner */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <div className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" />
            <span>Akıllı Bütçe &amp; Olasılık Optimizasyonu</span>
          </div>
          <h2 className="text-lg font-bold text-slate-100">
            Bütçe Hedefli Yapay Zeka Kuponu
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Halkoyu yüzdeleri, son 5 maç form puanları, sakatlık cezaları ve YouTube ortak görüşlerini birleştirerek manuel kuponunuzu bozmadan bağımsız ideal kupon üretir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
          <div className="flex items-center gap-1.5">
            <label htmlFor="ai-min-tl" className="text-xs text-slate-400">
              Min TL:
            </label>
            <input
              id="ai-min-tl"
              type="number"
              min={10}
              step={10}
              value={minTL}
              onChange={(e) => setMinTL(Math.max(10, Number(e.target.value) || 100))}
              className="w-20 px-2 py-1.5 text-xs font-mono font-bold rounded-lg bg-slate-900 border border-slate-700 text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="ai-max-tl" className="text-xs text-slate-400">
              Max TL:
            </label>
            <input
              id="ai-max-tl"
              type="number"
              min={20}
              step={10}
              value={maxTL}
              onChange={(e) => setMaxTL(Math.max(minTL, Number(e.target.value) || 400))}
              className="w-20 px-2 py-1.5 text-xs font-mono font-bold rounded-lg bg-slate-900 border border-slate-700 text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Kupon Stratejisi"
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as 'balanced' | 'safe' | 'contrarian')}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-900 border border-slate-700 text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="balanced">Dengeli Dağılım</option>
            <option value="safe">Favori Odaklı</option>
            <option value="contrarian">Sürpriz Avcısı</option>
          </select>

          <button
            type="button"
            onClick={() => onGenerateAi(minTL, maxTL, strategy)}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Kuponu Oluştur / Yenile
          </button>
        </div>
      </div>

      {/* Generated AI Coupon Breakdown */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="space-y-1">
            <h3 className="text-sm sm:text-base font-bold text-slate-100">
              Önerilen YZ Kuponu &amp; Maç Dağılımı
            </h3>
            <p className="text-xs text-slate-400 tabular-nums">
              {cols.length > 0
                ? `${cols.length} kolon · ${(cols.length * (aiCoupon.unitPrice || unitPrice)).toLocaleString('tr-TR')} TL · Kolon başına ${aiCoupon.unitPrice || unitPrice} TL`
                : 'Henüz YZ kuponu üretilmedi.'}
            </p>
            {aiCoupon.stats && (
              <div className="text-xs text-slate-300 space-y-0.5 pt-1 tabular-nums">
                <div>
                  Ham Havuz:{' '}
                  <strong className="font-mono text-slate-100">
                    {aiCoupon.stats.rawCount.toLocaleString('tr-TR')}
                  </strong>{' '}
                  kolon{' '}
                  <span aria-hidden="true">→</span> Derin Filtre Sonrası:{' '}
                  <strong className="font-mono text-emerald-400">
                    {aiCoupon.stats.filteredCount.toLocaleString('tr-TR')}
                  </strong>{' '}
                  kolon (%{aiCoupon.stats.eliminatedPct} elendi)
                </div>
                <div className="text-[11px] text-slate-400">
                  {aiCoupon.stats.appliedFiltersSummary}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={aiCouponName}
              onChange={(e) => setAiCouponName(e.target.value)}
              placeholder="Kupon adı (ör. YZ Kuponum)"
              aria-label="YZ kuponu kayıt adı"
              className="w-44 px-3 py-2 rounded-lg text-xs bg-slate-950 border border-slate-700 text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={onLoadAiToBulletin}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
              <span>Bültene Aktar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveAiCoupon(aiCouponName.trim() || 'YZ Kuponu');
                if (cols.length > 0) setAiCouponName('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Oynananlara Kaydet</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Kopyala</span>
            </button>
          </div>
        </div>

        {cols.length > 0 ? (
          <>
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Maç</th>
                    <th className="px-3 py-2.5 font-medium">Rol</th>
                    <th className="px-3 py-2.5 text-center font-mono text-emerald-400">1</th>
                    <th className="px-3 py-2.5 text-center font-mono text-amber-400">X</th>
                    <th className="px-3 py-2.5 text-center font-mono text-blue-400">2</th>
                    <th className="px-3 py-2.5 font-medium">Karma Model Notu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {matches.map((m, i) => {
                    let c1 = 0;
                    let cX = 0;
                    let c2 = 0;
                    cols.forEach((c) => {
                      if (c[i] === '1') c1++;
                      else if (c[i] === 'X') cX++;
                      else c2++;
                    });
                    const picks = aiCoupon.selections[m.id] ?? [];
                    const role =
                      picks.length === 1
                        ? 'Banko'
                        : picks.length === 2
                          ? 'Çifte'
                          : 'Kapalı';
                    const roleCls =
                      role === 'Banko'
                        ? 'text-emerald-400'
                        : role === 'Çifte'
                          ? 'text-amber-400'
                          : 'text-blue-400';
                    const evalData = getBlendedWeights(m, ytChannels);

                    return (
                      <tr key={m.id} className="hover:bg-slate-800/30">
                        <td className="px-3 py-2 font-medium text-slate-100 whitespace-nowrap">
                          <span className="font-mono text-slate-500 mr-1.5">{m.id}.</span>
                          {m.home} – {m.away}
                        </td>
                        <td className={`px-3 py-2 font-semibold ${roleCls}`}>
                          {role} ({picks.join('/')})
                        </td>
                        <td className="px-3 py-2 text-center font-mono text-emerald-400">
                          {c1 > 0 ? c1 : '–'}
                        </td>
                        <td className="px-3 py-2 text-center font-mono text-amber-400">
                          {cX > 0 ? cX : '–'}
                        </td>
                        <td className="px-3 py-2 text-center font-mono text-blue-400">
                          {c2 > 0 ? c2 : '–'}
                        </td>
                        <td className="px-3 py-2 text-slate-400 max-w-xs truncate">
                          {evalData.formLabel}
                          {evalData.activeCh > 0 ? ` · ${evalData.ytText}` : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <details className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 text-xs">
              <summary className="cursor-pointer font-semibold text-slate-300 select-none">
                Ham {cols.length} Kolon Listesini Göster / Gizle
              </summary>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto font-mono tabular-nums">
                {cols.map((c, i) => (
                  <div
                    key={i}
                    className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between"
                  >
                    <span className="text-slate-500">#{i + 1}</span>
                    <span className="text-slate-100 font-bold tracking-wider">{c.join('-')}</span>
                  </div>
                ))}
              </div>
            </details>
          </>
        ) : (
          <div className="py-8 text-center text-xs text-slate-500">
            Yukarıdan bütçe aralığı seçip “Kuponu Oluştur / Yenile” butonuna basın.
          </div>
        )}
      </div>

      {/* Cross Comparison Matrix */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-100">
              Çapraz Kupon &amp; YouTube Kesişim Analizi
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              Senin &amp; YZ Kesişimi: <strong className="text-emerald-400">{overlapCount} / {matches.length} Maç</strong>
            </p>
          </div>

          <button
            type="button"
            onClick={onApplyYtConsensus}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-emerald-400" />
            <span>YouTube Ortak Görüşünü Bültene Yükle</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-3 py-2.5 font-medium">Maç</th>
                <th className="px-2.5 py-2.5 text-center font-semibold text-slate-200">Senin</th>
                <th className="px-2.5 py-2.5 text-center font-semibold text-emerald-400">YZ</th>
                {ytChannels.map((ch) => (
                  <th key={ch.id} className="px-2.5 py-2.5 text-center font-medium text-slate-300 whitespace-nowrap">
                    {ch.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 tabular-nums font-mono">
              {matches.map((m) => {
                const myArr = userSelections[m.id] ?? [];
                const aiArr = aiCoupon.selections[m.id] ?? [];
                return (
                  <tr key={m.id} className="hover:bg-slate-800/30">
                    <td className="px-3 py-2 font-sans font-medium text-slate-200 whitespace-nowrap">
                      {m.id}. {m.home} – {m.away}
                    </td>
                    <td className="px-2.5 py-2 text-center font-bold text-slate-100">
                      {myArr.length > 0 ? myArr.join('/') : '–'}
                    </td>
                    <td className="px-2.5 py-2 text-center font-bold text-emerald-400">
                      {aiArr.length > 0 ? aiArr.join('/') : '–'}
                    </td>
                    {ytChannels.map((ch) => {
                      const arr = ch.picks[m.id] ?? [];
                      return (
                        <td key={ch.id} className="px-2.5 py-2 text-center text-slate-300">
                          {arr.length > 0 ? arr.join('/') : '–'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
