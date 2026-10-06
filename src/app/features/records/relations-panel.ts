import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api-error';
import { RelationsApi } from '../../core/api/relations.api';
import type { RelationView } from '../../core/models';
import { RELATION_OPTIONS } from '../../core/relation-kinds';
import { NotifyService } from '../../core/ui/notify.service';
import { RelationDialogs } from './relation-dialog';

export interface RelationGroup {
  label: string;
  items: RelationView[];
}

const LABEL_ORDER = RELATION_OPTIONS.map((option) => option.label);

export function groupRelations(items: readonly RelationView[]): RelationGroup[] {
  const groups = new Map<string, RelationView[]>();
  for (const item of items) {
    const group = groups.get(item.label);
    if (group) group.push(item);
    else groups.set(item.label, [item]);
  }
  const rank = (label: string) => {
    const index = LABEL_ORDER.indexOf(label);
    return index === -1 ? LABEL_ORDER.length : index;
  };
  return [...groups.entries()]
    .map(([label, groupItems]) => ({ label, items: groupItems }))
    .sort((a, b) => rank(a.label) - rank(b.label) || a.label.localeCompare(b.label));
}

export function describeOther(relation: RelationView): string {
  const path = relation.other.folderPath.map((crumb) => crumb.name).join(' / ');
  return [relation.other.contentTypeName, path].filter((part) => !!part).join(' · ');
}
@Component({
  selector: 'app-relations-panel',
  imports: [MatCardModule, MatButtonModule, MatIconModule, RouterLink],
  template: `
    <mat-card appearance="outlined" class="relations">
      <mat-card-header>
        <mat-card-title>
          <h2>Related records{{ state() === 'ready' ? ' (' + total() + ')' : '' }}</h2>
        </mat-card-title>
        @if (state() === 'ready') {
          <span class="spacer"></span>
          <button mat-stroked-button (click)="add()" [disabled]="busy()">
            <mat-icon>add_link</mat-icon> Add relation
          </button>
        }
      </mat-card-header>
      <mat-card-content>
        @switch (state()) {
          @case ('loading') {
            <p class="muted">Loading related records…</p>
          }
          @case ('error') {
            <div class="row" role="alert">
              <span>Could not load related records: {{ failure() }}</span>
              <button mat-button (click)="reload()"><mat-icon>refresh</mat-icon> Retry</button>
            </div>
          }
          @default {
            @if (total() === 0) {
              <p class="muted">No related records yet.</p>
            } @else {
              @for (group of groups(); track group.label) {
                <h3>{{ group.label }}</h3>
                <ul class="entries" [attr.aria-label]="group.label">
                  @for (relation of group.items; track relation.id) {
                    <li>
                      <div class="entry">
                        <a [routerLink]="['/records', relation.other.id]">{{
                          relation.other.name
                        }}</a>
                        <span class="muted">{{ describeOther(relation) }}</span>
                      </div>
                      <button
                        mat-icon-button
                        (click)="remove(relation)"
                        [disabled]="busy()"
                        [attr.aria-label]="'Remove relation to ' + relation.other.name"
                      >
                        <mat-icon>link_off</mat-icon>
                      </button>
                    </li>
                  }
                </ul>
              }
              @if (total() > items().length) {
                <p class="muted">Showing the {{ items().length }} newest of {{ total() }}.</p>
              }
            }
          }
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    .relations {
      margin: 16px 0;
    }
    mat-card-header {
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    h2 {
      margin: 0;
    }
    h3 {
      margin: 12px 0 4px;
      font-size: 15px;
    }
    .entries {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 4px;
    }
    .entries li {
      display: flex;
      align-items: center;
      gap: 8px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      padding: 2px 4px 2px 12px;
    }
    .entry {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      column-gap: 8px;
      overflow-wrap: anywhere;
    }
  `,
})
export class RelationsPanel {
  readonly recordId = input.required<string>();
  private readonly relations = inject(RelationsApi);
  private readonly dialogs = inject(RelationDialogs);
  private readonly notify = inject(NotifyService);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly items = signal<RelationView[]>([]);
  protected readonly total = signal(0);
  protected readonly groups = computed<RelationGroup[]>(() => groupRelations(this.items()));
  protected readonly failure = signal('');
  protected readonly busy = signal(false);
  protected readonly describeOther = describeOther;

  constructor() {
    effect(() => {
      const id = this.recordId();
      this.show([], 0);
      this.state.set('loading');
      void this.load(id);
    });
  }

  protected reload(): Promise<void> {
    this.state.set('loading');
    return this.load(this.recordId());
  }

  protected async add(): Promise<void> {
    const id = this.recordId();
    this.busy.set(true);
    try {
      const created = await this.dialogs.open({ recordId: id });
      if (!created || id !== this.recordId()) return;
      this.notify.success(`Relation to "${created.otherName}" added`);
      await this.load(id);
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(relation: RelationView): Promise<void> {
    const id = this.recordId();
    this.busy.set(true);
    try {
      await this.relations.remove(id, relation.id);
      if (id !== this.recordId()) return;
      this.notify.success('Relation removed');
      await this.load(id);
    } catch (error) {
      this.notify.error(error);
      if (id === this.recordId()) await this.load(id);
    } finally {
      this.busy.set(false);
    }
  }

  private async load(id: string): Promise<void> {
    try {
      const list = await this.relations.list(id);
      if (id !== this.recordId()) return;
      this.show(list.items, list.total);
      this.state.set('ready');
    } catch (error) {
      if (id !== this.recordId()) return;
      this.failure.set(toApiError(error).message);
      this.state.set('error');
    }
  }

  private show(items: RelationView[], total: number): void {
    this.items.set(items);
    this.total.set(total);
  }
}
