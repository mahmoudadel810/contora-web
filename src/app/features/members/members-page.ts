import { Component, computed, inject, OnInit, signal, type TrackByFunction } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule, type MatSelectChange } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MembersApi } from '../../core/api/admin.api';
import { SessionStore } from '../../core/auth/session.store';
import type { Invitation, Role, User, UserStatus } from '../../core/models';
import { Dialogs, type ConfirmOptions } from '../../core/ui/dialogs';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { RelativeTimePipe } from '../../core/ui/pipes';
import { PageHeader } from '../../core/ui/page-header';
import { InviteDialog, type InviteDialogData } from './invite-dialog';
import { MemberSessionsDialog, type MemberSessionsData } from './member-sessions-dialog';

export function roleChangeConfirmation(member: User, role: Role, isSelf: boolean): ConfirmOptions {
  if (role === 'admin') {
    return {
      title: 'Make admin',
      message: `Make ${member.displayName} an admin? Admins manage members, invitations and content types, purge the trash, force-release check-outs and see the whole audit log.`,
      confirmLabel: 'Make admin',
    };
  }
  return {
    title: 'Make member',
    message: isSelf
      ? 'Make yourself a member? You lose admin rights at once, including this page, and another admin must give them back.'
      : `Make ${member.displayName} a member? They lose admin rights at once.`,
    confirmLabel: 'Make member',
    danger: isSelf,
  };
}

export function suspendConfirmation(member: User): ConfirmOptions {
  return {
    title: 'Suspend member',
    message: `Suspend ${member.displayName}? They are signed out everywhere at once and cannot sign in until an admin reactivates them. Their records stay. Records they have checked out stay checked out; an admin can force-release them.`,
    confirmLabel: 'Suspend',
    danger: true,
  };
}

export function removeConfirmation(member: User): ConfirmOptions {
  return {
    title: 'Remove member',
    message: `Remove ${member.displayName}? They are signed out everywhere and can no longer sign in. Their records stay, and they can be re-invited later.`,
    confirmLabel: 'Remove',
    danger: true,
  };
}

export type MemberAction = 'sessions' | 'suspend' | 'reactivate' | 'remove' | 'reinvite';

export function memberActions(member: User, isSelf: boolean): MemberAction[] {
  if (isSelf) return [];
  switch (member.status) {
    case 'active':
      return ['sessions', 'suspend', 'remove'];
    case 'suspended':
      return ['sessions', 'reactivate', 'remove'];
    case 'removed':
      return ['reinvite'];
  }
}

const STATUS_LABELS: Record<UserStatus, string> = {
  active: 'Active',
  suspended: 'Suspended',
  removed: 'Removed',
};

export function statusLabel(status: UserStatus): string {
  return STATUS_LABELS[status] ?? status;
}

const STATUS_ORDER: Record<UserStatus, number> = { active: 0, suspended: 1, removed: 2 };

export function sortMembers(members: readonly User[]): User[] {
  return [...members].sort(
    (a, b) =>
      (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3) ||
      a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }),
  );
}

