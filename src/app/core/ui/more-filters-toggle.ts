import { Component, input, model } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

export function moreFiltersLabel(count: number): string {
  return count > 0 ? `More filters (${count})` : 'More filters';
}

@Component({
  selector: 'app-more-filters-toggle',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <button
      mat-button
      type="button"
      (click)="open.set(!open())"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="open() ? controls() : null"
    >
      <mat-icon>{{ open() ? 'expand_less' : 'tune' }}</mat-icon>
      {{ label(count()) }}
    </button>
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class MoreFiltersToggle {
  readonly open = model(false);
  readonly count = input(0);
  readonly controls = input.required<string>();
  protected readonly label = moreFiltersLabel;
}
