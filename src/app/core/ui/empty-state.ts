import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Illustration, type IllustrationName } from './illustrations';

@Component({
  selector: 'app-empty-state',
  imports: [MatIconModule, Illustration],
  host: { '[class.compact]': 'compact()', '[class.illustrated]': 'illustration() !== null' },
  template: `
    <section class="card" [attr.aria-labelledby]="headingId">
      @if (illustration(); as art) {
        <app-illustration class="art" [name]="art" />
      } @else {
        <mat-icon class="icon" aria-hidden="true">{{ icon() }}</mat-icon>
      }
      <div class="body">
        @if (level() === 3) {
          <h3 [id]="headingId">{{ heading() }}</h3>
        } @else {
          <h2 [id]="headingId">{{ heading() }}</h2>
        }
        @if (message()) {
          <p class="muted">{{ message() }}</p>
        }
        <div class="actions"><ng-content /></div>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
      margin: 0 0 16px;
    }
    .card {
      display: flex;
      align-items: flex-start;
      gap: 16px;
      padding: 16px;
      border-radius: 12px;
      border: 1px dashed var(--mat-sys-outline-variant);
    }
    .icon {
      flex: 0 0 auto;
      width: 40px;
      height: 40px;
      font-size: 40px;
      color: var(--mat-sys-on-surface-variant);
    }
    .body {
      min-width: 0;
    }
    h2,
    h3 {
      margin: 6px 0 4px;
    }
    h3 {
      font: var(--mat-sys-title-medium);
    }
    p {
      margin: 0 0 12px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .actions:empty {
      display: none;
    }
    :host(.compact) .card {
      padding: 12px;
      gap: 12px;
    }
    :host(.compact) .icon {
      width: 28px;
      height: 28px;
      font-size: 28px;
    }
    :host(.compact) h2,
    :host(.compact) h3 {
      font: var(--mat-sys-title-small);
      margin: 4px 0 2px;
    }
    :host(.compact) p {
      margin-bottom: 8px;
    }
    :host(.illustrated) .card {
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding-block: var(--ct-space-8);
    }
    :host(.illustrated) p {
      max-inline-size: 42ch;
      color: var(--ct-color-text-secondary);
      opacity: 1;
    }
    :host(.illustrated) .actions {
      justify-content: center;
    }
    :host(.illustrated.compact) .art {
      inline-size: 120px;
    }
  `,
})
export class EmptyState {
  private static next = 0;
  readonly icon = input('inbox');
  readonly heading = input.required<string>();
  readonly message = input<string | null>(null);
  readonly compact = input(false);
  readonly level = input<2 | 3>(2);
  readonly illustration = input<IllustrationName | null>(null);
  protected readonly headingId = `empty-state-${EmptyState.next++}`;
}
