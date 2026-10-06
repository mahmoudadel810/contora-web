import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { SessionsApi } from '../../core/api/sessions.api';
import type { SessionList, SessionView, User } from '../../core/models';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { pluralize } from '../../core/ui/pipes';
import { deviceLabel, SessionsList, signOutDelay } from '../../core/ui/sessions-list';

export interface MemberSessionsData {
  member: Pick<User, 'id' | 'displayName'>;
}

@Component({
  selector: 'app-member-sessions-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, LoadState, SessionsList],
  template: `
    <h2 mat-dialog-title>Sessions of {{ data.member.displayName }}</h2>
    <mat-dialog-content>
      <app-load-state
        [loading]="loader.loading()"
        [error]="loader.error()"
        what="the sessions"
        (retry)="load()"
      />
      @if (!loader.error() && list(); as l) {
        <app-sessions-list
          [sessions]="l.items"
          [label]="'Sessions of ' + data.member.displayName"
          [emptyText]="data.member.displayName + ' is not signed in anywhere.'"
          [busy]="busy()"
          (revoke)="revoke($event)"
        />
        <p class="hint">
          Signing out one session ends it at once; a tab still open there is signed out
          {{ delay() }}. Signing out everywhere takes effect immediately.
        </p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Close</button>
      @if (count() > 0) {
        <button
          mat-flat-button
          type="button"
          class="danger"
          [disabled]="busy()"
          (click)="revokeAll()"
        >
          <mat-icon>logout</mat-icon> Sign out everywhere
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .hint {
      font: var(--mat-sys-body-small);
      opacity: 0.8;
      margin: 8px 0 0;
    }
  `,
})
export class MemberSessionsDialog implements OnInit {
  protected readonly data = inject<MemberSessionsData>(MAT_DIALOG_DATA);
  private readonly api = inject(SessionsApi);
  private readonly notify = inject(NotifyService);
  protected readonly loader = new Loader();
  protected readonly list = signal<SessionList | null>(null);
  protected readonly busy = signal(false);
  protected readonly count = computed(() => this.list()?.items.length ?? 0);
  protected readonly delay = computed(() => signOutDelay(this.list()?.accessTokenTtlSeconds ?? 0));

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    await this.loader.run(
      () => this.api.listFor(this.data.member.id),
      (list) => this.list.set(list),
    );
  }

  protected async revoke(session: SessionView): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.revokeFor(this.data.member.id, session.id);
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

  protected async revokeAll(): Promise<void> {
    this.busy.set(true);
    try {
      const { revoked } = await this.api.revokeAllFor(this.data.member.id);
      this.notify.success(
        `${this.data.member.displayName} is signed out everywhere (${pluralize(revoked, 'session')}).`,
      );
    } catch (error) {
      this.notify.error(error);
    } finally {
      this.busy.set(false);
    }
    await this.load();
  }
}
