import { Component, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { RouterLink } from '@angular/router';
import { MyRecordsApi, type RecentRecord } from '../../core/api/my-records.api';
import { SavedSearchesApi, type SavedSearch } from '../../core/api/saved-searches.api';
import type { RecordItem } from '../../core/models';
import { EmptyState } from '../../core/ui/empty-state';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { RelativeTimePipe } from '../../core/ui/pipes';
import { PageHeader } from '../../core/ui/page-header';

@Component({
  selector: 'app-my-records-page',
  imports: [
    MatListModule,
    MatIconModule,
    MatButtonModule,
    RouterLink,
    RelativeTimePipe,
    LoadState,
    PageHeader,
    EmptyState,
  ],
  template: `
    <app-page-header title="My records" />
    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="your records"
      (retry)="load()"
    />
    @if (!loader.error() && loaded()) {
      <div class="columns">
        <section aria-labelledby="favorites-heading">
          <h2 id="favorites-heading"><mat-icon class="icon-inline">star</mat-icon> Favorites</h2>
          @if (favorites().length === 0) {
            <app-empty-state
              [compact]="true"
              [level]="3"
              icon="star_border"
              heading="No favorites yet"
              message="Use the star on a record to keep it here."
            />
          }
          <mat-nav-list aria-label="Favorites">
            @for (record of favorites(); track record.id) {
              <div class="row">
                <a mat-list-item [routerLink]="['/records', record.id]">
                  <mat-icon matListItemIcon>star</mat-icon>
                  <span matListItemTitle [title]="record.name"
                    >{{ record.name }} · v{{ record.currentVersion }}</span
                  >
                  <span matListItemLine
                    >{{ record.contentTypeName }} in {{ record.folderName }} · updated
                    {{ record.updatedAt | relativeTime }}</span
                  >
                </a>
                <button
                  mat-icon-button
                  (click)="unstar(record)"
                  [attr.aria-label]="'Remove ' + record.name + ' from favorites'"
                >
                  <mat-icon>star_border</mat-icon>
                </button>
              </div>
            }
          </mat-nav-list>

          <h2 id="saved-heading">
            <mat-icon class="icon-inline">bookmarks</mat-icon> Saved searches
          </h2>
          @if (saved().length === 0) {
            <app-empty-state
              [compact]="true"
              [level]="3"
              icon="manage_search"
              heading="No saved searches"
              message="Save a search on the Search page to run it again in one click."
            >
              <a mat-stroked-button routerLink="/search"
                ><mat-icon>search</mat-icon> Search records</a
              >
            </app-empty-state>
          }
          <mat-nav-list aria-label="Saved searches">
            @for (search of saved(); track search.id) {
              <a mat-list-item routerLink="/search" [queryParams]="{ saved: search.id }">
                <mat-icon matListItemIcon>manage_search</mat-icon>
                <span matListItemTitle [title]="search.name">{{ search.name }}</span>
              </a>
            }
          </mat-nav-list>
        </section>
        <section aria-labelledby="recent-heading">
          <h2 id="recent-heading">
            <mat-icon class="icon-inline">schedule</mat-icon> Recently viewed
          </h2>
          @if (recent().length === 0) {
            <app-empty-state
              [compact]="true"
              [level]="3"
              icon="schedule"
              heading="Nothing viewed yet"
              message="Records you open appear here."
            >
              <a mat-stroked-button routerLink="/repository"
                ><mat-icon>folder</mat-icon> Open the repository</a
              >
            </app-empty-state>
          }
          <mat-nav-list aria-label="Recently viewed">
            @for (entry of recent(); track entry.record.id) {
              <a mat-list-item [routerLink]="['/records', entry.record.id]">
                <mat-icon matListItemIcon>{{
                  entry.record.file ? 'description' : 'article'
                }}</mat-icon>
                <span matListItemTitle [title]="entry.record.name">{{ entry.record.name }}</span>
                <span matListItemLine
                  >{{ entry.record.folderName }} · viewed {{ entry.viewedAt | relativeTime }}</span
                >
              </a>
            }
          </mat-nav-list>
        </section>
      </div>
    }
  `,
  styles: `
    .columns {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 24px;
    }
    .row {
      display: flex;
      align-items: center;
    }
    .row a {
      flex: 1;
      min-width: 0;
    }
    @media (max-width: 900px) {
      .columns {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class MyRecordsPage implements OnInit {
  private readonly api = inject(MyRecordsApi);
  private readonly savedSearches = inject(SavedSearchesApi);
  private readonly notify = inject(NotifyService);
  protected readonly favorites = signal<RecordItem[]>([]);
  protected readonly recent = signal<RecentRecord[]>([]);
  protected readonly saved = signal<SavedSearch[]>([]);
  protected readonly loader = new Loader();
  protected readonly loaded = signal(false);

  ngOnInit(): Promise<void> {
    return this.load();
  }

  protected async load(): Promise<void> {
    await this.loader.run(
      () => Promise.all([this.api.favorites(), this.api.recent(), this.savedSearches.list()]),
      ([favorites, recent, saved]) => {
        this.favorites.set(favorites);
        this.recent.set(recent);
        this.saved.set(saved);
        this.loaded.set(true);
      },
    );
  }

  protected async unstar(record: RecordItem): Promise<void> {
    try {
      await this.api.setFavorite(record.id, false);
      this.favorites.update((list) => list.filter((r) => r.id !== record.id));
      this.notify.success(`Removed "${record.name}" from favorites`);
    } catch (error) {
      this.notify.error(error);
    }
  }
}
