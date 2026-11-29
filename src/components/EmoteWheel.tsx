import React from 'react';
import { EmoteId } from '../game/types';

interface EmoteWheelProps {
  activeEmote: EmoteId | null;
  onSelectEmote: (emote: EmoteId) => void;
  onClose: () => void;
}

const EMOTES: Array<{ id: EmoteId; name: string; subtitle: string; key: string }> = [
  { id: 'floss', name: 'The Floss', subtitle: 'Rapid hip & arm swing', key: '1' },
  { id: 'electro_shuffle', name: 'Electro Shuffle', subtitle: 'High-tempo footwork', key: '2' },
  { id: 'victory_spin', name: 'Victory Spin', subtitle: 'Celebratory air spin', key: '3' },
];

export const EmoteWheel: React.FC<EmoteWheelProps> = ({ activeEmote, onSelectEmote, onClose }) => {
  return (
    <div
      data-ui-modal="true"
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/55"
      role="dialog"
      aria-label="Emote Wheel"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border-2 border-amber-400 p-5 w-[360px] flex flex-col gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-700 pb-2">
          <h2 className="font-display font-extrabold text-xl tracking-wider uppercase text-amber-300">
            Emote Locker (B)
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold uppercase px-2.5 py-1 border border-slate-600"
          >
            Close
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2">
          {EMOTES.map((em) => {
            const active = activeEmote === em.id;
            return (
              <button
                key={em.id}
                type="button"
                onClick={() => {
                  onSelectEmote(em.id);
                  onClose();
                }}
                className={`cursor-pointer text-left px-4 py-3 border-2 transition-colors flex items-center justify-between ${
                  active
                    ? 'bg-amber-400 text-slate-950 border-white'
                    : 'bg-slate-950/90 hover:bg-slate-800 text-white border-slate-700'
                }`}
              >
                <div>
                  <div className="font-display font-extrabold text-lg uppercase tracking-wide">{em.name}</div>
                  <div className={`text-xs ${active ? 'text-slate-800' : 'text-slate-400'}`}>{em.subtitle}</div>
                </div>
                <span className="font-mono-num text-xs font-bold px-2 py-0.5 bg-slate-800 text-amber-300 border border-slate-600">
                  {em.key}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
