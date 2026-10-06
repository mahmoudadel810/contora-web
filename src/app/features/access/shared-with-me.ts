import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { RouterLink } from '@angular/router';
import { AccessApi } from '../../core/api/access.api';
import { GRANT_LEVEL_LABELS, type EntryPoint, type MyAccess } from '../../core/api/access.models';
import { EmptyState } from '../../core/ui/empty-state';
import { Loader, LoadState } from '../../core/ui/load-state';

export function splitEntryPoints(access: MyAccess | null): {
  folders: EntryPoint[];
  records: EntryPoint[];
} {
  const points = access?.entryPoints ?? [];
  return {
    folders: points.filter((point) => point.type === 'folder'),
    records: points.filter((point) => point.type === 'record'),
  };
}

@Component({
  selector: 'app-shared-with-me',
  imports: [MatListModule, MatIconModule, MatButtonModule, RouterLink, LoadState, EmptyState],
  template: `
    <section class="shared" [attr.aria-labelledby]="headingId">
      @if (level() === 3) {
        <h3 [id]="headingId">Shared with you</h3>
      } @else {
        <h2 [id]="headingId">Shared with you</h2>
      }
      <app-load-state
        [loading]="loader.loading()"
        [error]="loader.error()"
        what="what is shared with you"
        (retry)="load()"
      />
      @if (!loader.error() && access(); as a) {
        @if (a.unrestricted) {
          @if (level() === 2) {
            <app-empty-state
              [compact]="true"
              [level]="3"
              icon="folder_shared"
              heading="You can see everything"
              message="Admins have access to every folder and record."
            >
              <a mat-stroked-button routerLink="/repository"
                ><mat-icon>folder</mat-icon> Open the repository</a
              >
            </app-empty-state>
          } @else {
            <div class="ct-banner">
              <mat-icon aria-hidden="true">folder_shared</mat-icon>
              <span
                >You can see everything: admins have access to every folder and record.
                <a routerLink="/repository">Open the repository</a></span
              >
            </div>
          }
        } @else if (a.entryPoints.length === 0) {
          @if (level() === 2) {
            <app-empty-state
              [compact]="true"
              [level]="3"
              icon="lock"
              heading="Nothing shared yet"
              [message]="emptyText"
            />
          } @else {
            <p class="ct-banner">
              <mat-icon aria-hidden="true">lock</mat-icon>
              <span>{{ emptyText }}</span>
            </p>
          }
        } @else {
          @if (split().folders.length > 0) {
            <mat-nav-list aria-label="Shared folders">
              @for (point of split().folders; track point.id) {
                <a mat-list-item [routerLink]="['/repository', point.id]">
                  <mat-icon matListItemIcon aria-hidden="true">folder_shared</mat-icon>
                  <span matListItemTitle class="entry">
                    <span class="name">{{ point.name }}</span>
                    <span class="level" [class.edit]="point.level === 'edit'">{{
                      labels[point.level]
                    }}</span>
                  </span>
                </a>
              }
            </mat-nav-list>
          }
          @if (split().records.length > 0) {
            <mat-nav-list aria-label="Shared records">
              @for (point of split().records; track point.id) {
                <a mat-list-item [routerLink]="['/records', point.id]">
                  <mat-icon matListItemIcon aria-hidden="true">description</mat-icon>
                  <span matListItemTitle class="entry">
                    <span class="name">{{ point.name }}</span>
                    <span class="level" [class.edit]="point.level === 'edit'">{{
                      labels[point.level]
                    }}</span>
                  </span>
                </a>
              }
            </mat-nav-list>
          }
        }
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    h2,
    h3 {
      font: var(--ct-font-section);
      letter-spacing: var(--ct-tracking-section);
      margin: 0 0 var(--ct-space-3);
    }
    .ct-banner {
      margin: 0 0 var(--ct-space-4);
    }
    .ct-banner a {
      color: var(--ct-color-primary-text);
    }
    .entry {
      display: flex;
      align-items: center;
      gap: var(--ct-space-2);
      min-width: 0;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .level {
      flex: none;
      padding: 2px var(--ct-space-2);
      border-radius: var(--ct-radius-pill);
      font: var(--ct-font-meta);
      letter-spacing: var(--ct-tracking-meta);
      background: var(--ct-color-surface-container-high);
      color: var(--ct-color-text-secondary);
    }
    .level.edit {
      background: var(--ct-color-primary-soft);
      color: var(--ct-color-on-primary-soft);
    }
  `,
})
export class SharedWithMe implements OnInit {
  private static next = 0;
  private readonly api = inject(AccessApi);
  protected readonly headingId = `shared-with-me-${SharedWithMe.next++}`;
  protected readonly emptyText = 'Nothing has been shared with you yet — ask an admin for access.';
  readonly level = input<2 | 3>(2);
  protected readonly loader = new Loader();
  protected readonly access = signal<MyAccess | null>(null);
  protected readonly split = computed(() => splitEntryPoints(this.access()));
  protected readonly labels = GRANT_LEVEL_LABELS;

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    await this.loader.run(
      () => this.api.mine(),
      (access) => this.access.set(access),
    );
  }
}