@Component({
  selector: 'app-members-page',
  imports: [
    PageHeader,
    MatTableModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    RelativeTimePipe,
    LoadState,
  ],
  template: `
    <app-page-header title="Members">
      <button mat-flat-button type="button" (click)="invite()">
        <mat-icon>person_add</mat-icon> Invite someone
      </button>
    </app-page-header>
    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="members"
      (retry)="load()"
    />
    @if (lastLink(); as link) {
      <div class="link-box" role="status">
        <p>
          Send this link to <strong>{{ link.email }}</strong
          >. It is shown only once and expires {{ link.expiresAt | relativeTime }}.
        </p>
        <code>{{ link.acceptUrl }}</code>
        <button mat-button (click)="copy(link.acceptUrl ?? '')">
          <mat-icon>content_copy</mat-icon> Copy link
        </button>
      </div>
    }
    @if (!loader.error() && members(); as list) {
      <div class="table-wrap">
        <table
          mat-table
          [dataSource]="list"
          [trackBy]="byId"
          class="full stack-table"
          aria-label="Members"
        >
          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef>Name</th>
            <td mat-cell *matCellDef="let m" class="stack-title">
              {{ m.displayName }}
              @if (m.id === session.user()?.id) {
                <span class="chip">you</span>
              }
            </td>
          </ng-container>
          <ng-container matColumnDef="email">
            <th mat-header-cell *matHeaderCellDef>Email</th>
            <td mat-cell *matCellDef="let m" data-label="Email">{{ m.email }}</td>
          </ng-container>
          <ng-container matColumnDef="role">
            <th mat-header-cell *matHeaderCellDef>Role</th>
            <td mat-cell *matCellDef="let m" data-label="Role">
              @if (m.status === 'active') {
                <mat-select
                  [value]="m.role"
                  (selectionChange)="changeRole(m, $event)"
                  class="role"
                  [aria-label]="'Role of ' + m.displayName"
                >
                  <mat-option value="admin">Admin</mat-option>
                  <mat-option value="member">Member</mat-option>
                </mat-select>
              } @else {
                {{ m.role === 'admin' ? 'Admin' : 'Member' }}
              }
            </td>
          </ng-container>
          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Status</th>
            <td mat-cell *matCellDef="let m" data-label="Status">
              <span
                class="chip"
                [class.ok]="m.status === 'active'"
                [class.warn]="m.status === 'suspended'"
                >{{ status(m.status) }}</span
              >
            </td>
          </ng-container>
          <ng-container matColumnDef="lastSignIn">
            <th mat-header-cell *matHeaderCellDef>Last sign-in</th>
            <td mat-cell *matCellDef="let m" data-label="Last sign-in">
              @if (m.lastSignInAt) {
                {{ m.lastSignInAt | relativeTime }}
              } @else if (m.lastSignInAt === null) {
                Never
              }
            </td>
          </ng-container>
          <ng-container matColumnDef="joined">
            <th mat-header-cell *matHeaderCellDef>Joined</th>
            <td mat-cell *matCellDef="let m" data-label="Joined">
              {{ m.createdAt | relativeTime }}
            </td>
          </ng-container>
          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef>
              <span class="cdk-visually-hidden">Actions</span>
            </th>
            <td mat-cell *matCellDef="let m" class="stack-actions">
              @if (actions(m); as items) {
                @if (items.length > 0) {
                  <button
                    mat-icon-button
                    [matMenuTriggerFor]="rowMenu"
                    [disabled]="busy()"
                    [attr.aria-label]="'Actions for ' + m.displayName"
                  >
                    <mat-icon>more_vert</mat-icon>
                  </button>
                  <mat-menu #rowMenu="matMenu">
                    @for (action of items; track action) {
                      @switch (action) {
                        @case ('sessions') {
                          <button mat-menu-item (click)="sessions(m)">
                            <mat-icon>devices</mat-icon> Sessions
                          </button>
                        }
                        @case ('suspend') {
                          <button mat-menu-item (click)="suspend(m)">
                            <mat-icon>block</mat-icon> Suspend
                          </button>
                        }
                        @case ('reactivate') {
                          <button mat-menu-item (click)="reactivate(m)">
                            <mat-icon>how_to_reg</mat-icon> Reactivate
                          </button>
                        }
                        @case ('remove') {
                          <button mat-menu-item (click)="remove(m)">
                            <mat-icon>person_remove</mat-icon> Remove
                          </button>
                        }
                        @case ('reinvite') {
                          <button mat-menu-item (click)="reinvite(m)">
                            <mat-icon>forward_to_inbox</mat-icon> Re-invite
                          </button>
                        }
                      }
                    }
                  </mat-menu>
                }
              }
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="memberColumns()"></tr>
          <tr mat-row *matRowDef="let row; columns: memberColumns()"></tr>
        </table>
      </div>
    }

    <h2>Invitations</h2>
    @if (!loader.error() && invitations(); as invites) {
      @if (invites.length === 0) {
        <p class="empty">No invitations yet.</p>
      } @else {
        <div class="table-wrap">
          <table
            mat-table
            [dataSource]="invites"
            [trackBy]="byId"
            class="full stack-table"
            aria-label="Invitations"
          >
            <ng-container matColumnDef="email">
              <th mat-header-cell *matHeaderCellDef>Email</th>
              <td mat-cell *matCellDef="let i" class="stack-title">{{ i.email }}</td>
            </ng-container>
            <ng-container matColumnDef="role">
              <th mat-header-cell *matHeaderCellDef>Role</th>
              <td mat-cell *matCellDef="let i" data-label="Role">{{ i.role }}</td>
            </ng-container>
            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>Status</th>
              <td mat-cell *matCellDef="let i" data-label="Status">
                <span
                  class="chip"
                  [class.ok]="i.status === 'accepted'"
                  [class.warn]="i.status === 'expired' || i.status === 'revoked'"
                  >{{ i.status }}</span
                >
              </td>
            </ng-container>
            <ng-container matColumnDef="invitedBy">
              <th mat-header-cell *matHeaderCellDef>Invited by</th>
              <td mat-cell *matCellDef="let i" data-label="Invited by">
                {{ i.invitedBy.displayName }} · {{ i.createdAt | relativeTime }}
              </td>
            </ng-container>
            <ng-container matColumnDef="actions">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cdk-visually-hidden">Actions</span>
              </th>
              <td mat-cell *matCellDef="let i" class="stack-actions">
                @if (i.status === 'pending') {
                  <button
                    mat-icon-button
                    (click)="revoke(i)"
                    matTooltip="Revoke"
                    [attr.aria-label]="'Revoke the invitation for ' + i.email"
                  >
                    <mat-icon>block</mat-icon>
                  </button>
                }
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="invitationColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: invitationColumns"></tr>
          </table>
        </div>
      }
    }
  `,
  styles: `
    .role {
      width: 120px;
    }
    .link-box {
      padding: 12px 16px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container);
      margin-bottom: 16px;
    }
    .link-box code {
      display: block;
      word-break: break-all;
      margin: 8px 0;
    }
  `,
})
export class MembersPage implements OnInit {
  protected readonly session = inject(SessionStore);
  private readonly api = inject(MembersApi);
  private readonly router = inject(Router);
  private readonly dialogs = inject(Dialogs);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotifyService);
  protected readonly loader = new Loader();
  protected readonly members = signal<User[] | null>(null);
  protected readonly invitations = signal<Invitation[] | null>(null);
  protected readonly lastLink = signal<Invitation | null>(null);
  protected readonly busy = signal(false);
  protected readonly memberColumns = computed(() =>
    this.session.isAdmin()
      ? ['name', 'email', 'role', 'status', 'lastSignIn', 'joined', 'actions']
      : ['name', 'email', 'role', 'status', 'joined', 'actions'],
  );
  protected readonly invitationColumns = ['email', 'role', 'status', 'invitedBy', 'actions'];
  protected readonly status = statusLabel;
  protected readonly byId: TrackByFunction<{ id: string }> = (_, item) => item.id;

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected actions(member: User): MemberAction[] {
    return memberActions(member, member.id === this.session.user()?.id);
  }

  protected async changeRole(member: User, change: MatSelectChange<Role>): Promise<void> {
    const role = change.value;
    if (role === member.role) return;
    const isSelf = member.id === this.session.user()?.id;
    const confirmed = await this.dialogs.confirm(roleChangeConfirmation(member, role, isSelf));
    if (!confirmed) {
      change.source.value = member.role;
      return;
    }
    let changed: User;
    try {
      changed = await this.api.changeRole(member.id, role);
      this.notify.success(
        `${member.displayName} is now ${role === 'admin' ? 'an admin' : 'a member'}`,
      );
    } catch (error) {
      change.source.value = member.role;
      this.notify.error(error);
      await this.load();
      return;
    }
    if (changed.id === this.session.user()?.id) this.session.applyWrite(changed);
    if (isSelf && !this.session.isAdmin()) {
      await this.router.navigateByUrl('/');
      return;
    }
    await this.load();
  }

  protected sessions(member: User): void {
    this.dialog.open<MemberSessionsDialog, MemberSessionsData>(MemberSessionsDialog, {
      data: { member },
      width: '560px',
      maxWidth: '95vw',
    });
  }

  protected async suspend(member: User): Promise<void> {
    if (!(await this.dialogs.confirm(suspendConfirmation(member)))) return;
    await this.write(
      () => this.api.suspend(member.id),
      `${member.displayName} is suspended and signed out everywhere`,
    );
  }

  protected async reactivate(member: User): Promise<void> {
    await this.write(
      () => this.api.reactivate(member.id),
      `${member.displayName} is active again and can sign in`,
    );
  }

  protected async remove(member: User): Promise<void> {
    if (!(await this.dialogs.confirm(removeConfirmation(member)))) return;
    await this.write(() => this.api.remove(member.id), 'Member removed');
  }

  protected async invite(): Promise<void> {
    await this.openInvite({});
  }

  protected async reinvite(member: User): Promise<void> {
    await this.openInvite({
      email: member.email,
      role: member.role,
      rejoining: member.displayName,
    });
  }

  protected async copy(link: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      this.notify.success('Link copied');
    } catch {
      this.notify.success('Select the link and copy it manually');
    }
  }

  protected async revoke(invitation: Invitation): Promise<void> {
    try {
      await this.api.revoke(invitation.id);
      this.notify.success('Invitation revoked');
      if (this.lastLink()?.id === invitation.id) this.lastLink.set(null);
    } catch (error) {
      this.notify.error(error);
    }
    await this.load();
  }

  protected async load(): Promise<void> {
    await this.loader.run(
      () => Promise.all([this.api.list(), this.api.invitations()]),
      ([members, invitations]) => {
        this.members.set(sortMembers(members));
        this.invitations.set(invitations);
      },
    );
  }

  private async openInvite(data: InviteDialogData): Promise<void> {
    const ref = this.dialog.open<InviteDialog, InviteDialogData, Invitation | undefined>(
      InviteDialog,
      { data, width: '480px', maxWidth: '95vw' },
    );
    const invitation = await firstValueFrom(ref.afterClosed());
    if (!invitation) return;
    this.lastLink.set(invitation);
    await this.load();
  }

  private async write(change: () => Promise<unknown>, success: string): Promise<void> {
    this.busy.set(true);
    try {
      await change();
      this.notify.success(success);
    } catch (error) {
      this.notify.error(error);
    } finally {
      this.busy.set(false);
    }
    await this.load();
  }
}
