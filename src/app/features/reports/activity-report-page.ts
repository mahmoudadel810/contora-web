import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AuditApi } from '../../core/api/admin.api';
import { toApiError } from '../../core/api/api-error';
import type { ActivityReport } from '../../core/models';
import { presetRange, type DateRangeValue } from '../../core/ui/date-presets';
import { DateRange } from '../../core/ui/date-range';
import { Loader, LoadState } from '../../core/ui/load-state';
import { PageHeader, type Crumb } from '../../core/ui/page-header';
import { ActionLabelPipe, PluralPipe, pluralize } from '../../core/ui/pipes';
import { activeDays, axisTicks, formatDay, type AxisTick } from './activity-chart';

@Component({
  selector: 'app-activity-report-page',
  imports: [
    PageHeader,
    DateRange,
    ReactiveFormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatTooltipModule,
    ActionLabelPipe,
    PluralPipe,
    DecimalPipe,
    LoadState,
  ],
  template: `
    <app-page-header title="Activity report" [back]="overview" />
    <form [formGroup]="form" (ngSubmit)="load()" class="row filters">
      <app-date-range
        formControlName="range"
        label="Period"
        [allowAnyTime]="false"
        [utcDays]="true"
      />
      <button mat-flat-button type="submit"><mat-icon>refresh</mat-icon> Update</button>
      <span class="muted">Days are counted in UTC.</span>
    </form>
    @if (rangeError(); as message) {
      <p class="failure range-error" role="alert">{{ message }}</p>
    }

    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="the activity report"
      (retry)="load()"
    />
    @if (showReport() && report(); as r) {
      <div class="tiles">
        <div class="tile">
          <span class="n">{{ r.total | number }}</span
          ><span>Actions</span>
        </div>
        <div class="tile">
          <span class="n">{{ r.topUsers.length }}</span
          ><span>Active people (top 10 shown)</span>
        </div>
        <div class="tile" [class.warn]="r.denied > 0">
          <span class="n">{{ r.denied | number }}</span>
          <span
            ><mat-icon class="icon-inline">{{
              r.denied > 0 ? 'gpp_maybe' : 'verified_user'
            }}</mat-icon>
            Denied attempts</span
          >
        </div>
      </div>

      <section aria-labelledby="per-day">
        <div class="row">
          <h2 id="per-day">Actions per day</h2>
          <span class="spacer"></span>
          <mat-button-toggle-group
            [value]="view()"
            (change)="view.set($event.value)"
            aria-label="Show actions per day as"
          >
            <mat-button-toggle value="chart">Chart</mat-button-toggle>
            <mat-button-toggle value="table">Table</mat-button-toggle>
          </mat-button-toggle-group>
        </div>
        <p class="muted range">
          {{ day(r.from) }} – {{ day(r.to) }} · activity on {{ active() }} of
          {{ r.perDay.length | plural: 'day' }}
        </p>
        @if (view() === 'chart') {
          <div
            class="chart"
            [class.many]="r.perDay.length > 14"
            [class.crowded]="r.perDay.length > 45"
          >
            <div class="grid-line top" aria-hidden="true">
              <span>{{ peak() | number }}</span>
            </div>
            @if (peak() >= 2) {
              <div
                class="grid-line mid"
                aria-hidden="true"
                [style.top.%]="(1 - middle() / peak()) * 100"
              >
                <span>{{ middle() | number }}</span>
              </div>
            }
            <div class="bars" role="list" aria-label="Actions per day">
              @for (d of r.perDay; track d.day) {
                <div
                  class="slot"
                  role="listitem"
                  tabindex="0"
                  [matTooltip]="dayLabel(d)"
                  [attr.aria-label]="dayLabel(d)"
                >
                  @if (d.count > 0) {
                    <div class="bar" [style.height.%]="(d.count / peak()) * 100">
                      <span class="value" aria-hidden="true">{{ d.count | number }}</span>
                    </div>
                  } @else {
                    <div class="bar zero"></div>
                  }
                </div>
              }
            </div>
          </div>
          <div class="axis" aria-hidden="true">
            @for (tick of ticks(); track tick.index) {
              <span
                class="tick"
                [class.minor]="!tick.major"
                [class.start]="tick.align === 'start'"
                [class.end]="tick.align === 'end'"
                [style.left.%]="tickLeft(tick)"
                >{{ day(r.perDay[tick.index].day) }}</span
              >
            }
          </div>
          <p class="muted legend">
            A thin line on the axis marks a day without activity. The table lists every day.
          </p>
        } @else {
          <table class="plain stack-table" role="table" aria-label="Actions per day">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader">Day</th>
                <th role="columnheader" class="num">Actions</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              @for (d of r.perDay; track d.day) {
                <tr role="row" [class.quiet]="d.count === 0">
                  <td role="cell" class="stack-title">{{ day(d.day) }}</td>
                  <td role="cell" class="num stack-actions">
                    {{ d.count === 0 ? 'No activity' : (d.count | number) }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </section>

      <div class="columns">
        <section aria-labelledby="top-users">
          <h2 id="top-users">Most active people</h2>
          @if (r.topUsers.length === 0) {
            <p class="empty">No activity in this period.</p>
          }
          <table class="plain stack-table" role="table" aria-label="Most active people">
            <tbody role="rowgroup">
              @for (u of r.topUsers; track u.id) {
                <tr role="row">
                  <td role="cell" class="stack-title">{{ u.displayName }}</td>
                  <td role="cell" class="meter stack-full">
                    <span
                      class="fill"
                      [style.width.%]="(u.count / r.topUsers[0].count) * 100"
                    ></span>
                  </td>
                  <td role="cell" class="num stack-actions">{{ u.count | number }}</td>
                </tr>
              }
            </tbody>
          </table>
        </section>
        <section aria-labelledby="by-action">
          <h2 id="by-action">By action</h2>
          @if (r.byAction.length === 0) {
            <p class="empty">No activity in this period.</p>
          }
          <table class="plain stack-table" role="table" aria-label="Actions by type">
            <tbody role="rowgroup">
              @for (a of r.byAction; track a.action) {
                <tr role="row">
                  <td role="cell" class="stack-title">{{ a.action | actionLabel }}</td>
                  <td role="cell" class="meter stack-full">
                    <span
                      class="fill"
                      [style.width.%]="(a.count / r.byAction[0].count) * 100"
                    ></span>
                  </td>
                  <td role="cell" class="num stack-actions">{{ a.count | number }}</td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      </div>
    }
  `,
  styles: `
    .filters {
      flex-wrap: wrap;
      gap: 0 12px;
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px;
      margin-bottom: 16px;
    }
    .tile {
      display: grid;
      gap: 2px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid var(--mat-sys-outline-variant);
    }
    .tile.warn {
      border-color: var(--mat-sys-error);
    }
    .n {
      font: var(--mat-sys-headline-small);
    }
    .range {
      margin: 0 0 8px;
    }
    .range-error {
      margin: 0 0 12px;
    }
    .chart {
      position: relative;
      height: 180px;
      margin-top: 24px;
      padding-left: 32px;
      border-bottom: 1px solid var(--mat-sys-outline);
    }
    .grid-line {
      position: absolute;
      left: 32px;
      right: 0;
      border-top: 1px dashed var(--mat-sys-outline-variant);
      font: var(--mat-sys-label-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .grid-line.top {
      top: 0;
    }
    .grid-line span {
      position: absolute;
      top: -8px;
      right: calc(100% + 4px);
      white-space: nowrap;
    }
    .bars {
      position: relative;
      display: flex;
      align-items: flex-end;
      height: 100%;
    }
    .slot {
      flex: 1;
      height: 100%;
      display: flex;
      align-items: flex-end;
      padding: 0 1px;
      min-width: 0;
      outline-offset: -2px;
    }
    .slot:hover .bar,
    .slot:focus .bar {
      opacity: 0.75;
    }
    .bar {
      position: relative;
      width: 100%;
      background: var(--mat-sys-primary);
      border-radius: 4px 4px 0 0;
    }
    .bar.zero {
      height: 2px;
      border-radius: 0;
      background: var(--mat-sys-outline-variant);
    }
    .value {
      position: absolute;
      bottom: 100%;
      left: 50%;
      transform: translateX(-50%);
      padding-bottom: 2px;
      font: var(--mat-sys-label-small);
      color: var(--mat-sys-on-surface);
      white-space: nowrap;
    }
    .crowded .value {
      display: none;
    }
    .axis {
      position: relative;
      height: 20px;
      margin: 4px 0 0 32px;
      font: var(--mat-sys-label-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .tick {
      position: absolute;
      top: 0;
      transform: translateX(-50%);
      white-space: nowrap;
    }
    .tick.start {
      transform: none;
    }
    .tick.end {
      transform: translateX(-100%);
    }
    .legend {
      margin: 4px 0 0;
      font: var(--mat-sys-body-small);
    }
    @media (max-width: 599.98px) {
      .many .value,
      .tick.minor {
        display: none;
      }
    }
    .columns {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
      margin-top: 16px;
    }
    @media (max-width: 900px) {
      .columns {
        grid-template-columns: 1fr;
      }
    }
    table.plain {
      width: 100%;
      border-collapse: collapse;
    }
    @media (min-width: 600px) {
      table.plain td,
      table.plain th {
        padding: 6px 4px;
        border-bottom: 1px solid var(--mat-sys-outline-variant);
        text-align: left;
      }
    }
    .num {
      text-align: right !important;
      font-variant-numeric: tabular-nums;
      width: 96px;
    }
    .quiet {
      color: var(--mat-sys-on-surface-variant);
    }
    .meter {
      width: 40%;
    }
    .fill {
      display: block;
      height: 8px;
      border-radius: 4px;
      background: var(--mat-sys-primary);
    }
  `,
})
export class ActivityReportPage implements OnInit {
  private readonly api = inject(AuditApi);
  protected readonly loader = new Loader();
  protected readonly report = signal<ActivityReport | null>(null);
  protected readonly view = signal<'chart' | 'table'>('chart');
  protected readonly peak = computed(() =>
    Math.max(1, ...(this.report()?.perDay.map((d) => d.count) ?? [0])),
  );
  protected readonly middle = computed(() => Math.round(this.peak() / 2));
  protected readonly ticks = computed(() => axisTicks(this.report()?.perDay.length ?? 0));
  protected readonly active = computed(() => activeDays(this.report()?.perDay ?? []));
  protected readonly form = new FormGroup({
    range: new FormControl<DateRangeValue>(presetRange('last30', new Date(), 'utc'), {
      nonNullable: true,
    }),
  });
  protected readonly overview: Crumb = { label: 'Overview', link: '/admin' };
  protected readonly rangeError = signal<string | null>(null);
  protected readonly showReport = computed(() => {
    const error = this.loader.error();
    return error === null || toApiError(error).status === 400;
  });
  protected readonly day = (value: string): string => formatDay(value);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected dayLabel(d: { day: string; count: number }): string {
    return `${formatDay(d.day)}: ${d.count === 0 ? 'no activity' : pluralize(d.count, 'action')}`;
  }

  protected tickLeft(tick: AxisTick): number {
    const days = this.report()?.perDay.length ?? 1;
    if (tick.align === 'start') return 0;
    if (tick.align === 'end') return 100;
    return ((tick.index + 0.5) / days) * 100;
  }

  protected async load(): Promise<void> {
    const { from, to } = this.form.getRawValue().range;
    if (from && to && from > to) {
      this.rangeError.set('"From" must not be after "To".');
      return;
    }
    this.rangeError.set(null);
    await this.loader.run(
      () =>
        this.api.report({
          from: from || undefined,
          to: to || undefined,
        }),
      (report) => this.report.set(report),
    );
  }
}
