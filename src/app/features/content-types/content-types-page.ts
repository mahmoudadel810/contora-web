import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { SessionStore } from '../../core/auth/session.store';
import type { ContentType, ContentTypeStatus } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { EmptyState } from '../../core/ui/empty-state';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { PluralPipe, RelativeTimePipe } from '../../core/ui/pipes';
import { PageHeader } from '../../core/ui/page-header';
import { typeTone } from './type-tone';

@Component({
  selector: 'app-content-types-page',
  imports: [
    PageHeader,
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatMenuModule,
    RouterLink,
    PluralPipe,
    RelativeTimePipe,
    LoadState,
    EmptyState,
  ],
  template: `
    <app-page-header title="Content types">
      <mat-button-toggle-group
        [(ngModel)]="status"
        (change)="changeStatus()"
        aria-label="Status filter"
      >
        <mat-button-toggle value="active">Active</mat-button-toggle>
        <mat-button-toggle value="archived">Archived</mat-button-toggle>
        <mat-button-toggle value="all">All</mat-button-toggle>
      </mat-button-toggle-group>
      @if (session.isAdmin()) {
        <a mat-flat-button routerLink="/content-types/new"
          ><mat-icon>add</mat-icon> New content type</a
        >
      }
    </app-page-header>
    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="content types"
      (retry)="load()"
    />
    @if (!loader.error() && types(); as list) {
      @if (list.length === 0) {
        <app-empty-state
          icon="schema"
          [heading]="emptyHeading()"
          [message]="
            session.isAdmin()
              ? 'A content type defines the metadata fields of its records.'
              : 'A content type defines the metadata fields of its records; admins create them.'
          "
        >
          @if (session.isAdmin() && status !== 'archived') {
            <a mat-flat-button routerLink="/content-types/new"
              ><mat-icon>add</mat-icon> New content type</a
            >
          }
        </app-empty-state>
      } @else {
        <ul class="type-grid" role="list" aria-label="Content types">
          @for (t of list; track t.id) {
            <li class="type-card">
              <span
                class="type-tile"
                aria-hidden="true"
                [style.background-color]="'var(--ct-file-' + tone(t) + '-bg)'"
                [style.color]="'var(--ct-file-' + tone(t) + '-fg)'"
                ><mat-icon>dynamic_form</mat-icon></span
              >
              <div class="type-body">
                <h2 class="type-name">
                  <a class="type-link" [routerLink]="['/content-types', t.id]">{{ t.name }}</a>
                </h2>
                <p class="type-description" [class.none]="!t.description">
                  {{ t.description || 'No description' }}
                </p>
                <p class="type-facts">
                  <span>{{ t.fields.length | plural: 'field' }}</span>
                  <span aria-hidden="true">·</span>
                  <span>Schema v{{ t.schemaVersion }}</span>
                  <span aria-hidden="true">·</span>
                  <span>Updated {{ t.updatedAt | relativeTime }}</span>
                </p>
              </div>
              <div class="type-side">
                <span class="status-chip" [class.archived]="t.status === 'archived'">
                  <mat-icon aria-hidden="true">{{
                    t.status === 'archived' ? 'inventory_2' : 'check_circle'
                  }}</mat-icon>
                  {{ t.status === 'archived' ? 'Archived' : 'Active' }}
                </span>
                @if (session.isAdmin()) {
                  <button
                    mat-icon-button
                    class="type-menu"
                    [matMenuTriggerFor]="menu"
                    [attr.aria-label]="'Actions for ' + t.name"
                  >
                    <mat-icon>more_vert</mat-icon>
                  </button>
                  <mat-menu #menu="matMenu">
                    <a mat-menu-item [routerLink]="['/content-types', t.id]"
                      ><mat-icon>edit</mat-icon> Edit</a
                    >
                    <button mat-menu-item (click)="toggleArchive(t)">
                      <mat-icon>{{ t.status === 'archived' ? 'unarchive' : 'archive' }}</mat-icon>
                      {{ t.status === 'archived' ? 'Unarchive' : 'Archive' }}
                    </button>
                    <button mat-menu-item (click)="remove(t)">
                      <mat-icon>delete</mat-icon> Delete
                    </button>
                  </mat-menu>
                }
              </div>
            </li>
          }
        </ul>
      }
    }
  `,
  styles: `
    .type-grid {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
      gap: var(--ct-space-4);
    }
    .type-card {
      position: relative;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--ct-space-3);
      align-items: start;
      padding: var(--ct-space-4);
      background: var(--ct-color-surface);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      transition:
        box-shadow var(--ct-motion-fast) var(--ct-ease),
        border-color var(--ct-motion-fast) var(--ct-ease);
    }
    .type-card:hover {
      box-shadow: var(--ct-elevation-2);
    }
    .type-card:focus-within {
      border-color: var(--ct-color-primary);
    }
    .type-tile {
      display: grid;
      place-items: center;
      inline-size: 40px;
      block-size: 40px;
      border-radius: var(--ct-radius-md);
    }
    .type-tile .mat-icon {
      font-variation-settings: 'FILL' 1;
    }
    .type-body {
      min-inline-size: 0;
    }
    .type-name {
      margin: 0;
      font: var(--ct-font-section);
    }
    .type-link {
      color: var(--ct-color-text);
      text-decoration: none;
      overflow-wrap: anywhere;
    }
    .type-link:hover {
      text-decoration: underline;
    }
    .type-link::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
    }
    .type-description {
      margin: var(--ct-space-1) 0 0;
      font: var(--ct-font-body);
      color: var(--ct-color-text-secondary);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .type-description.none {
      font-style: italic;
    }
    .type-facts {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--ct-space-1);
      margin: var(--ct-space-2) 0 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
      font-variant-numeric: tabular-nums;
    }
    .type-side {
      display: flex;
      align-items: center;
      gap: var(--ct-space-1);
    }
    .type-menu {
      position: relative;
      z-index: 1;
    }
    .status-chip {
      display: inline-flex;
      align-items: center;
      gap: var(--ct-space-1);
      padding-block: var(--ct-space-1);
      padding-inline: var(--ct-space-2);
      border-radius: var(--ct-radius-sm);
      font: var(--ct-font-meta);
      background: var(--ct-color-success-soft);
      color: var(--ct-color-success);
      white-space: nowrap;
    }
    .status-chip .mat-icon {
      inline-size: 16px;
      block-size: 16px;
      font-size: 16px;
    }
    .status-chip.archived {
      background: var(--ct-color-surface-sunken);
      color: var(--ct-color-text-secondary);
    }
  `,
})
export class ContentTypesPage implements OnInit {
  protected readonly session = inject(SessionStore);
  private readonly api = inject(ContentTypesApi);
  private readonly dialogs = inject(Dialogs);
  private readonly notify = inject(NotifyService);
  protected readonly loader = new Loader();
  protected readonly types = signal<ContentType[] | null>(null);
  protected status: ContentTypeStatus | 'all' = 'active';

