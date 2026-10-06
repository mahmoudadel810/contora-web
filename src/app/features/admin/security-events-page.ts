import { Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import type { PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { AuditApi } from '../../core/api/admin.api';
import { SECURITY_ACTIONS, type AuditPage } from '../../core/models';
import { dayRange } from '../../core/ui/day-range';
import { NO_RANGE, type DateRangeValue } from '../../core/ui/date-presets';
import { DateRange } from '../../core/ui/date-range';
import { Loader, LoadState } from '../../core/ui/load-state';
import { PageHeader, type Crumb } from '../../core/ui/page-header';
import { ActionLabelPipe } from '../../core/ui/pipes';
import { AuditEntriesTable } from '../audit/audit-entries-table';

export function securityActionsParam(chosen: string): string {
  return (SECURITY_ACTIONS as readonly string[]).includes(chosen)
    ? chosen
    : SECURITY_ACTIONS.join(',');
}

@Component({
  selector: 'app-security-events-page',
  imports: [
    PageHeader,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatSelectModule,
    MatButtonModule,
    DateRange,
    ActionLabelPipe,
    LoadState,
    AuditEntriesTable,
  ],
  template: `
    <app-page-header
      title="Security events"
      subtitle="Failed sign-ins, refused actions, token reuse, password changes, member changes and ended sessions"
      [back]="overview"
    />
    <form [formGroup]="form" (ngSubmit)="run(1)" class="row filters">
      <mat-form-field appearance="outline">
        <mat-label>Event</mat-label>
        <mat-select formControlName="action">
          <mat-option value="">Any security event</mat-option>
          @for (a of actions; track a) {
            <mat-option [value]="a">{{ a | actionLabel }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      <app-date-range class="date" formControlName="range" label="Date" />
      <button mat-flat-button type="submit">Filter</button>
      <button mat-button type="button" (click)="reset()">Reset</button>
    </form>

    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="the security events"
      (retry)="run(currentPage)"
    />
    @if (!loader.error() && page(); as p) {
      @if (p.total === 0) {
        <p class="empty">No security events match these filters.</p>
      }
      <app-audit-entries-table
        [entries]="p"
        label="Security events"
        actionHeading="Event"
        detail="summary"
        [detailsForAll]="true"
        [hideWhenEmpty]="true"
        (paged)="paged($event)"
      />
    }
  `,
  styles: `
    .filters {
      gap: 0 8px;
    }
  `,
})
export class SecurityEventsPage implements OnInit {
  private readonly audit = inject(AuditApi);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    action: '',
    range: new FormControl<DateRangeValue>(NO_RANGE, { nonNullable: true }),
  });
  protected readonly actions = SECURITY_ACTIONS;
  protected readonly overview: Crumb = { label: 'Overview', link: '/admin' };
  protected readonly page = signal<AuditPage | null>(null);
  protected readonly loader = new Loader();
  protected currentPage = 1;
  private pageSize = 25;

  ngOnInit(): Promise<void> {
    return this.run(1);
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
          actions: securityActionsParam(value.action),
          ...dayRange(value.range.from, value.range.to),
          page,
          pageSize: this.pageSize,
        }),
      (result) => this.page.set(result),
    );
  }
}
