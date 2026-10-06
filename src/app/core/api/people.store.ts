import { computed, inject, Injectable, signal } from '@angular/core';
import { SessionStore } from '../auth/session.store';
import { AccessApi } from './access.api';
import type { Person } from './access.models';

@Injectable({ providedIn: 'root' })
export class PeopleStore {
  private readonly access = inject(AccessApi);
  private readonly session = inject(SessionStore);
  private readonly loaded = signal<{ owner: string; users: Person[] } | null>(null);
  private loading: { owner: string; done: Promise<void> } | null = null;

  private readonly all = computed(() => {
    const loaded = this.loaded();
    return loaded && loaded.owner === (this.session.user()?.id ?? '') ? loaded.users : [];
  });
  readonly active = computed(() => this.all());
  readonly names = computed(() => new Map(this.all().map((user) => [user.id, user.displayName])));

  load(): Promise<void> {
    const owner = this.session.user()?.id ?? '';
    if (this.loading?.owner !== owner) {
      const entry: { owner: string; done: Promise<void> } = {
        owner,
        done: this.access.people().then(
          (users) => {
            if (this.loading === entry) this.loaded.set({ owner, users });
          },
          (error: unknown) => {
            if (this.loading === entry) this.loading = null;
            throw error;
          },
        ),
      };
      this.loading = entry;
    }
    return this.loading.done;
  }
}
