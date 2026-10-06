import { Component, computed, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';

export interface Crumb {
  label: string;
  link: readonly unknown[] | string;
}

@Component({
  selector: 'app-page-header',
  imports: [RouterLink, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    @if (breadcrumbs().length > 0) {
      <nav class="crumbs" [attr.aria-label]="breadcrumbLabel()">
        <ol>
          @for (crumb of breadcrumbs(); track $index) {
            <li>
              <a
                [routerLink]="crumb.link"
                [queryParamsHandling]="keepQuery() ? 'preserve' : null"
                >{{ crumb.label }}</a
              >
              <mat-icon class="icon-inline" aria-hidden="true">chevron_right</mat-icon>
            </li>
          }
        </ol>
      </nav>
    }
    <div class="bar">
      <div class="heading">
        <div class="title-row">
          @if (backTo(); as to) {
            <a
              mat-icon-button
              class="back"
              [routerLink]="to.link"
              [queryParamsHandling]="keepQuery() ? 'preserve' : null"
              [attr.aria-label]="'Back to ' + to.label"
              [matTooltip]="'Back to ' + to.label"
            >
              <mat-icon aria-hidden="true">arrow_back</mat-icon>
            </a>
          }
          <h1>{{ title() }}</h1>
          <ng-content select="[pageHeaderMeta]" />
        </div>
        @if (subtitle()) {
          <p class="subtitle">{{ subtitle() }}</p>
        }
      </div>
      <div class="actions">
        <ng-content />
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      margin-block-end: 16px;
    }
    .crumbs ol {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 2px;
      margin: 0 0 4px;
      padding: 0;
      list-style: none;
      font: var(--mat-sys-body-medium);
    }
    .crumbs li {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
    }
    .heading {
      flex: 1;
      min-width: 200px;
    }
    .title-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
    }
    .back {
      margin-inline-start: calc(-1 * var(--ct-space-2));
      color: var(--ct-color-text-secondary);
    }
    :host-context([dir='rtl']) .back mat-icon {
      transform: scaleX(-1);
    }
    h1 {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .subtitle {
      margin: 4px 0 0;
      opacity: 0.75;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .actions:empty {
      display: none;
    }
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null | undefined>(null);
  readonly breadcrumbs = input<readonly Crumb[]>([]);
  readonly breadcrumbLabel = input('Breadcrumb');
  readonly keepQuery = input(false);
  readonly back = input<Crumb | null>(null);
  readonly backToParent = input(true);
  protected readonly backTo = computed<Crumb | null>(() => {
    const explicit = this.back();
    if (explicit) return explicit;
    const crumbs = this.breadcrumbs();
    return this.backToParent() && crumbs.length > 0 ? crumbs[crumbs.length - 1] : null;
  });
}
