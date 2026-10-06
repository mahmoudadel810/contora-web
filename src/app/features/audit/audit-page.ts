import { Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import type { PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { AuditApi, MembersApi } from '../../core/api/admin.api';
import { SessionStore } from '../../core/auth/session.store';
import type { AuditPage as AuditResults, User } from '../../core/models';
import { dayRange } from '../../core/ui/day-range';
import { NO_RANGE, type DateRangeValue } from '../../core/ui/date-presets';
import { DateRange } from '../../core/ui/date-range';
import { EmptyState } from '../../core/ui/empty-state';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { ActionLabelPipe } from '../../core/ui/pipes';
import { MoreFiltersToggle } from '../../core/ui/more-filters-toggle';
import { PageHeader } from '../../core/ui/page-header';
import { AuditEntriesTable, RESOURCE_TYPES } from './audit-entries-table';
import { signInExclusion } from './audit-filters';

@Component({
  selector: 'app-audit-page',
  imports: [
    PageHeader,
    MoreFiltersToggle,
    DateRange,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatButtonModule,
    MatIconModule,
    ActionLabelPipe,
    LoadState,
    EmptyState,
    AuditEntriesTable,
  ],
  template: `
    <app-page-header
      title="Audit log"
      [subtitle]="
        session.isAdmin() ? 'All activity in ' + session.tenant()?.name : 'Your own activity'
      "
    />
    <form
      [formGroup]="form"
      (ngSubmit)="run(1)"
      class="filters ct-dense-fields"
      aria-label="Audit filters"
    >
      <div class="primary">
        <mat-form-field appearance="outline" class="action">
          <mat-label>Action</mat-label>
          <mat-select formControlName="action">
            <mat-option value="">Any</mat-option>
            @for (a of actions(); track a) {
              <mat-option [value]="a">{{ a | actionLabel }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        @if (session.isAdmin()) {
          <mat-form-field appearance="outline" class="who">
            <mat-label>Who</mat-label>
            <mat-select formControlName="actorId">
              <mat-option value="">Anyone</mat-option>
              @for (m of members(); track m.id) {
                <mat-option [value]="m.id">{{ m.displayName }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }
        <mat-slide-toggle formControlName="includeSignIns" (change)="run(1)" class="sign-ins"
          >Include sign-ins</mat-slide-toggle
        >
        <div class="submit">
          <button mat-flat-button type="submit"><mat-icon>filter_alt</mat-icon> Filter</button>
          <app-more-filters-toggle
            [(open)]="moreOpen"
            [count]="moreCount()"
            controls="audit-more-filters"
          />
          <button mat-button type="button" (click)="reset()">
            <mat-icon>filter_alt_off</mat-icon> Reset
          </button>
        </div>
      </div>
      @if (moreOpen()) {
        <div id="audit-more-filters" class="more ct-panel" role="group" aria-label="More filters">
          <mat-form-field appearance="outline" class="resource">
            <mat-label>Resource</mat-label>
            <mat-select formControlName="resourceType">
              <mat-option value="">Any</mat-option>
              @for (r of resourceTypes; track r.value) {
                <mat-option [value]="r.value">{{ r.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <app-date-range class="date" formControlName="range" label="Date" />
        </div>
      }
    </form>

    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="the audit log"
      (retry)="run(currentPage)"
    />
    @if (!loader.error() && page(); as p) {
      @if (p.total === 0) {
        <app-empty-state
          icon="manage_search"
          heading="No audit entries match these filters"
          message="Change or reset the filters to see more entries."
        >
          <button mat-stroked-button type="button" (click)="reset()">
            <mat-icon>filter_alt_off</mat-icon> Reset filters
          </button>
        </app-empty-state>
      }
      <app-audit-entries-table
        [entries]="p"
        label="Audit entries"
        [showActor]="session.isAdmin()"
        (paged)="paged($event)"
      />
    }
  `,
  styles: `
    .filters {
      margin-bottom: 8px;
    }
    .primary,
    .more {
      display: flex;
      flex-wrap: wrap;
      gap: 0 8px;
      align-items: center;
    }
    .action {
      flex: 1 1 220px;
      max-width: 320px;
      min-width: 0;
    }
    .who,
    .resource {
      width: 200px;
    }
    .sign-ins,
    .submit {
      margin-bottom: 20px;
    }
    .sign-ins {
      margin-right: 8px;
    }
    .submit {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
    }
    .more {
      padding: 16px 16px 0;
      margin-bottom: 8px;
    }
    @media (max-width: 599.98px) {
      .action,
      .who,
      .resource,
      .date {
        flex: 1 1 140px;
        width: auto;
        max-width: none;
      }
    }
  `,
})
export class AuditPage implements OnInit {
  protected readonly session = inject(SessionStore);
  private readonly audit = inject(AuditApi);
  private readonly membersApi = inject(MembersApi);
  private readonly notify = inject(NotifyService);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    action: '',
    resourceType: '',
    actorId: '',
    range: new FormControl<DateRangeValue>(NO_RANGE, { nonNullable: true }),
    includeSignIns: false,
  });
  protected readonly actions = signal<string[]>([]);
  protected readonly members = signal<User[]>([]);
  protected readonly page = signal<AuditResults | null>(null);
  protected readonly resourceTypes = RESOURCE_TYPES;
  protected readonly moreOpen = signal(false);
  protected readonly loader = new Loader();
  protected currentPage = 1;
  private pageSize = 25;

  async ngOnInit(): Promise<void> {
    const entries = this.run(1);
    const lists = Promise.all([
      this.audit.actions(),
      this.session.isAdmin() ? this.membersApi.list() : Promise.resolve([]),
    ]).then(
      ([actions, members]) => {
        this.actions.set(actions);
        this.members.set(members);
        return null;
      },
      (error: unknown) => error ?? new Error('Could not load the filter lists'),
    );
    const [, listError] = await Promise.all([entries, lists]);
    if (listError !== null && this.loader.error() === null) this.notify.error(listError);
  }

  protected moreCount(): number {
    const { resourceType, range } = this.form.getRawValue();
    return [resourceType, range.from || range.to].filter(Boolean).length;
  }

  protected reset(): void {
    this.form.reset();
    void this.run(1);
  }

  protected paged(event: PageEvent): void {
    this.pageSize = event.pageSize;
    void this.run(event.pageIndex + 1);
  }

  protected async run(page: number): Promise<void> {
    const value = this.form.getRawValue();
    this.currentPage = page;
    await this.loader.run(
      () =>
        this.audit.list({
          action: value.action || undefined,
          resourceType: value.resourceType || undefined,
          actorId: value.actorId || undefined,
          excludeActions: signInExclusion(value.includeSignIns, value.action),
          ...dayRange(value.range.from, value.range.to),
          page,
          pageSize: this.pageSize,
        }),
      (result) => this.page.set(result),
    );
  }
}
