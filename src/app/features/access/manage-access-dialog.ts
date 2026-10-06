import {
  afterNextRender,
  Component,
  computed,
  inject,
  Injectable,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelect, MatSelectModule, type MatSelectChange } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MembersApi } from '../../core/api/admin.api';
import { AccessApi } from '../../core/api/access.api';
import {
  GRANT_LEVEL_LABELS,
  GRANT_LEVELS,
  type GrantLevel,
  type GrantTargetType,
  type GrantView,
  type RevokeGrantResult,
  type TargetGrants,
} from '../../core/api/access.models';
import { toApiError } from '../../core/api/api-error';
import type { User } from '../../core/models';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { pluralize } from '../../core/ui/pipes';

export interface ManageAccessData {
  targetType: GrantTargetType;
  targetId: string;
  name: string;
}

export interface MemberOption {
  id: string;
  label: string;
  disabled: boolean;
}

export function memberOptions(users: User[], direct: GrantView[]): MemberOption[] {
  const granted = new Set(direct.map((grant) => grant.userId));
  return users
    .filter((u) => u.role === 'member' && u.status !== 'removed' && !granted.has(u.id))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .map((u) => ({
      id: u.id,
      label: `${u.displayName} (${u.email})${u.status === 'suspended' ? ' — suspended' : ''}`,
      disabled: u.status === 'suspended',
    }));
}

function nameOf(grant: GrantView): string {
  return grant.userName ?? 'Removed user';
}

const MEMBER_CHANGES = new Set(['GRANTEE_IS_ADMIN', 'GRANTEE_SUSPENDED', 'NOT_FOUND']);

