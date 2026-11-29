import type { BotDifficulty, MatchMode } from '../game/types';

interface TitleOverlayProps {
  mode: MatchMode;
  botDifficulty: BotDifficulty;
  onChangeMode: (mode: MatchMode) => void;
  onChangeDifficulty: (difficulty: BotDifficulty) => void;
  onStart: () => void;
  onOpenSettings: () => void;
}

const MODES = [
  { id: 'build', name: 'Build', description: 'Harvest, build and edit' },
  { id: 'zero_build', name: 'Zero Build', description: '50 regenerating overshield' },
] as const;

export function TitleOverlay({
  mode, botDifficulty, onChangeMode, onChangeDifficulty, onStart, onOpenSettings,
}: TitleOverlayProps) {
  return (
    <div className="lobby fixed inset-0 z-20">
      <div className="lobby-panel">
        <header>
          <p className="lobby-label">Solo Battle Royale</p>
          <h1>Apex <br />Royale</h1>
        </header>
        <div className="lobby-modes" role="group" aria-label="Match mode">
          {MODES.map((option) => (
            <button key={option.id} type="button" aria-pressed={mode === option.id} onClick={() => onChangeMode(option.id)}>
              <strong>{option.name}</strong>
              <span>{option.description}</span>
            </button>
          ))}
        </div>
        <div className="lobby-actions">
          <button type="button" data-start="true" className="lobby-play" onClick={onStart}>Play match</button>
          <button type="button" className="lobby-settings" onClick={onOpenSettings}>Settings</button>
        </div>
        <label className="lobby-difficulty">
          Bot difficulty
          <select value={botDifficulty} onChange={(event) => onChangeDifficulty(event.target.value as BotDifficulty)}>
            <option value="casual">Casual</option>
            <option value="standard">Standard</option>
            <option value="aggressive">Aggressive</option>
          </select>
        </label>
      </div>
      <div className="lobby-controls">
        <span><kbd>WASD</kbd> Move</span>
        <span><kbd>Shift</kbd> Sprint</span>
        <span><kbd>Ctrl</kbd> Slide</span>
        {mode === 'build' && <span><kbd>Q</kbd> Build</span>}
        <span><kbd>M</kbd> Map</span>
      </div>
    </div>
  );
}
