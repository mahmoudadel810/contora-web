import { DestroyRef, inject, InjectionToken, signal, type WritableSignal } from '@angular/core';

/**
 * How often the panel re-reads the time: expiry notes, "outcome unknown" after the confirm
 * timeout (§17.11) and the wait of a limit. A token so specs can drive it with fake timers.
 */
export const ASSISTANT_TICK_MS = new InjectionToken<number>('ASSISTANT_TICK_MS', {
  providedIn: 'root',
  factory: () => 15_000,
});

/**
 * The current time as a signal that ticks every {@link ASSISTANT_TICK_MS} for as long as the
 * calling component lives. Call it in an injection context. Callers may `set` it to wake early.
 */
export function injectNow(): WritableSignal<number> {
  const period = inject(ASSISTANT_TICK_MS);
  const now = signal(Date.now());
  const id = setInterval(() => now.set(Date.now()), period);
  inject(DestroyRef).onDestroy(() => clearInterval(id));
  return now;
}
