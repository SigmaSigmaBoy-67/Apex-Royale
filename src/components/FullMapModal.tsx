import React from 'react';
import { HudSnapshot, POIS } from '../game/types';
import { MinimapCanvas } from './MinimapCanvas';

interface FullMapModalProps {
  hud: HudSnapshot;
  onClose: () => void;
}

export const FullMapModal: React.FC<FullMapModalProps> = ({ hud, onClose }) => {
  return (
    <div
      data-ui-modal="true"
      className="fixed inset-0 z-30 bg-slate-950/82 flex items-center justify-center p-4"
      role="dialog"
      aria-label="Full Island Map"
    >
      <div className="bg-[#0b1120] border-2 border-slate-600 p-5 max-w-[940px] w-full flex flex-col md:flex-row items-center gap-5">
        <div className="shrink-0 flex items-center justify-center">
          <MinimapCanvas hud={hud} size={460} showLabels />
        </div>

        <div className="flex-1 w-full flex flex-col justify-between gap-3 self-stretch">
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-slate-700 pb-2">
              <h2 className="font-display italic font-extrabold text-2xl tracking-wider uppercase text-[#facc15]">
                900m Island Tactical Map
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer bg-slate-800 hover:bg-slate-700 text-slate-100 font-display italic font-bold text-sm uppercase px-3 py-1 border border-slate-600"
              >
                Close (M)
              </button>
            </div>

            <div className="text-xs text-slate-300 space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-block w-3 h-3 rounded-full border-2 border-fuchsia-400" />
                <span>Storm Perimeter (Phase {hud.storm.phase + 1} · {hud.storm.damagePerSecond} DPS)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-3 h-3 rounded-full border-2 border-dashed border-white" />
                <span>Next Safe Zone</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-3 h-1 bg-sky-400" />
                <span>Deployment Route</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500" />
                <span>Gunfire Audio ·</span>
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-400" />
                <span>Chest Shimmer ·</span>
                <span className="inline-block w-2 h-2 rotate-45 bg-amber-300" />
                <span>Road Outpost</span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800">
              <h3 className="font-display italic font-bold text-xs uppercase tracking-wider text-sky-300 mb-1.5">
                8 Grid-Aligned Named POIs & 4 Outposts
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {POIS.map((poi) => (
                  <div key={poi.id} className="bg-slate-950/80 border border-slate-800 px-2 py-1">
                    <div className="font-display italic font-extrabold text-[13px] text-white tracking-wide uppercase leading-tight">
                      {poi.name}
                    </div>
                    <div className="text-[10.5px] text-slate-400 leading-snug">{poi.description}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="font-mono-num text-xs text-slate-300 flex items-center justify-between pt-2 border-t border-slate-800">
            <span>
              POS: {hud.playerX}m, {hud.playerZ}m
            </span>
            <span>ALIVE: {hud.aliveCount} / {hud.totalPlayers}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