  protected tone(type: ContentType): string {
    return typeTone(type.id);
  }

  protected emptyHeading(): string {
    if (this.status === 'active') return 'No active content types';
    if (this.status === 'archived') return 'No archived content types';
    return 'No content types yet';
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected changeStatus(): Promise<void> {
    this.types.set(null);
    return this.load();
  }

  protected async load(): Promise<void> {
    const status = this.status;
    await this.loader.run(
      () => this.api.list(status),
      (types) => this.types.set(types),
    );
  }

  protected toggleArchive(type: ContentType): Promise<void> {
    const archive = type.status !== 'archived';
    return this.run(
      () => this.api.setArchived(type.id, archive),
      archive ? 'Content type archived' : 'Content type unarchived',
    );
  }

  protected async remove(type: ContentType): Promise<void> {
    const confirmed = await this.dialogs.confirm({
      title: 'Delete content type',
      message: `Delete "${type.name}"? This only works while no record uses it; otherwise archive it.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!confirmed) return;
    await this.run(() => this.api.remove(type.id), 'Content type deleted');
  }

  private async run(change: () => Promise<unknown>, success: string): Promise<void> {
    try {
      await change();
      this.notify.success(success);
    } catch (error) {
      this.notify.error(error);
    }
    await this.load();
  }
}
