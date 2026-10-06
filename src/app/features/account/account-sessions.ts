import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { SessionsApi } from '../../core/api/sessions.api';
import type { SessionList, SessionView } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { pluralize } from '../../core/ui/pipes';
import { deviceLabel, SessionsList, signOutDelay } from '../../core/ui/sessions-list';

@Component({
  selector: 'app-account-sessions',
  imports: [MatCardModule, MatButtonModule, MatIconModule, LoadState, SessionsList],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>Your sessions</mat-card-title>
        <mat-card-subtitle>Browsers and devices signed in to your account</mat-card-subtitle>
      </mat-card-header>
      <mat-card-content>
        <app-load-state
          [loading]="loader.loading()"
          [error]="loader.error()"
          what="your sessions"
          (retry)="load()"
        />
        @if (!loader.error() && list(); as l) {
          <app-sessions-list
            [sessions]="l.items"
            label="Your sessions"
            [busy]="busy()"
            (revoke)="revoke($event)"
          />
          <p class="hint">
            Signing out a session ends it at once; a tab still open there is signed out
            {{ delay() }}.
          </p>
        }
      </mat-card-content>
      @if (others() > 0) {
        <mat-card-actions>
          <button mat-stroked-button type="button" [disabled]="busy()" (click)="revokeOthers()">
            <mat-icon>logout</mat-icon> Sign out other sessions
          </button>
        </mat-card-actions>
      }
    </mat-card>
  `,
  styles: `
    .hint {
      font: var(--mat-sys-body-small);
      opacity: 0.8;
      margin: 8px 0 0;
    }
  `,
})
export class AccountSessions implements OnInit {
  private readonly api = inject(SessionsApi);
  private readonly dialogs = inject(Dialogs);
  private readonly notify = inject(NotifyService);
  protected readonly loader = new Loader();
  protected readonly list = signal<SessionList | null>(null);
  protected readonly busy = signal(false);
  protected readonly others = computed(
    () => this.list()?.items.filter((s) => !s.current).length ?? 0,
  );
  protected readonly delay = computed(() => signOutDelay(this.list()?.accessTokenTtlSeconds ?? 0));

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    await this.loader.run(
      () => this.api.listOwn(),
      (list) => this.list.set(list),
    );
  }

  protected async revoke(session: SessionView): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.revokeOwn(session.id);
      this.notify.success(
        `${deviceLabel(session.userAgent)} is signed out. A tab open there stops working ${this.delay()}.`,
      );
    } catch (error) {
      this.notify.error(error);
    } finally {
      this.busy.set(false);
    }
    await this.load();
  }

  protected async revokeOthers(): Promise<void> {
    const confirmed = await this.dialogs.confirm({
      title: 'Sign out other sessions',
      message: `Sign out ${pluralize(this.others(), 'other session')}? This browser stays signed in. They are signed out ${this.delay()}.`,
      confirmLabel: 'Sign out others',
    });
    if (!confirmed) return;
    this.busy.set(true);
    try {
      const { revoked } = await this.api.revokeOthers();
      this.notify.success(
        `${pluralize(revoked, 'session')} signed out. They stop working ${this.delay()}.`,
      );
    } catch (error) {
      this.notify.error(error);
    } finally {
      this.busy.set(false);
    }
    await this.load();
  }
}
