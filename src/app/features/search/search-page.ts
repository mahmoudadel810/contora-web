import { Location, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { type PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { PeopleStore } from '../../core/api/people.store';
import { hasUserField } from '../../core/fields';
import { QuickSearch, type QuickSearchState } from '../../core/layout/quick-search';
import { RecordsApi, type RecordQuery } from '../../core/api/records.api';
import {
  SavedSearchesApi,
  type SavedSearch,
  type SearchCriteria,
} from '../../core/api/saved-searches.api';
import type { ContentType, FieldDefinition, Page, RecordItem, TagCount } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { dayRange } from '../../core/ui/day-range';
import { NO_RANGE, type DateRangeValue } from '../../core/ui/date-presets';
import { DateRange } from '../../core/ui/date-range';
import { EmptyState } from '../../core/ui/empty-state';
import { saveBlob } from '../../core/ui/files';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { MoreFiltersToggle } from '../../core/ui/more-filters-toggle';
import { PageHeader } from '../../core/ui/page-header';
import { PluralPipe } from '../../core/ui/pipes';
import { parseSort, SEARCH_SORT, sortParams, type RecordSort } from '../records/record-sort';
import { RecordsTable, type RecordColumn } from '../records/records-table';
import { FolderPicker, type FolderOption } from '../repository/folder-picker';
import {
  activeFilters,
  dateQueryParams,
  datesFromQuery,
  secondaryFilterCount,
  withoutFilter,
  type ActiveFilter,
  type FilterKey,
} from './search-filters';
import { filterKind, filterOptions, toQueryValue } from './field-filter';

@Component({
  selector: 'app-search-page',
  imports: [
    ReactiveFormsModule,
    MoreFiltersToggle,
    DateRange,
    NgTemplateOutlet,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    PageHeader,
    RecordsTable,
    LoadState,
    EmptyState,
    PluralPipe,
    RouterLink,
  ],
  template: `
    <app-page-header title="Search records">
      <button mat-stroked-button type="button" (click)="save()">
        <mat-icon>bookmark_add</mat-icon> Save search
      </button>
    </app-page-header>
    @if (saved().length > 0) {
      <div class="row saved" role="list" aria-label="Saved searches">
        <mat-icon class="icon-inline">bookmarks</mat-icon>
        @for (s of saved(); track s.id) {
          <span class="chip saved-chip" role="listitem">
            <button type="button" class="link" (click)="apply(s)">{{ s.name }}</button>
            <button
              type="button"
              class="link"
              (click)="removeSaved(s)"
              [attr.aria-label]="'Delete saved search ' + s.name"
            >
              <mat-icon class="icon-inline">close</mat-icon>
            </button>
          </span>
        }
      </div>
    }
    <form
      [formGroup]="form"
      (ngSubmit)="run(1)"
      class="filters ct-dense-fields"
      aria-label="Search filters"
    >
      <div class="primary">
        <mat-form-field appearance="outline" class="grow">
          <mat-label>Name, metadata or file name</mat-label>
          <input matInput formControlName="q" #qInput />
          <mat-icon matSuffix>search</mat-icon>
        </mat-form-field>
        <mat-form-field appearance="outline" class="type">
          <mat-label>Content type</mat-label>
          <mat-select formControlName="contentTypeId" (selectionChange)="onTypeChange()">
            <mat-option value="">Any</mat-option>
            @for (t of types(); track t.id) {
              <mat-option [value]="t.id">{{ t.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <div class="folder">
          <button mat-stroked-button type="button" (click)="pickFolder()" class="folder-button">
            <mat-icon>folder</mat-icon> {{ folder()?.path ?? 'Any folder' }}
          </button>
          @if (folder()) {
            <button
              mat-icon-button
              type="button"
              (click)="folder.set(null)"
              aria-label="Clear folder"
            >
              <mat-icon>close</mat-icon>
            </button>
            <mat-checkbox formControlName="includeSubfolders">Include subfolders</mat-checkbox>
          }
        </div>
        <div class="submit">
          <button mat-flat-button type="submit"><mat-icon>search</mat-icon> Search</button>
          <app-more-filters-toggle
            [(open)]="moreOpen"
            [count]="moreCount()"
            controls="more-filters"
          />
        </div>
      </div>
      @if (moreOpen()) {
        <div id="more-filters" class="more ct-panel" role="group" aria-label="More filters">
          <div class="more-row">
            @if (fields().length > 0) {
              <mat-form-field appearance="outline">
                <mat-label>Metadata field</mat-label>
                <mat-select formControlName="metaKey">
                  <mat-option value="">—</mat-option>
                  @for (f of fields(); track f.key) {
                    <mat-option [value]="f.key">{{ f.label }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
              @if (metaField(); as field) {
                @switch (filterKind(field)) {
                  @case ('people') {
                    <mat-form-field appearance="outline">
                      <mat-label>Value</mat-label>
                      <mat-select formControlName="metaValue">
                        @for (person of people.active(); track person.id) {
                          <mat-option [value]="person.id">{{ person.displayName }}</mat-option>
                        }
                      </mat-select>
                    </mat-form-field>
                  }
                  @case ('options') {
                    <ng-container *ngTemplateOutlet="optionValue; context: { $implicit: field }" />
                  }
                  @case ('boolean') {
                    <ng-container *ngTemplateOutlet="optionValue; context: { $implicit: field }" />
                  }
                  @case ('number') {
                    <mat-form-field appearance="outline">
                      <mat-label>Value</mat-label>
                      <input matInput type="number" formControlName="metaValue" />
                    </mat-form-field>
                  }
                  @case ('datetime') {
                    <mat-form-field appearance="outline">
                      <mat-label>Value</mat-label>
                      <input matInput type="datetime-local" formControlName="metaValue" />
                    </mat-form-field>
                  }
                  @case ('time') {
                    <mat-form-field appearance="outline">
                      <mat-label>Value</mat-label>
                      <input matInput type="time" formControlName="metaValue" />
                    </mat-form-field>
                  }
                  @case ('tel') {
                    <mat-form-field appearance="outline">
                      <mat-label>Value</mat-label>
                      <input matInput type="tel" formControlName="metaValue" />
                    </mat-form-field>
                  }
                  @default {
                    <mat-form-field appearance="outline">
                      <mat-label>Value</mat-label>
                      <input matInput formControlName="metaValue" />
                    </mat-form-field>
                  }
                }
              }
              <ng-template #optionValue let-field>
                <mat-form-field appearance="outline">
                  <mat-label>Value</mat-label>
                  <mat-select formControlName="metaValue">
                    @for (option of filterOptions(field); track option.value) {
                      <mat-option [value]="option.value">{{ option.label }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
              </ng-template>
            } @else {
              <p class="ct-banner info hint">
                <mat-icon aria-hidden="true">info</mat-icon>
                <span>Choose a content type to filter by one of its metadata fields.</span>
              </p>
            }
          </div>
          <div class="more-row">
            <mat-form-field appearance="outline" class="date-field">
              <mat-label>Date</mat-label>
              <mat-select formControlName="dateField">
                <mat-option value="updatedAt">Updated</mat-option>
                <mat-option value="createdAt">Created</mat-option>
              </mat-select>
            </mat-form-field>
            <app-date-range
              class="date"
              formControlName="range"
              [label]="form.controls.dateField.value === 'createdAt' ? 'Created' : 'Updated'"
            />
          </div>
          @if (tagCloud().length > 0) {
            <div class="cloud row" role="group" aria-label="Tags">
              <mat-icon class="icon-inline">sell</mat-icon>
              @for (t of tagCloud(); track t.tag) {
                <button
                  type="button"
                  class="chip tag"
                  [class.ok]="selectedTags().includes(t.tag)"
                  (click)="toggleTag(t.tag)"
                  [attr.aria-pressed]="selectedTags().includes(t.tag)"
                >
                  {{ t.tag }} · {{ t.count }}
                </button>
              }
            </div>
          }
        </div>
      }
    </form>

    @if (!loader.error() && ranWith().length > 0) {
      <div class="active">
        <ul class="chips" role="list" aria-label="Active filters">
          @for (filter of ranWith(); track filter.key) {
            <li class="chip filter-chip">
              <span>{{ filter.label }}</span>
              <button
                type="button"
                class="link"
                (click)="removeFilter(filter.key)"
                [attr.aria-label]="'Remove filter ' + filter.label"
              >
                <mat-icon class="icon-inline" aria-hidden="true">close</mat-icon>
              </button>
            </li>
          }
        </ul>
        <button mat-button type="button" (click)="reset()">
          <mat-icon>filter_alt_off</mat-icon> Clear filters
        </button>
      </div>
    }

    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="search results"
      (retry)="run(currentPage)"
    />
    @if (!loader.error() && results(); as page) {
      <div class="row">
        <p class="muted">{{ page.total | plural: 'record' }}</p>
        <span class="spacer"></span>
        @if (page.total > 0) {
          <button mat-stroked-button type="button" (click)="exportCsv()" [disabled]="exporting()">
            <mat-icon>download</mat-icon> Export CSV
          </button>
        }
      </div>
      @if (page.total === 0) {
        @if (ranWith().length > 0) {
          <app-empty-state
            icon="search_off"
            heading="No records match these filters"
            message="Remove a filter above, or clear them all."
          >
            @if (ranInFolder()) {
              <button mat-stroked-button type="button" (click)="searchAllFolders()">
                <mat-icon>folder_off</mat-icon> Search all folders
              </button>
            }
          </app-empty-state>
        } @else {
          <app-empty-state
            icon="description"
            heading="No records yet"
            message="Records appear here once someone creates one."
          >
            <a mat-flat-button routerLink="/records/new"
              ><mat-icon>note_add</mat-icon> New record</a
            >
          </app-empty-state>
        }
      } @else {
        <app-records-table
          [page]="page"
          [columns]="columns"
          [sort]="sort()"
          label="Search results"
          [highlight]="ranQ()"
          (sortChange)="sortBy($event)"
          (pageChange)="paged($event)"
          (changed)="afterBulk()"
        />
      }
    }
  `,
  styles: `
    .filters {
      margin-bottom: 8px;
    }
    .primary,
    .more-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0 8px;
      align-items: center;
    }
    .grow {
      flex: 1 1 260px;
      min-width: 0;
    }
    .type {
      width: 200px;
    }
    .folder,
    .submit {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      min-width: 0;
      margin-bottom: 20px;
    }
    .folder-button {
      max-width: 100%;
    }
    .more {
      padding: 16px 16px 4px;
      margin-bottom: 8px;
    }
    .hint {
      margin: 0 0 16px;
    }
    .date-field {
      width: 150px;
    }
    .cloud {
      margin-bottom: 8px;
    }
    .active {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      margin-bottom: 8px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .filter-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      max-width: 100%;
      padding: 4px 6px 4px 10px;
      overflow-wrap: anywhere;
      background: var(--mat-sys-secondary-container);
      color: var(--mat-sys-on-secondary-container);
    }
    .saved {
      margin-bottom: 8px;
      flex-wrap: wrap;
    }
    .saved-chip {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }
    .link {
      border: 0;
      background: none;
      padding: 0;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    @media (max-width: 599.98px) {
      .type,
      .date-field,
      .date {
        flex: 1 1 140px;
        width: auto;
      }
    }
  `,
})
export class SearchPage implements OnInit {
  private readonly records = inject(RecordsApi);
  protected readonly people = inject(PeopleStore);
  private readonly savedSearches = inject(SavedSearchesApi);
  private readonly dialogs = inject(Dialogs);
  private readonly contentTypes = inject(ContentTypesApi);
  private readonly folderPicker = inject(FolderPicker);
  private readonly notify = inject(NotifyService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    q: '',
    contentTypeId: '',
    metaKey: '',
    metaValue: '',
    includeSubfolders: true,
    dateField: 'updatedAt' as 'updatedAt' | 'createdAt',
    range: new FormControl<DateRangeValue>(NO_RANGE, { nonNullable: true }),
  });
  protected readonly types = signal<ContentType[]>([]);
  protected readonly fields = signal<FieldDefinition[]>([]);
  protected readonly filterKind = filterKind;
  protected readonly filterOptions = filterOptions;
  protected readonly folder = signal<FolderOption | null>(null);
  protected readonly results = signal<Page<RecordItem> | null>(null);
  protected readonly tagCloud = signal<TagCount[]>([]);
  protected readonly selectedTags = signal<string[]>([]);
  protected readonly exporting = signal(false);
  protected readonly saved = signal<SavedSearch[]>([]);
  protected readonly moreOpen = signal(false);
  protected readonly columns: readonly RecordColumn[] = [
    'select',
    'name',
    'type',
    'folder',
    'version',
    'updated',
  ];
  protected readonly sort = signal<RecordSort>(SEARCH_SORT);
  protected readonly loader = new Loader();
  protected readonly ranWith = signal<ActiveFilter[]>([]);
  protected readonly ranInFolder = signal(false);
  protected readonly ranQ = signal('');
  protected currentPage = 1;
  private pageSize = 20;
  private readonly qInput = viewChild<ElementRef<HTMLInputElement>>('qInput');
  private readonly injector = inject(Injector);
  private readonly location = inject(Location);

  constructor() {
    inject(QuickSearch)
      .requests.pipe(takeUntilDestroyed())
      .subscribe(({ q }) => {
        if (q === null) this.focusText();
        else this.quickSearch(q);
      });
  }

  async ngOnInit(): Promise<void> {
    if ((this.location.getState() as QuickSearchState | null)?.focusSearch) this.focusText();
    const q = this.route.snapshot.queryParamMap.get('q');
    if (q) this.form.controls.q.setValue(q);
    const tag = this.route.snapshot.queryParamMap.get('tag');
    if (tag) this.selectedTags.set(tag.split(',').filter(Boolean));
    if (this.selectedTags().length > 0) this.moreOpen.set(true);
    const params = this.route.snapshot.queryParamMap;
    this.sort.set(parseSort(params.get('sort'), params.get('order'), SEARCH_SORT));
    const dates = datesFromQuery(params);
    if (dates.from || dates.to) {
      this.form.patchValue({
        dateField: dates.dateField ?? 'updatedAt',
        range: { from: dates.from ?? '', to: dates.to ?? '' },
      });
      this.moreOpen.set(true);
    }
    try {
      const [types, cloud, saved] = await Promise.all([
        this.contentTypes.list('all'),
        this.records.tagCloud(),
        this.savedSearches.list(),
      ]);
      this.types.set(types);
      this.tagCloud.set(cloud);
      this.saved.set(saved);
      const wanted = saved.find((s) => s.id === this.route.snapshot.queryParamMap.get('saved'));
      if (wanted) {
        this.apply(wanted);
        return;
      }
    } catch (error) {
      this.notify.error(error);
    }
    await this.run(1);
  }

  private quickSearch(q: string): void {
    this.moreOpen.set(false);
    this.applyCriteria({ q });
  }

  private focusText(): void {
    afterNextRender(() => this.qInput()?.nativeElement.focus(), { injector: this.injector });
  }

  protected async save(): Promise<void> {
    const name = await this.dialogs.prompt({
      title: 'Save this search',
      label: 'Name',
      confirmLabel: 'Save',
      required: true,
      maxLength: 80,
    });
    if (!name?.trim()) return;
    try {
      const created = await this.savedSearches.create(name.trim(), this.criteria());
      this.saved.update((list) => [...list, created].sort((a, b) => a.name.localeCompare(b.name)));
      this.notify.success(`Saved "${created.name}"`);
    } catch (error) {
      this.notify.error(error);
    }
  }

  protected apply(search: SavedSearch): void {
    const c = search.criteria;
    const type = this.types().find((t) => t.id === c.contentTypeId);
    const field = type?.fields.find((f) => f.key === c.metaKey);
    const dropped = [
      c.contentTypeId && !type ? 'its content type no longer exists' : null,
      type && c.metaKey && !field ? `the field "${c.metaKey}" no longer exists` : null,
    ].filter((reason) => reason !== null);
    if (dropped.length > 0) {
      this.notify.info(`"${search.name}" was run without some filters: ${dropped.join(' and ')}.`);
    }
    const criteria: SearchCriteria = {
      ...c,
      contentTypeId: type?.id,
      metaKey: field?.key,
      metaValue: field ? c.metaValue : undefined,
    };
    if (secondaryFilterCount(criteria) > 0) this.moreOpen.set(true);
    this.applyCriteria(criteria);
  }

  private applyCriteria(c: SearchCriteria): void {
    this.form.reset();
    const type = this.types().find((t) => t.id === c.contentTypeId);
    this.fields.set(type?.fields ?? []);
    if (type && hasUserField(type.fields)) this.people.load().catch(() => undefined);
    this.form.patchValue({
      q: c.q ?? '',
      contentTypeId: type ? type.id : '',
      metaKey: type ? (c.metaKey ?? '') : '',
      metaValue: type && c.metaKey ? (c.metaValue ?? '') : '',
      includeSubfolders: c.includeSubfolders ?? true,
      dateField: c.dateField ?? 'updatedAt',
      range: { from: c.from ?? '', to: c.to ?? '' },
    });
    this.folder.set(
      c.folder
        ? { ...c.folder, name: c.folder.path.split(' / ').pop() ?? c.folder.path, depth: 0 }
        : null,
    );
    this.selectedTags.set(c.tags ?? []);
    void this.run(1);
  }

  protected removeFilter(key: FilterKey): void {
    this.applyCriteria(withoutFilter(this.criteria(), key));
  }

  protected async removeSaved(search: SavedSearch): Promise<void> {
    try {
      await this.savedSearches.remove(search.id);
      this.saved.update((list) => list.filter((s) => s.id !== search.id));
      this.notify.success(`Deleted "${search.name}"`);
    } catch (error) {
      this.notify.error(error);
    }
  }

  private criteria(): SearchCriteria {
    const v = this.form.getRawValue();
    const criteria: SearchCriteria = { dateField: v.dateField };
    if (v.q.trim()) criteria.q = v.q.trim();
    if (v.contentTypeId) criteria.contentTypeId = v.contentTypeId;
    if (v.contentTypeId && v.metaKey && v.metaValue !== '' && v.metaValue != null) {
      criteria.metaKey = v.metaKey;
      criteria.metaValue = String(v.metaValue);
    }
    const folder = this.folder();
    if (folder) {
      criteria.folder = { id: folder.id, path: folder.path };
      criteria.includeSubfolders = v.includeSubfolders;
    }
    if (v.range.from) criteria.from = v.range.from;
    if (v.range.to) criteria.to = v.range.to;
    if (this.selectedTags().length > 0) criteria.tags = this.selectedTags();
    return criteria;
  }

  protected moreCount(): number {
    return secondaryFilterCount(this.criteria());
  }

  protected onTypeChange(): void {
    const type = this.types().find((t) => t.id === this.form.controls.contentTypeId.value);
    this.fields.set(type?.fields ?? []);
    this.form.patchValue({ metaKey: '', metaValue: '' });
    if (type && hasUserField(type.fields)) this.people.load().catch(() => undefined);
  }

  protected metaField(): FieldDefinition | undefined {
    const key = this.form.controls.metaKey.value;
    return key ? this.fields().find((f) => f.key === key) : undefined;
  }

  protected async pickFolder(): Promise<void> {
    const picked = await this.folderPicker.pick({
      title: 'Search within folder',
      currentId: this.folder()?.id,
    });
    if (picked) this.folder.set(picked);
  }

  protected toggleTag(tag: string): void {
    const current = this.selectedTags();
    this.selectedTags.set(
      current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag],
    );
    void this.run(1);
  }

  protected reset(): void {
    this.form.reset();
    this.selectedTags.set([]);
    this.fields.set([]);
    this.folder.set(null);
    void this.run(1);
  }

  protected paged(event: PageEvent): void {
    this.pageSize = event.pageSize;
    void this.run(event.pageIndex + 1);
  }

  protected sortBy(sort: RecordSort): void {
    this.sort.set(sort);
    void this.run(1);
  }

  protected afterBulk(): void {
    void this.run(this.currentPage);
    this.records
      .tagCloud()
      .then((cloud) => this.tagCloud.set(cloud))
      .catch(() => undefined);
  }

  protected async exportCsv(): Promise<void> {
    this.exporting.set(true);
    try {
      const blob = await this.records.exportCsv({
        ...this.filters(),
        sort: this.sort().active,
        order: this.sort().direction,
      });
      saveBlob(blob, `records-${new Date().toISOString().slice(0, 10)}.csv`);
      this.notify.success('Export downloaded');
    } catch (error) {
      this.notify.error(error);
    } finally {
      this.exporting.set(false);
    }
  }

  protected searchAllFolders(): void {
    this.folder.set(null);
    void this.run(1);
  }

  protected async run(page: number): Promise<void> {
    const sort = this.sort();
    const query: RecordQuery = {
      ...this.filters(),
      sort: sort.active,
      order: sort.direction,
      page,
      pageSize: this.pageSize,
    };
    const criteria = this.criteria();
    const described = activeFilters(criteria, this.types(), this.people.names());
    this.currentPage = page;
    await this.loader.run(
      async () => {
        const wanted = {
          q: query.q ?? null,
          tag: query.tags && query.tags.length > 0 ? query.tags.join(',') : null,
          ...dateQueryParams(criteria),
          ...sortParams(sort, SEARCH_SORT),
        };
        const params = this.route.snapshot.queryParamMap;
        if (Object.entries(wanted).some(([key, value]) => (value ?? null) !== params.get(key))) {
          await this.router.navigate([], { queryParams: wanted, replaceUrl: true });
        }
        return this.records.list(query);
      },
      (results) => {
        this.results.set(results);
        this.ranWith.set(described);
        this.ranInFolder.set(!!criteria.folder);
        this.ranQ.set(criteria.q ?? '');
      },
    );
  }

  private filters(): RecordQuery {
    const value = this.form.getRawValue();
    return {
      q: value.q.trim() || undefined,
      contentTypeId: value.contentTypeId || undefined,
      folderId: this.folder()?.id,
      tags: this.selectedTags(),
      includeSubfolders: this.folder() ? value.includeSubfolders : undefined,
      dateField: value.dateField,
      ...dayRange(value.range.from, value.range.to),
      metadata:
        value.metaKey && value.metaValue !== '' && value.metaValue != null
          ? { [value.metaKey]: toQueryValue(this.metaField(), value.metaValue) }
          : undefined,
    };
  }
}
