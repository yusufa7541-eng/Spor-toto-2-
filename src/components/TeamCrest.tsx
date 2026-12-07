import React from 'react';

interface TeamCrestProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

function getTeamGradient(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('galatasaray')) return 'from-red-600 to-amber-500';
  if (n.includes('fenerbahçe') || n.includes('fenerbahce')) return 'from-blue-700 to-amber-400';
  if (n.includes('beşiktaş') || n.includes('besiktas')) return 'from-slate-700 to-slate-900';
  if (n.includes('trabzon')) return 'from-rose-700 to-sky-500';
  if (n.includes('barcelona')) return 'from-blue-700 to-rose-600';
  if (n.includes('real madrid')) return 'from-slate-200 to-amber-400 text-slate-950';
  if (n.includes('city') || n.includes('napoli') || n.includes('marsilya')) return 'from-sky-500 to-blue-700';
  if (n.includes('arsenal') || n.includes('liverpool') || n.includes('united') || n.includes('atletico')) {
    return 'from-rose-600 to-red-800';
  }
  if (n.includes('dortmund')) return 'from-amber-400 to-yellow-600 text-slate-950';
  if (n.includes('inter') || n.includes('chelsea')) return 'from-blue-600 to-indigo-800';
  if (n.includes('paris') || n.includes('psg')) return 'from-indigo-700 to-rose-600';
  if (n.includes('roma')) return 'from-amber-600 to-red-800';
  return 'from-slate-700 to-slate-800';
}

export const TeamCrest: React.FC<TeamCrestProps> = ({ name, size = 'md' }) => {
  const abbr = (name || 'TK')
    .replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '')
    .slice(0, 2)
    .toUpperCase();

  const dims =
    size === 'lg'
      ? 'w-10 h-10 text-xs rounded-xl'
      : size === 'sm'
        ? 'w-6 h-6 text-[10px] rounded-md'
        : 'w-8 h-8 text-[11px] rounded-lg';

  const grad = getTeamGradient(name);

  return (
    <span
      aria-hidden="true"
      className={`${dims} bg-gradient-to-br ${grad} text-white font-display font-bold flex items-center justify-center border border-white/15 shrink-0 select-none`}
    >
      {abbr || 'TK'}
    </span>
  );
};
