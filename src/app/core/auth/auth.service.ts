import { HttpBackend, HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../api/api.service';
import type { Me, Session, User } from '../models';
import { SessionStore } from './session.store';

export const AUTH_BASE = '/api/v1/auth';

interface MeRead {
  generation: number;
  userVersion: number;
  done: Promise<Me>;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly bareHttp = new HttpClient(inject(HttpBackend));
  private refreshing: Promise<Session | null> | null = null;
  private reading: MeRead | null = null;

  async signUp(input: {
    tenantName: string;
    displayName: string;
    email: string;
    password: string;
  }): Promise<void> {
    this.session.start(await this.api.post<Session>('/auth/sign-up', input));
  }

  async signIn(input: { email: string; password: string }): Promise<void> {
    this.session.start(await this.api.post<Session>('/auth/sign-in', input));
  }

  startSession(session: Session): void {
    this.session.start(session);
  }

  refresh(): Promise<Session | null> {
    if (!this.refreshing) {
      const generation = this.session.generation;
      const signedInAs = this.session.user()?.id;
      this.refreshing = firstValueFrom(this.bareHttp.post<Session>(`${AUTH_BASE}/refresh`, {}))
        .then((session) => {
          if (this.session.generation !== generation) return null;
          if (signedInAs !== undefined && session.user.id !== signedInAs) return session;
          this.session.start(session);
          return session;
        })
        .catch(() => {
          if (this.session.generation === generation) this.session.clear();
          return null;
        })
        .finally(() => {
          this.refreshing = null;
        });
    }
    return this.refreshing;
  }

  async signOut(): Promise<void> {
    try {
      await firstValueFrom(this.bareHttp.post(`${AUTH_BASE}/sign-out`, {}));
    } finally {
      this.session.clear();
      await this.router.navigateByUrl('/sign-in');
    }
  }

  me(): Promise<Me> {
    const generation = this.session.generation;
    const userVersion = this.session.userVersion;
    if (this.reading?.generation !== generation || this.reading.userVersion !== userVersion) {
      const entry: MeRead = {
        generation,
        userVersion,
        done: this.api
          .get<Me>('/auth/me')
          .then((me) => {
            if (
              this.session.generation === generation &&
              this.session.userVersion === userVersion
            ) {
              this.session.setUser(me.user);
            }
            return me;
          })
          .finally(() => {
            if (this.reading === entry) this.reading = null;
          }),
      };
      this.reading = entry;
    }
    return this.reading.done;
  }

  async updateProfile(displayName: string): Promise<User> {
    const user = await this.api.patch<User>('/auth/me', { displayName });
    this.session.applyWrite(user);
    return user;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const session = await this.api.post<Session>('/auth/change-password', {
      currentPassword,
      newPassword,
    });
    this.session.start(session);
    this.session.applyWrite(session.user);
  }
}