@Component({
  selector: 'app-manage-access-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatSelectModule,
    RouterLink,
    LoadState,
  ],
  template: `
    <h2 mat-dialog-title>Manage access to {{ title() }}</h2>
    <mat-dialog-content>
      <app-load-state
        [loading]="loader.loading()"
        [error]="loader.error()"
        what="who has access"
        (retry)="load()"
      />
      @if (held(); as h) {
        <div class="ct-banner warn" role="status">
          <mat-icon aria-hidden="true">lock_clock</mat-icon>
          <div>
            {{ checkoutsHeld(h.items.length) }}:
            @for (item of h.items; track item.id; let last = $last) {
              <a [routerLink]="['/records', item.id]" mat-dialog-close>{{ item.name }}</a
              >{{ last ? '.' : ', ' }}
            }
            {{ h.name }} can no longer check them in; open each record and use Force release.
          </div>
        </div>
      }
      @if (!loader.error() && grants(); as g) {
        <h3>People with access</h3>
        @if (g.direct.length === 0) {
          <p class="muted">No one has been given access here directly.</p>
        } @else {
          <ul class="grants" aria-label="People with access">
            @for (grant of g.direct; track grant.id) {
              <li>
                <span class="who">{{ nameOf(grant) }}</span>
                <mat-select
                  class="level-select"
                  [value]="grant.level"
                  [disabled]="busy()"
                  [aria-label]="'Access level for ' + nameOf(grant)"
                  (selectionChange)="changeLevel(grant, $event)"
                >
                  @for (level of levels; track level) {
                    <mat-option [value]="level">{{ labels[level] }}</mat-option>
                  }
                </mat-select>
                <button
                  mat-button
                  type="button"
                  [disabled]="busy()"
                  [attr.aria-label]="'Remove access for ' + nameOf(grant)"
                  (click)="remove(grant)"
                >
                  Remove
                </button>
              </li>
            }
          </ul>
        }

        @if (g.inherited.length > 0) {
          <h3>Inherited from folders above</h3>
          <ul class="grants inherited" aria-label="Inherited access">
            @for (grant of g.inherited; track grant.id) {
              <li>
                <span class="who">{{ nameOf(grant) }}</span>
                <span class="level">{{ labels[grant.level] }}</span>
                <span class="muted from">from {{ grant.from.name }}</span>
              </li>
            }
          </ul>
        }

        <h3>Give access</h3>
        <div class="add">
          <mat-form-field class="member" subscriptSizing="dynamic">
            <mat-label>Member</mat-label>
            <mat-select
              #memberPicker
              [value]="newMember()"
              [disabled]="busy()"
              (valueChange)="newMember.set($event)"
            >
              @for (option of options(); track option.id) {
                <mat-option [value]="option.id" [disabled]="option.disabled">{{
                  option.label
                }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field class="new-level" subscriptSizing="dynamic">
            <mat-label>Access level</mat-label>
            <mat-select
              [value]="newLevel()"
              [disabled]="busy()"
              (valueChange)="newLevel.set($event)"
            >
              @for (level of levels; track level) {
                <mat-option [value]="level">{{ labels[level] }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <button
            mat-flat-button
            type="button"
            [disabled]="busy() || !newMember()"
            (click)="give()"
          >
            Give access
          </button>
        </div>
        @if (options().length === 0) {
          <p class="muted">Every member already has access here, or there are no members yet.</p>
        }
        <p class="muted">
          View: open, download and comment. Edit: also upload, change, check out, move and trash.
          Admins can always see and change everything.
        </p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content {
      min-width: min(520px, 80vw);
    }
    h3 {
      font: var(--ct-font-body-strong);
      margin: var(--ct-space-4) 0 var(--ct-space-2);
    }
    .grants {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .grants li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ct-space-2) var(--ct-space-3);
      padding-block: var(--ct-space-2);
      border-bottom: 1px solid var(--ct-color-border);
    }
    .who {
      flex: 1 1 140px;
      min-width: 0;
      overflow-wrap: anywhere;
      font: var(--ct-font-body);
      color: var(--ct-color-text);
    }
    .level-select {
      width: 96px;
    }
    .level {
      font: var(--ct-font-meta);
      padding: 2px var(--ct-space-2);
      border-radius: var(--ct-radius-pill);
      background: var(--ct-color-surface-container-high);
      color: var(--ct-color-text-secondary);
    }
    .from {
      font: var(--ct-font-meta);
    }
    .add {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ct-space-2) var(--ct-space-3);
    }
    .member {
      flex: 1 1 220px;
      min-width: 0;
    }
    .new-level {
      flex: 0 1 140px;
    }
    .muted {
      color: var(--ct-color-text-secondary);
      font: var(--ct-font-meta);
      margin: var(--ct-space-2) 0 0;
    }
    .ct-banner.warn {
      margin-bottom: var(--ct-space-3);
      background: var(--ct-color-warning-soft);
      border-color: var(--ct-color-warning-border);
    }
    .ct-banner.warn > .mat-icon {
      color: var(--ct-color-warning);
    }
    .ct-banner a {
      color: var(--ct-color-primary-text);
    }
  `,
})
export class ManageAccessDialog implements OnInit {
  protected readonly data = inject<ManageAccessData>(MAT_DIALOG_DATA);
  private readonly access = inject(AccessApi);
  private readonly members = inject(MembersApi);
  private readonly notify = inject(NotifyService);
  protected readonly loader = new Loader();
  protected readonly grants = signal<TargetGrants | null>(null);
  private readonly users = signal<User[]>([]);
  private membersStale = false;
  private readonly injector = inject(Injector);
  private readonly memberPicker = viewChild('memberPicker', { read: MatSelect });
  protected readonly busy = signal(false);
  protected readonly newMember = signal<string | null>(null);
  protected readonly newLevel = signal<GrantLevel>('view');
  protected readonly held = signal<{
    name: string;
    items: RevokeGrantResult['heldCheckouts'];
  } | null>(null);
  readonly changed = signal(false);
  protected readonly title = computed(() => this.grants()?.target.name ?? this.data.name);
  protected readonly options = computed(() =>
    memberOptions(this.users(), this.grants()?.direct ?? []),
  );
  protected readonly levels = GRANT_LEVELS;
  protected readonly labels = GRANT_LEVEL_LABELS;
  protected readonly nameOf = nameOf;

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.membersStale = true;
    await this.refresh();
  }

  private async refresh(): Promise<void> {
    const withMembers = this.membersStale;
    await this.loader.run(
      () =>
        Promise.all([
          this.access.forTarget(this.data.targetType, this.data.targetId),
          withMembers ? this.members.list() : Promise.resolve(null),
        ]),
      ([grants, users]) => {
        this.grants.set(grants);
        if (users) {
          this.users.set(users);
          this.membersStale = false;
        }
        this.dropUnavailableMember();
      },
    );
  }

  private dropUnavailableMember(): void {
    const picked = this.newMember();
    if (picked && !this.options().some((o) => o.id === picked && !o.disabled)) {
      this.newMember.set(null);
    }
  }

  protected checkoutsHeld(count: number): string {
    return `${pluralize(count, 'check-out')} still held`;
  }

  protected async changeLevel(
    grant: GrantView,
    change: MatSelectChange<GrantLevel>,
  ): Promise<void> {
    const ok = await this.put(grant.userId, nameOf(grant), change.value);
    if (!ok) {
      change.source.value =
        this.grants()?.direct.find((g) => g.id === grant.id)?.level ?? grant.level;
    }
  }

  protected async give(): Promise<void> {
    const userId = this.newMember();
    if (!userId) return;
    const name = this.users().find((u) => u.id === userId)?.displayName ?? 'The member';
    if (await this.put(userId, name, this.newLevel())) {
      this.newMember.set(null);
      this.newLevel.set('view');
    }
  }

  protected async remove(grant: GrantView): Promise<void> {
    const removed = await this.act(async () => {
      const { heldCheckouts } = await this.access.revoke(grant.id);
      this.held.set(
        heldCheckouts.length > 0 ? { name: nameOf(grant), items: heldCheckouts } : null,
      );
      this.notify.success(`Removed ${nameOf(grant)}'s access to ${this.title()}`);
    });
    if (removed) {
      afterNextRender(() => this.memberPicker()?.focus(), { injector: this.injector });
    }
  }

  private put(userId: string, name: string, level: GrantLevel): Promise<boolean> {
    return this.act(async () => {
      await this.access.put({
        userId,
        targetType: this.data.targetType,
        targetId: this.data.targetId,
        level,
      });
      this.held.set(null);
      this.notify.success(`${name} can now ${level} ${this.title()}`);
    });
  }

  private async act(change: () => Promise<void>): Promise<boolean> {
    this.busy.set(true);
    let ok = false;
    try {
      await change();
      this.changed.set(true);
      ok = true;
    } catch (error) {
      this.notify.error(error);
      if (MEMBER_CHANGES.has(toApiError(error).code)) this.membersStale = true;
    }
    try {
      await this.refresh();
    } finally {
      this.busy.set(false);
    }
    return ok;
  }
}

@Injectable({ providedIn: 'root' })
export class ManageAccess {
  private readonly dialog = inject(MatDialog);

  async open(data: ManageAccessData): Promise<boolean> {
    const ref = this.dialog.open<ManageAccessDialog, ManageAccessData, void>(ManageAccessDialog, {
      data,
      width: '600px',
    });
    const instance = ref.componentInstance;
    await firstValueFrom(ref.afterClosed());
    return instance.changed();
  }
}
