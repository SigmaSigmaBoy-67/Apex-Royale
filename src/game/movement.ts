export interface SprintState {
  stamina: number;
  active: boolean;
  recoveryDelay: number;
  exhausted: boolean;
}

export function initialSprintState(): SprintState {
  return { stamina: 100, active: false, recoveryDelay: 0, exhausted: false };
}

export function updateSprint(state: SprintState, held: boolean, canSprint: boolean, dt: number): void {
  if (state.exhausted && !held && state.stamina >= 15) state.exhausted = false;
  state.active = held && canSprint && !state.exhausted && state.stamina > 0;

  if (state.active) {
    state.stamina = Math.max(0, state.stamina - 22 * dt);
    state.recoveryDelay = 1.25;
    if (state.stamina === 0) {
      state.active = false;
      state.exhausted = true;
    }
    return;
  }

  const rechargeTime = Math.max(0, dt - state.recoveryDelay);
  state.recoveryDelay = Math.max(0, state.recoveryDelay - dt);
  state.stamina = Math.min(100, state.stamina + 18 * rechargeTime);
}
