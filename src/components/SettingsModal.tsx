import React from 'react';
import { AppScreenState, GameSettings } from '../game/types';

interface SettingsModalProps {
  screen: AppScreenState;
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

const KEYBINDS: Array<[string, string]> = [
  ['W A S D', 'Move / Skydive Steer'],
  ['Shift / Ctrl', 'Tactical Sprint / Crouch & Slide'],
  ['Space', 'Jump / Mantle / Bus Drop / Glider'],
  ['LMB / RMB', 'Fire · Place Build / ADS · Switch Mat'],
  ['Z / X / C / V / T', 'Wall / Floor / Ramp / Cone / Trap'],
  ['G (Hold/Release)', 'Edit Build Piece (RMB Resets)'],
  ['F / 1 - 5', 'Pickaxe / Weapon & Heal Slots'],
  ['E / R', 'Open Chest & Loot / Reload'],
  ['M / B / Esc', 'Full Map / Emotes / Settings'],
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  screen,
  settings,
  onChange,
  onResume,
  onRestart,
  onReturnTitle,
}) => {
  const update = <K extends keyof GameSettings>(key: K, val: GameSettings[K]) => {
    onChange({ ...settings, [key]: val });
  };

  return (
    <div
      data-ui-modal="true"
      className="fixed inset-0 z-40 bg-slate-950/86 flex items-center justify-center p-4"
      role="dialog"
      aria-label="Game Settings and Controls"
    >
      <div className="bg-slate-900 border-2 border-slate-600 max-w-[820px] w-full max-h-[90vh] overflow-y-auto p-6 flex flex-col gap-5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-700 pb-3">
          <h2 className="font-display font-extrabold text-3xl tracking-wider uppercase text-amber-300">
            {screen === 'paused' ? 'Match Paused · Settings' : 'Settings & Keybinds'}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResume}
              className="cursor-pointer bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-extrabold text-base uppercase px-5 py-2 border border-slate-950"
            >
              {screen === 'paused' ? 'Resume Match' : 'Close'}
            </button>
          </div>
        </div>

        {/* Two-column body: Sensitivity & Graphics on Left, Keybinds on Right */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex flex-col gap-4">
            <h3 className="font-display font-bold text-lg uppercase tracking-wider text-sky-300">
              Sensitivity & Editing
            </h3>

            <label className="flex flex-col gap-1 text-xs text-slate-200">
              <div className="flex justify-between">
                <span>Look Sensitivity</span>
                <span className="font-mono-num text-amber-300">{settings.lookSensitivity.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.0}
                step={0.05}
                value={settings.lookSensitivity}
                onChange={(e) => update('lookSensitivity', Number(e.target.value))}
                className="accent-amber-400"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-200">
              <div className="flex justify-between">
                <span>ADS Targeting Multiplier</span>
                <span className="font-mono-num text-amber-300">{settings.adsMultiplier.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={1.2}
                step={0.05}
                value={settings.adsMultiplier}
                onChange={(e) => update('adsMultiplier', Number(e.target.value))}
                className="accent-amber-400"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-200">
              <div className="flex justify-between">
                <span>Building Mode Multiplier</span>
                <span className="font-mono-num text-amber-300">{settings.buildMultiplier.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={2.0}
                step={0.05}
                value={settings.buildMultiplier}
                onChange={(e) => update('buildMultiplier', Number(e.target.value))}
                className="accent-amber-400"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-200">
              <div className="flex justify-between">
                <span>Edit Mode Multiplier</span>
                <span className="font-mono-num text-amber-300">{settings.editMultiplier.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={2.0}
                step={0.05}
                value={settings.editMultiplier}
                onChange={(e) => update('editMultiplier', Number(e.target.value))}
                className="accent-amber-400"
              />
            </label>

            <label className="flex items-center justify-between bg-slate-950/75 border border-slate-800 px-3 py-2 cursor-pointer">
              <span className="text-xs font-semibold text-slate-100">Confirm Edit on Release</span>
              <input
                type="checkbox"
                checked={settings.editOnRelease}
                onChange={(e) => update('editOnRelease', e.target.checked)}
                className="w-4 h-4 accent-sky-400"
              />
            </label>

            <h3 className="font-display font-bold text-lg uppercase tracking-wider text-sky-300 pt-2">
              Bot AI, Graphics & Audio
            </h3>

            <div className="flex flex-col gap-1.5 bg-slate-950/75 border border-slate-800 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100 whitespace-nowrap">Bot Difficulty</span>
                <div className="flex gap-1">
                  {(['casual', 'standard', 'aggressive'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => update('botDifficulty', lvl)}
                      className={`cursor-pointer px-2.5 py-1 text-xs font-bold uppercase border ${
                        settings.botDifficulty === lvl
                          ? 'bg-sky-400 text-slate-950 border-white'
                          : 'bg-slate-800 text-slate-300 border-slate-600'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
              <span className="text-[11px] text-slate-400">
                {settings.botDifficulty === 'casual'
                  ? 'Bots scavenge real loot, pause between bursts, respect cover, and never headshot-spike.'
                  : settings.botDifficulty === 'standard'
                    ? 'Balanced gunfights with real world looting, reloads, and up to 2 active attackers.'
                    : 'Faster reactions and tighter bursts while still looting real weapons and obeying cover.'}
              </span>
            </div>

            <label className="flex items-center justify-between bg-slate-950/75 border border-slate-800 px-3 py-2 cursor-pointer">
              <span className="text-xs font-semibold text-slate-100">Real-Time Directional Shadows</span>
              <input
                type="checkbox"
                checked={settings.shadowsEnabled}
                onChange={(e) => update('shadowsEnabled', e.target.checked)}
                className="w-4 h-4 accent-sky-400"
              />
            </label>

            <div className="flex items-center justify-between bg-slate-950/75 border border-slate-800 px-3 py-2">
              <span className="text-xs font-semibold text-slate-100">Instanced Grass Density</span>
              <div className="flex gap-1">
                {(['low', 'medium', 'high'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => update('grassDensity', lvl)}
                    className={`cursor-pointer px-2.5 py-1 text-xs font-bold uppercase border ${
                      settings.grassDensity === lvl
                        ? 'bg-sky-400 text-slate-950 border-white'
                        : 'bg-slate-800 text-slate-300 border-slate-600'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex flex-col gap-1 text-xs text-slate-200">
              <div className="flex justify-between">
                <span>Master SFX Volume</span>
                <span className="font-mono-num text-amber-300">{Math.round(settings.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => update('masterVolume', Number(e.target.value))}
                className="accent-amber-400"
              />
            </label>
          </div>

          {/* Right Column: Full Keybind Reference */}
          <div className="flex flex-col gap-3">
            <h3 className="font-display font-bold text-lg uppercase tracking-wider text-sky-300">
              Keybind Reference
            </h3>
            <div className="bg-slate-950/75 border border-slate-800 divide-y divide-slate-800/80">
              {KEYBINDS.map(([k, desc]) => (
                <div key={k} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                  <span className="font-mono-num font-bold text-amber-300 whitespace-nowrap">{k}</span>
                  <span className="text-slate-300 text-right">{desc}</span>
                </div>
              ))}
            </div>

            {screen === 'paused' && (
              <div className="flex items-center gap-3 pt-4 mt-auto">
                <button
                  type="button"
                  onClick={onRestart}
                  className="flex-1 cursor-pointer bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-extrabold text-base uppercase py-2.5 border border-slate-950"
                >
                  Restart Match
                </button>
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="flex-1 cursor-pointer bg-slate-800 hover:bg-slate-700 text-slate-100 font-display font-bold text-base uppercase py-2.5 border border-slate-600"
                >
                  Return to Title
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
