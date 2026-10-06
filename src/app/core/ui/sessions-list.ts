import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { SessionView } from '../models';
import { pluralize, relativeTime } from './pipes';

const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\/|Chromium\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/CrOS/, 'ChromeOS'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux'],
];

const PHONES = /iPhone|iPod|Android.*Mobile|Mobile Safari/;

function first(list: [RegExp, string][], text: string): string | null {
  return list.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

export function deviceLabel(userAgent: string | null | undefined): string {
  const text = userAgent?.trim() ?? '';
  if (text === '') return 'Unknown device';
  const browser = first(BROWSERS, text);
  const system = first(SYSTEMS, text);
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? 'Unknown device';
}

export function isPhone(userAgent: string | null | undefined): boolean {
  return PHONES.test(userAgent ?? '');
}

export function signOutDelay(accessTokenTtlSeconds: number): string {
  if (accessTokenTtlSeconds < 60) {
    return `within ${pluralize(Math.max(0, Math.ceil(accessTokenTtlSeconds)), 'second')}`;
  }
  return `within ${pluralize(Math.ceil(accessTokenTtlSeconds / 60), 'minute')}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function timeUntil(value: string, now: Date = new Date()): string {
  const diff = new Date(value).getTime() - now.getTime();
  if (diff <= 0) return 'expired';
  if (diff < HOUR) return `in ${Math.max(1, Math.floor(diff / MINUTE))} min`;
  if (diff < DAY) return `in ${Math.floor(diff / HOUR)} h`;
  return `in ${Math.floor(diff / DAY)} d`;
}

export function revokeLabel(session: SessionView, now: Date = new Date()): string {
  return `Sign out ${deviceLabel(session.userAgent)}, started ${relativeTime(session.startedAt, now)}`;
}

@Component({
  selector: 'app-sessions-list',
  imports: [MatButtonModule, MatIconModule],
  template: `
    @if (sessions().length === 0) {
      <p class="empty">{{ emptyText() }}</p>
    } @else {
      <ul class="sessions" [attr.aria-label]="label()">
        @for (s of sessions(); track s.id) {
          <li class="session">
            <mat-icon class="kind" aria-hidden="true">{{
              phone(s) ? 'smartphone' : 'computer'
            }}</mat-icon>
            <div class="facts">
              <div class="name">
                <strong>{{ device(s) }}</strong>
                @if (s.current) {
                  <span class="chip ok">This device</span>
                }
              </div>
              <div class="times">
                <span>Started {{ ago(s.startedAt) }}</span>
                <span>Last active {{ ago(s.lastRefreshedAt) }}</span>
                <span>Expires {{ until(s.expiresAt) }}</span>
              </div>
            </div>
            @if (!s.current) {
              <button
                mat-stroked-button
                type="button"
                class="revoke"
                [disabled]="busy()"
                [attr.aria-label]="buttonLabel(s)"
                (click)="revoke.emit(s)"
              >
                <mat-icon>logout</mat-icon> Sign out
              </button>
            }
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .sessions {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .session {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 10px 0;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .session:last-child {
      border-bottom: 0;
    }
    .kind {
      opacity: 0.7;
    }
    .facts {
      flex: 1;
      min-width: 0;
    }
    .name {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
    }
    .times {
      display: flex;
      flex-wrap: wrap;
      gap: 0 12px;
      font: var(--mat-sys-body-small);
      opacity: 0.8;
    }
    .empty {
      opacity: 0.8;
    }
  `,
})
export class SessionsList {
  readonly sessions = input.required<SessionView[]>();
  readonly label = input('Sessions');
  readonly emptyText = input('No signed-in sessions.');
  readonly busy = input(false);
  readonly revoke = output<SessionView>();

  protected device(session: SessionView): string {
    return deviceLabel(session.userAgent);
  }

  protected phone(session: SessionView): boolean {
    return isPhone(session.userAgent);
  }

  protected ago(value: string): string {
    return relativeTime(value);
  }

  protected until(value: string): string {
    return timeUntil(value);
  }

  protected buttonLabel(session: SessionView): string {
    return revokeLabel(session);
  }
}
