import React from 'react';
import { MAX_OVERSHIELD } from '../game/combatLogic';
import {
  BuildPieceType,
  HudSnapshot,
  MATERIAL_STATS,
  MaterialType,
  RARITY_CONFIG,
  WEAPON_SPECS,
} from '../game/types';
import { MinimapCanvas } from './MinimapCanvas';
import { BuildPieceIcon, MaterialIcon, WeaponSvgIcon } from './WeaponIcons';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onLaunchBusNow: () => void;
  onOpenMap: () => void;
  onOpenSettings: () => void;
  onOpenEmote: () => void;
  onToggleMute: () => void;
  onSelectSlot: (slot: number) => void;
  onSelectBuild: (piece: BuildPieceType) => void;
  onCycleMaterial: () => void;
  onToggleEditTile: (idx: number) => void;
  onConfirmEdit: () => void;
  onResetEdit: () => void;
}

const COMPASS_LABELS: Array<{ deg: number; label: string }> = [
  { deg: 0, label: 'N' },
  { deg: 45, label: 'NE' },
  { deg: 90, label: 'E' },
  { deg: 135, label: 'SE' },
  { deg: 180, label: 'S' },
  { deg: 225, label: 'SW' },
  { deg: 270, label: 'W' },
  { deg: 315, label: 'NW' },
];

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  onLaunchBusNow,
  onOpenMap,
  onOpenSettings,
  onOpenEmote,
  onToggleMute,
  onSelectSlot,
  onSelectBuild,
  onCycleMaterial,
  onToggleEditTile,
  onConfirmEdit,
  onResetEdit,
}) => {
  const onFoot = hud.phase === 'ground' || hud.phase === 'spawn_island';
  const zeroBuild = hud.matchMode === 'zero_build';
  const headingDeg = (((-hud.playerYaw * 180) / Math.PI) % 360 + 360) % 360;
  const activeItem = hud.activeSlot === 0 ? null : hud.inventory[hud.activeSlot - 1];
  const activeSpec = activeItem ? WEAPON_SPECS[activeItem.kind] : WEAPON_SPECS.pickaxe;

  const formatTimer = (sec: number) => {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem < 10 ? '0' : ''}${rem}`;
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Subtle atmospheric Storm Vignette when outside safe zone */}
      {hud.isInStorm && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 95px 20px rgba(88, 62, 130, 0.42)',
          }}
        />
      )}

      {/* Critical Low HP Peripheral Vignette */}
      {hud.hp <= 28 && hud.phase === 'ground' && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 85px 18px rgba(153, 27, 27, 0.42)',
          }}
        />
      )}

      {/* Heavy Bolt Sniper Full 3D Scope Overlay */}
      {hud.isScopedSniper && (
        <div className="fixed inset-0 z-20 pointer-events-none flex items-center justify-center">
          <svg viewBox="0 0 1000 1000" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <defs>
              <mask id="scope-hole">
                <rect width="1000" height="1000" fill="white" />
                <circle cx="500" cy="500" r="340" fill="black" />
              </mask>
            </defs>
            <rect width="1000" height="1000" fill="#05070a" fillOpacity="0.97" mask="url(#scope-hole)" />
            <circle cx="500" cy="500" r="340" fill="none" stroke="#1f252d" strokeWidth="10" />
            <line x1="160" y1="500" x2="840" y2="500" stroke="#111418" strokeWidth="2" />
            <line x1="500" y1="160" x2="500" y2="840" stroke="#111418" strokeWidth="2" />
            <circle cx="500" cy="500" r="2.5" fill="#dc2626" />
            <line x1="486" y1="538" x2="514" y2="538" stroke="#111418" strokeWidth="1.8" />
            <line x1="490" y1="576" x2="510" y2="576" stroke="#111418" strokeWidth="1.8" />
            <line x1="492" y1="614" x2="508" y2="614" stroke="#111418" strokeWidth="1.8" />
            <line x1="494" y1="652" x2="506" y2="652" stroke="#111418" strokeWidth="1.8" />
          </svg>
        </div>
      )}

      {/* TOP-CENTER: Clean Tactical Compass + POI Name + Event Banner */}
      <div className="fixed top-3 left-1/2 max-sm:top-27 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <div className="w-[min(36vw,250px)] min-w-[100px] h-6 bg-[#10141a]/82 border border-white/15 overflow-hidden relative flex items-center justify-center">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-5 border-l-transparent border-r-transparent border-t-[#d4c4a1]" />
          <div className="flex items-center gap-5 font-mono-num text-xs font-semibold tracking-wider text-stone-200">
            {COMPASS_LABELS.map((c) => {
              let diff = c.deg - headingDeg;
              if (diff > 180) diff -= 360;
              if (diff < -180) diff += 360;
              if (Math.abs(diff) > 75) return null;
              return (
                <span
                  key={c.label}
                  className="absolute"
                  style={{
                    left: `${50 + (diff / 75) * 48}%`,
                    transform: 'translateX(-50%)',
                    color: c.label.length === 1 ? '#e5d8b8' : '#a8b0ba',
                  }}
                >
                  {c.label}
                </span>
              );
            })}
          </div>
          <span className="sr-only">Heading {Math.round(headingDeg)} degrees</span>
        </div>

        {hud.currentPoiName && (
          <div className="font-display italic font-extrabold text-base tracking-[0.16em] uppercase text-white hud-text-stroke">
            {hud.currentPoiName}
          </div>
        )}

        {hud.bannerText && (
          <div className="mt-1 px-5 py-1 bg-[#0b1120]/90 border border-white/25 font-extrabold text-sm tracking-[0.12em] text-white uppercase">
            <span className="inline-block skew-x-6">{hud.bannerText}</span>
          </div>
        )}
      </div>

      {/* TOP-LEFT: Spawn Island Warm-Up Card + Bus / Drop Status + Live Killfeed */}
      <div className="fixed top-4 left-4 flex flex-col items-start gap-2.5 max-w-[300px]">
        {hud.phase === 'spawn_island' && (
          <div className="pointer-events-auto bg-[#0b1120]/90 border border-white/25 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-4">
              <span className="font-display italic font-extrabold text-xs tracking-[0.14em] text-[#38bdf8] uppercase">
                Spawn Island Warm-Up
              </span>
              <span className="font-mono-num font-extrabold text-base text-[#facc15]">{hud.warmupTimer}s</span>
            </div>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onLaunchBusNow();
              }}
              className="cursor-pointer bg-[#d4e8ad] hover:bg-[#edf6d2] text-slate-950 font-black text-xs tracking-[0.12em] uppercase px-3.5 py-1.5 transition-colors"
            >
              <span className="inline-block skew-x-6">Skip warm-up</span>
            </button>
          </div>
        )}

        {hud.phase === 'battle_bus' && (
          <div className="bg-[#0b1120]/90 border border-white/25 px-4 py-2">
            <div className="skew-x-6">
              <div className="font-display italic font-extrabold text-sm tracking-[0.14em] text-[#facc15] uppercase">
                Deployment flight
              </div>
              <div className="text-xs text-slate-200 mt-0.5">Space to jump</div>
            </div>
          </div>
        )}

        {(hud.phase === 'skydiving' || hud.phase === 'gliding') && (
          <div className="bg-[#0b1120]/88 border border-[#38bdf8]/40 px-3.5 py-1.5 flex items-center gap-3">
            <span className="font-display italic font-extrabold text-xs uppercase tracking-[0.12em] text-[#38bdf8]">
              {hud.phase === 'gliding' ? 'Glider Open' : 'Skydiving'}
            </span>
            <span className="font-mono-num text-sm font-extrabold text-white">{hud.altitude}m</span>
            <span className="text-xs text-slate-300">{hud.canDeployGlider ? "Space · Glider" : "Landing"}</span>
          </div>
        )}

        {/* Live Killfeed */}
        {hud.killFeed.length > 0 && (
          <div className="flex flex-col gap-1">
            {hud.killFeed.slice(0, 3).map((entry) => (
              <div
                key={entry.id}
                className="bg-[#10141a]/80 border border-white/10 px-2.5 py-1 text-xs flex items-center gap-1.5"
              >
                <span className={entry.isPlayerKiller ? 'text-[#e5d4a6] font-semibold' : 'text-stone-200 font-medium'}>
                  {entry.killer}
                </span>
                <span className="text-stone-500">[{entry.weapon}]</span>
                <span className={entry.isPlayerVictim ? 'text-red-400 font-semibold' : 'text-stone-300'}>
                  {entry.victim}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Satellite Minimap + Alive / Elims / Zone + Utility Buttons */}
      <div className="fixed top-4 right-4 flex flex-col items-end gap-2">
        <div className="flex items-start gap-2">
          <div className="flex flex-col gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Open Full Map"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenMap();
              }}
              className="w-8 h-8 cursor-pointer bg-[#10141a]/85 hover:bg-[#1e242e] border border-white/15 text-stone-200 font-mono-num text-xs font-semibold flex items-center justify-center"
            >
              M
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Open Emote Wheel"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenEmote();
              }}
              className="w-8 h-8 cursor-pointer bg-[#10141a]/85 hover:bg-[#1e242e] border border-white/15 text-stone-200 font-mono-num text-xs font-semibold flex items-center justify-center"
            >
              B
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-8 h-8 cursor-pointer bg-[#10141a]/85 hover:bg-[#1e242e] border border-white/15 text-stone-200 text-[10px] font-semibold flex items-center justify-center"
            >
              {muted ? 'OFF' : 'SFX'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Open Settings"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenSettings();
              }}
              className="w-8 h-8 cursor-pointer bg-[#10141a]/85 hover:bg-[#1e242e] border border-white/15 text-stone-200 text-[10px] font-semibold flex items-center justify-center"
            >
              ESC
            </button>
          </div>

          <div className="pointer-events-auto cursor-pointer max-sm:hidden" onClick={onOpenMap} title="Click or press M for Full Map">
            <MinimapCanvas hud={hud} size={156} />
          </div>
        </div>

        {/* Storm Timer · Alive · Elims Strip */}
        <div className="bg-[#0b1120]/90 border border-white/20 px-3.5 py-1.5 flex items-center gap-4 font-mono-num text-xs">
          <div className="flex items-center gap-1.5">
            <span className={hud.storm.isShrinking ? 'text-fuchsia-400 font-extrabold' : 'text-sky-300 font-bold'}>
              {hud.storm.isShrinking ? 'STORM' : 'ZONE'}
            </span>
            <span className="text-white font-extrabold text-sm">{formatTimer(hud.storm.phaseTimer)}</span>
          </div>
          <div className="w-px h-3.5 bg-white/20" />
          <div className="flex items-center gap-1.5">
            <span className="text-slate-300 font-bold">ALIVE</span>
            <span className="text-white font-extrabold text-sm" data-testid="alive-count">
              {hud.aliveCount}
            </span>
          </div>
          <div className="w-px h-3.5 bg-white/20" />
          <div className="flex items-center gap-1.5">
            <span className="text-[#facc15] font-bold">ELIMS</span>
            <span className="text-white font-extrabold text-sm" data-testid="elims-count">
              {hud.elims}
            </span>
          </div>
        </div>
      </div>

      {/* CENTER: Crisp Dynamic Crosshair, Hitmarker, Subtle Audio Cues, Directional Damage */}
      {(hud.phase === 'ground' || hud.phase === 'spawn_island') && !hud.isScopedSniper && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <div
            className={`w-1 h-1 rounded-full ${
              hud.firstShotAccuracy ? 'bg-[#e8d5a4]' : 'bg-white/95'
            } shadow-[0_0_2px_#000]`}
          />
          {!hud.buildMode && hud.activeSlot > 0 && (
            <>
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[1.5px] h-2 bg-white/90 shadow-[0_0_2px_#000]"
                style={{ bottom: `${hud.crosshairBloom}px` }}
              />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-[1.5px] h-2 bg-white/90 shadow-[0_0_2px_#000]"
                style={{ top: `${hud.crosshairBloom}px` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[1.5px] w-2 bg-white/90 shadow-[0_0_2px_#000]"
                style={{ right: `${hud.crosshairBloom}px` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 h-[1.5px] w-2 bg-white/90 shadow-[0_0_2px_#000]"
                style={{ left: `${hud.crosshairBloom}px` }}
              />
            </>
          )}

          {hud.hitmarker !== 'none' && (
            <svg viewBox="0 0 32 32" className="w-7 h-7 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <path
                d="M8 8L12.5 12.5M24 8L19.5 12.5M8 24L12.5 19.5M24 24L19.5 19.5"
                stroke={
                  hud.hitmarker === 'headshot'
                    ? '#e8c468'
                    : hud.hitmarker === 'shield_break'
                      ? '#7cb3d9'
                      : '#ffffff'
                }
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          )}

          {hud.damageIndicatorAlpha > 0.05 && hud.damageIndicatorAngle !== null && (
            <div
              className="absolute left-1/2 top-1/2 w-28 h-28 -ml-14 -mt-14"
              style={{
                opacity: hud.damageIndicatorAlpha,
                transform: `rotate(${(-hud.damageIndicatorAngle * 180) / Math.PI}deg)`,
              }}
            >
              <div className="w-9 h-1.5 bg-red-600/90 mx-auto rounded-full" />
            </div>
          )}

          {hud.audioCues.slice(0, 4).map((cue) => (
            <div
              key={cue.id}
              className="absolute left-1/2 top-1/2 w-44 h-44 -ml-22 -mt-22"
              style={{ transform: `rotate(${(-cue.angle * 180) / Math.PI}deg)` }}
            >
              <div
                className={`mx-auto w-2.5 h-2.5 rounded-full ${
                  cue.type === 'gunfire' ? 'bg-red-500/75' : 'bg-[#d4b878]/75'
                }`}
              />
            </div>
          ))}
        </div>
      )}

      {/* Floating 3D-Projected Damage Numbers (restrained & crisp) */}
      {hud.damageNumbers.map((dn) => (
        <div
          key={dn.id}
          className={`fixed font-display font-bold text-xl hud-text-stroke pointer-events-none ${
            dn.type === 'headshot'
              ? 'text-[#ecd082] text-2xl'
              : dn.type === 'shield'
                ? 'text-[#8ec1e6]'
                : dn.type === 'structure'
                  ? 'text-stone-300 text-lg'
                  : 'text-white'
          }`}
          style={{
            left: `${dn.x}%`,
            top: `${dn.y}%`,
            transform: 'translate(-50%, -50%)',
          }}
        >
          {dn.amount}
        </div>
      ))}

      {/* Center-Lower Prompts: Reload, Healing Progress, Interact, Edit Mode Controls */}
      <div className="fixed left-1/2 bottom-28 -translate-x-1/2 flex flex-col items-center gap-2">
        {hud.shotgunDelay > 0 && activeItem?.kind === 'shotgun' && (
          <div className="bg-[#0b1120]/90 border border-white/25 px-3 py-1 font-mono-num text-xs text-amber-200">
            <span className="inline-block skew-x-6">PUMP CYCLE · {hud.shotgunDelay.toFixed(1)}s</span>
          </div>
        )}

        {hud.reloadProgress > 0 && (
          <div className="w-48 bg-[#0b1120]/92 border border-[#facc15]/60 p-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-white text-center mb-1">
              Reloading {activeSpec.shortName}
            </div>
            <div className="h-1.5 bg-white/15 overflow-hidden">
              <div className="h-full bg-[#facc15]" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
            </div>
          </div>
        )}

        {hud.healProgress > 0 && (
          <div className="w-52 bg-[#0b1120]/92 border border-[#38bdf8]/70 p-1.5">
            <div className="text-xs font-extrabold uppercase tracking-wider text-white text-center mb-1">
              Using {hud.healLabel}
            </div>
            <div className="h-1.5 bg-white/15 overflow-hidden">
              <div className="h-full bg-[#38bdf8]" style={{ width: `${Math.round(hud.healProgress * 100)}%` }} />
            </div>
          </div>
        )}

        {hud.interactPrompt && (
          <div className="bg-[#0b1120]/92 border border-[#facc15]/80 px-4 py-1.5 font-extrabold text-sm tracking-wider text-white">
            <span className="inline-block skew-x-6">{hud.interactPrompt}</span>
          </div>
        )}

        {hud.editMode.active && (
          <div className="pointer-events-auto bg-[#10141a]/92 border border-white/25 p-3 flex flex-col items-center gap-2">
            {hud.editMode.isEnemyLocked ? (
              <div className="text-red-400 font-display font-semibold text-sm tracking-wider uppercase">
                Enemy Structure Locked
              </div>
            ) : (
              <>
                <div className="font-display font-semibold text-xs tracking-[0.1em] uppercase text-stone-200">
                  Edit {hud.editMode.pieceType} · Drag Tiles · Release/G Confirm · RMB Reset
                </div>
                <div
                  className="grid gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${hud.editMode.gridSize}, 28px)`,
                  }}
                >
                  {hud.editMode.tiles.map((removed, idx) => (
                    <button
                      key={idx}
                      type="button"
                      tabIndex={-1}
                      aria-label={`Toggle edit tile ${idx + 1}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleEditTile(idx);
                      }}
                      className={`w-7 h-7 cursor-pointer border text-xs font-semibold ${
                        removed
                          ? 'bg-[#1a1f28]/70 border-white/15 text-stone-500'
                          : 'bg-[#4f84a8]/85 border-stone-200 text-white'
                      }`}
                    >
                      {removed ? '' : '■'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onConfirmEdit();
                    }}
                    className="cursor-pointer bg-stone-100 hover:bg-white text-slate-950 font-display font-bold text-xs uppercase px-3 py-1"
                  >
                    Confirm (G)
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onResetEdit();
                    }}
                    className="cursor-pointer bg-[#1c222c] hover:bg-[#28303d] text-stone-200 font-display font-semibold text-xs uppercase px-3 py-1 border border-white/20"
                  >
                    Reset (RMB)
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {onFoot && (
        <div className="fixed bottom-4 left-4 flex w-[min(14rem,36vw)] flex-col gap-1">
          {hud.stamina < 100 && (
            <div className="h-1 mb-1 rounded-full bg-black/65 overflow-hidden" role="progressbar" aria-label="Stamina" aria-valuenow={hud.stamina}>
              <div className="h-full bg-[#dad9ae] transition-[width] duration-100" style={{ width: `${hud.stamina}%` }} />
            </div>
          )}
          {zeroBuild && <VitalBar label="Overshield" value={hud.overshield} max={MAX_OVERSHIELD} color="#697cc9" testId="overshield-val" />}
          <VitalBar label="Shield" value={hud.shield} max={hud.maxShield} color="#2e7795" testId="shield-val" />
          <VitalBar label="Health" value={hud.hp} max={hud.maxHp} color="#437957" testId="hp-val" />
        </div>
      )}

      {/* BOTTOM-RIGHT: Materials + Build Blueprint Strip + Pickaxe & 5-Slot Rarity Loadout */}
      {onFoot && <div className="fixed bottom-4 right-4 flex flex-col items-end gap-2">
        {!zeroBuild && <div className="flex items-center gap-1.5 pointer-events-auto">
          {(['wood', 'brick', 'metal'] as MaterialType[]).map((mat) => {
            const active = hud.activeMaterial === mat;
            return (
              <button
                key={mat}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (!active) onCycleMaterial();
                }}
                className={`cursor-pointer flex items-center gap-1.5 px-2.5 py-1 border font-mono-num text-xs font-extrabold ${
                  active
                    ? 'bg-[#172554]/95 border-[#facc15] text-white'
                    : 'bg-[#0b1120]/88 border-white/20 text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <MaterialIcon mat={mat} />
                  <span data-testid={`mat-${mat}`}>{hud.mats[mat]}</span>
                  <span className="text-[10px] text-slate-300 font-sans hidden sm:inline">
                    {MATERIAL_STATS[mat].label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>}

        {!zeroBuild && hud.buildMode && <div className="flex items-center gap-1.5 pointer-events-auto">
          {(
            [
              { piece: 'wall', key: 'Z', label: 'Wall' },
              { piece: 'floor', key: 'X', label: 'Floor' },
              { piece: 'ramp', key: 'C', label: 'Ramp' },
              { piece: 'cone', key: 'V', label: 'Roof' },
              {
                piece: 'trap',
                key: 'T',
                label: hud.selectedTrap === 'launch_pad' ? `Pad×${hud.trapCounts.launch_pad}` : `Fire×${hud.trapCounts.campfire}`,
              },
            ] as const
          ).map((b) => {
            const selected = hud.buildMode && hud.selectedBuildPiece === b.piece;
            return (
              <button
                key={b.piece}
                type="button"
                tabIndex={-1}
                aria-label={`Build ${b.label}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectBuild(b.piece);
                }}
                className={`cursor-pointer min-w-[58px] px-1.5 h-11 flex flex-col items-center justify-center border transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'bg-[#38bdf8] border-white text-slate-950'
                    : 'bg-[#0b1120]/88 border-white/20 text-slate-100 hover:border-[#38bdf8]/70'
                }`}
              >
                <span className="flex flex-col items-center">
                  <BuildPieceIcon type={b.piece} className="w-4 h-4" />
                  <span className="font-mono-num text-[10px] font-extrabold leading-none mt-0.5 whitespace-nowrap">
                    {b.key} {b.label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>}

        <div className="flex items-end gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Equip Pickaxe"
            onClick={(e) => {
              e.currentTarget.blur();
              onSelectSlot(0);
            }}
            className={`cursor-pointer w-[clamp(1.55rem,7vw,3.4rem)] h-12 flex flex-col items-center justify-between p-1 border rounded-sm transition-transform shrink-0 ${
              !hud.buildMode && hud.activeSlot === 0
                ? 'bg-[#1e293b] border-[#facc15] -translate-y-1.5'
                : 'bg-[#0b1120]/90 border-white/20 hover:border-white/40'
            }`}
          >
            <span className="self-start font-mono-num text-[10px] font-extrabold text-slate-300">F</span>
            <WeaponSvgIcon kind="pickaxe" className="w-6 h-6" />
            <span className="text-[9px] font-extrabold uppercase text-white whitespace-nowrap">
              Axe
            </span>
          </button>

          {hud.inventory.map((item, idx) => {
            const slotNum = idx + 1;
            const selected = !hud.buildMode && hud.activeSlot === slotNum;
            const rarityHex = item ? RARITY_CONFIG[item.rarity].hex : '#334155';
            const spec = item ? WEAPON_SPECS[item.kind] : null;
            const reserve =
              spec && spec.ammoType !== 'none' ? hud.ammoReserve[spec.ammoType] : null;

            return (
              <button
                key={slotNum}
                type="button"
                tabIndex={-1}
                aria-label={item && spec ? `Slot ${slotNum}: ${spec.name}` : `Empty Slot ${slotNum}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectSlot(slotNum);
                }}
                className={`cursor-pointer w-[clamp(1.55rem,7vw,3.65rem)] h-13 flex flex-col items-center justify-between p-1 border rounded-sm transition-transform relative shrink-0 ${
                  selected ? '-translate-y-1.5 border-white' : 'border-white/20 hover:border-white/40'
                }`}
                style={{
                  background: 'rgba(12, 18, 16, 0.85)',
                  boxShadow: item ? `inset 0 -2px 0 ${rarityHex}` : undefined,
                }}
              >
                <div className="w-full flex items-center justify-between font-mono-num text-[10px]">
                  <span className="text-slate-300 font-extrabold">{slotNum}</span>
                  {item && spec && (
                    <span className="text-white font-extrabold">
                      {spec.category === 'gun' ? `${item.ammoInMag}` : `x${item.count}`}
                    </span>
                  )}
                </div>

                {item ? (
                  <WeaponSvgIcon kind={item.kind} className="w-8 h-6" />
                ) : (
                  <span className="text-[10px] text-slate-600">—</span>
                )}

                <div className="hidden sm:flex w-full items-center justify-between text-[9px] font-semibold whitespace-nowrap">
                  <span style={{ color: item ? '#ffffff' : '#64748b' }}>
                    {spec ? spec.shortName : 'Empty'}
                  </span>
                  {reserve !== null && <span className="font-mono-num text-slate-300 not-italic">{reserve}</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>}
    </div>
  );
};

function VitalBar({ label, value, max, color, testId }: { label: string; value: number; max: number; color: string; testId: string }) {
  return (
    <div className="relative h-[18px] overflow-hidden rounded-sm border border-white/15 bg-[#101411]/90">
      <div className="absolute inset-y-0 left-0 transition-[width] duration-100" style={{ width: `${value / max * 100}%`, backgroundColor: color }} />
      <div className="relative flex h-full items-center justify-between px-2 text-[10px] font-semibold tracking-wide text-white">
        <span>{label}</span>
        <span className="font-mono-num" data-testid={testId}>{value} / {max}</span>
      </div>
    </div>
  );
}
