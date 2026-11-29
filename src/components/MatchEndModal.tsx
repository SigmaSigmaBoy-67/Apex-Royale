import React from 'react';
import { EmoteId, MatchStats } from '../game/types';

interface MatchEndModalProps {
  stats: MatchStats;
  onReadyUp: () => void;
  onReturnTitle: () => void;
  onEmote: (emote: EmoteId) => void;
}

export const MatchEndModal: React.FC<MatchEndModalProps> = ({
  stats,
  onReadyUp,
  onReturnTitle,
  onEmote,
}) => {
  const accuracy = stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
  const mins = Math.floor(stats.survivalTime / 60);
  const secs = stats.survivalTime % 60;

  return (
    <div
      data-ui-modal="true"
      className="fixed inset-0 z-40 bg-slate-950/76 flex items-center justify-center p-4"
      role="dialog"
      aria-label={stats.victory ? 'Match Victory Summary' : 'Match Eliminated Summary'}
    >
      <div
        className={`bg-slate-900 border-2 p-7 max-w-[560px] w-full flex flex-col items-center gap-5 ${
          stats.victory ? 'border-amber-400' : 'border-slate-500'
        }`}
      >
        {/* Banner */}
        <div
          className={`skew-br px-8 py-2 border-2 border-slate-950 ${
            stats.victory ? 'bg-amber-400 text-slate-950' : 'bg-red-600 text-white'
          }`}
        >
          <h2 className="unskew-br font-display font-extrabold text-4xl md:text-5xl tracking-wider uppercase">
            {stats.victory ? 'LAST SURVIVOR' : `PLACED #${stats.placement} / ${stats.totalPlayers}`}
          </h2>
        </div>

        {/* Stat Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
          <div className="bg-slate-950/90 border border-slate-700 p-3 text-center">
            <div className="text-[11px] font-display font-bold uppercase tracking-wider text-slate-400">Elims</div>
            <div className="font-mono-num font-bold text-2xl text-amber-300 mt-0.5">{stats.elims}</div>
          </div>
          <div className="bg-slate-950/90 border border-slate-700 p-3 text-center">
            <div className="text-[11px] font-display font-bold uppercase tracking-wider text-slate-400">Damage</div>
            <div className="font-mono-num font-bold text-2xl text-white mt-0.5">{stats.damageDealt}</div>
          </div>
          <div className="bg-slate-950/90 border border-slate-700 p-3 text-center">
            <div className="text-[11px] font-display font-bold uppercase tracking-wider text-slate-400">Builds</div>
            <div className="font-mono-num font-bold text-2xl text-sky-300 mt-0.5">{stats.buildsPlaced}</div>
          </div>
          <div className="bg-slate-950/90 border border-slate-700 p-3 text-center">
            <div className="text-[11px] font-display font-bold uppercase tracking-wider text-slate-400">Accuracy</div>
            <div className="font-mono-num font-bold text-2xl text-emerald-300 mt-0.5">{accuracy}%</div>
          </div>
        </div>

        <div className="text-xs font-mono-num text-slate-400">
          Time Survived: {mins}m {secs < 10 ? '0' : ''}
          {secs}s
        </div>

        {stats.victory && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-300">Victory Dance:</span>
            {(['floss', 'electro_shuffle', 'victory_spin'] as EmoteId[]).map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => onEmote(em)}
                className="cursor-pointer bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold uppercase px-2.5 py-1 border border-slate-600"
              >
                {em.replace('_', ' ')}
              </button>
            ))}
          </div>
        )}

        {/* Primary Ready Up & Title Actions */}
        <div className="flex items-center gap-3 w-full pt-2">
          <button
            type="button"
            data-start="true"
            onClick={onReadyUp}
            className="flex-1 skew-br cursor-pointer bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-extrabold text-xl tracking-wider uppercase py-3 border-2 border-slate-950"
          >
            <span className="unskew-br inline-block">READY UP</span>
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="cursor-pointer bg-slate-800 hover:bg-slate-700 text-slate-100 font-display font-bold text-base uppercase px-5 py-3 border border-slate-600"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
};
