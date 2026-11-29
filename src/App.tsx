import { useCallback, useEffect, useRef, useState } from 'react';
import { EmoteWheel } from './components/EmoteWheel';
import { FullMapModal } from './components/FullMapModal';
import { GameHud } from './components/GameHud';
import { MatchEndModal } from './components/MatchEndModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleOverlay } from './components/TitleOverlay';
import { ApexRoyaleEngine } from './game/engine';
import { DEFAULT_SETTINGS, GameSettings, HudSnapshot } from './game/types';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexRoyaleEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [showTitleSettings, setShowTitleSettings] = useState(false);
  const [overlay, setOverlay] = useState<'map' | 'emotes' | null>(null);
  const overlayRef = useRef<'map' | 'emotes' | null>(null);
  const [engineError, setEngineError] = useState(false);

  const changeOverlay = useCallback((next: 'map' | 'emotes' | null) => {
    overlayRef.current = next;
    engineRef.current?.setOverlay(next);
    setOverlay(next);
  }, []);

  const toggleOverlay = useCallback((next: 'map' | 'emotes') => {
    changeOverlay(overlayRef.current === next ? null : next);
  }, [changeOverlay]);

  // Mount Three.js WebGL engine ONCE in isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    let engine: ApexRoyaleEngine;
    try {
      engine = new ApexRoyaleEngine(mount, setHud, () => toggleOverlay('map'), () => toggleOverlay('emotes'));
      engineRef.current = engine;
    } catch (error) {
      console.error(error);
      setEngineError(true);
      return;
    }

    // Support ?autostart=1 to jump directly into Spawn Island gameplay
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'zero-build') {
      const next: GameSettings = { ...DEFAULT_SETTINGS, matchMode: 'zero_build' };
      setSettings(next);
      engine.updateSettings(next);
    }
    if (params.get('autostart') === '1') engine.startNewMatch(false, false);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [toggleOverlay]);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleStartMatch = useCallback(() => {
    setShowTitleSettings(false);
    changeOverlay(null);
    engineRef.current?.startNewMatch(false);
  }, [changeOverlay]);

  const screen = hud?.screen ?? 'title';

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b1220]">
      {/* Dedicated isolated WebGL canvas container (never re-rendered by HUD updates) */}
      <div
        ref={canvasMountRef}
        data-testid="game-canvas-mount"
        className="fixed inset-0 w-full h-full"
      />

      {/* Title Screen */}
      {engineError && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-neutral-950 p-8 text-center">
          <div><h1 className="text-2xl font-semibold">Apex Royale requires WebGL 2</h1><p className="mt-2 text-stone-300">Enable browser graphics acceleration and reload the page.</p></div>
        </div>
      )}
      {!engineError && screen === 'title' && (
        <TitleOverlay
          mode={settings.matchMode}
          onChangeMode={(matchMode) => handleSettingsChange({ ...settings, matchMode })}
          botDifficulty={settings.botDifficulty}
          onChangeDifficulty={(botDifficulty) => handleSettingsChange({ ...settings, botDifficulty })}
          onStart={handleStartMatch}
          onOpenSettings={() => setShowTitleSettings(true)}
        />
      )}

      {/* Active Gameplay HUD */}
      {hud && (screen === 'playing' || screen === 'paused') && (
        <GameHud
          hud={hud}
          muted={settings.muted}
          onLaunchBusNow={() => engineRef.current?.launchBusNow()}
          onOpenMap={() => toggleOverlay('map')}
          onOpenSettings={() => { changeOverlay(null); engineRef.current?.setPaused(true); }}
          onOpenEmote={() => toggleOverlay('emotes')}
          onToggleMute={handleToggleMute}
          onSelectSlot={(slot) => engineRef.current?.selectSlot(slot)}
          onSelectBuild={(piece) => engineRef.current?.selectBuildPiece(piece)}
          onCycleMaterial={() => engineRef.current?.cycleMaterial()}
          onToggleEditTile={(idx) => engineRef.current?.toggleEditTile(idx)}
          onConfirmEdit={() => engineRef.current?.confirmEdit()}
          onResetEdit={() => engineRef.current?.resetEditPiece()}
        />
      )}

      {/* Interactive Full Map Modal (M key) */}
      {hud && screen === 'playing' && overlay === 'map' && (
        <FullMapModal hud={hud} onClose={() => changeOverlay(null)} />
      )}

      {/* Emote Wheel Modal (B key) */}
      {hud && screen === 'playing' && overlay === 'emotes' && (
        <EmoteWheel
          activeEmote={hud.activeEmote}
          onSelectEmote={(em) => engineRef.current?.triggerEmote(em)}
          onClose={() => changeOverlay(null)}
        />
      )}

      {/* Settings / Pause Modal (Esc key or Title Settings button) */}
      {(screen === 'paused' || (screen === 'title' && showTitleSettings)) && (
        <SettingsModal
          screen={screen}
          settings={settings}
          onChange={handleSettingsChange}
          onResume={() => {
            if (screen === 'paused') engineRef.current?.setPaused(false);
            else setShowTitleSettings(false);
          }}
          onRestart={handleStartMatch}
          onReturnTitle={() => {
            changeOverlay(null);
            engineRef.current?.returnToTitle();
          }}
        />
      )}

      {/* Victory Royale / Eliminated Modal */}
      {hud && screen === 'gameover' && hud.matchStats && (
        <MatchEndModal
          stats={hud.matchStats}
          onReadyUp={handleStartMatch}
          onReturnTitle={() => { changeOverlay(null); engineRef.current?.returnToTitle(); }}
          onEmote={(em) => engineRef.current?.triggerEmote(em)}
        />
      )}
    </main>
  );
}
