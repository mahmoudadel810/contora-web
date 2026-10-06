import { computed, Injectable, signal } from '@angular/core';
import type { Session, Tenant, User } from '../models';

interface SessionState {
  user: User;
  tenant: Tenant;
  accessToken: string;
}

@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly state = signal<SessionState | null>(null);
  private generationCount = 0;
  private userVersionCount = 0;

  readonly user = computed(() => this.state()?.user ?? null);
  readonly tenant = computed(() => this.state()?.tenant ?? null);
  readonly accessToken = computed(() => this.state()?.accessToken ?? null);
  readonly isSignedIn = computed(() => this.state() !== null);
  readonly isAdmin = computed(() => this.state()?.user.role === 'admin');

  get generation(): number {
    return this.generationCount;
  }

  get userVersion(): number {
    return this.userVersionCount;
  }

  start(session: Session): void {
    if (this.state()?.user.id !== session.user.id) this.generationCount++;
    this.state.set({
      user: session.user,
      tenant: session.tenant,
      accessToken: session.accessToken,
    });
  }

  setUser(user: User): void {
    const current = this.state();
    if (current?.user.id === user.id) this.state.set({ ...current, user });
  }

  applyWrite(user: User): void {
    if (this.state()?.user.id !== user.id) return;
    this.userVersionCount++;
    this.setUser(user);
  }

  clear(): void {
    this.generationCount++;
    this.state.set(null);
  }
}
