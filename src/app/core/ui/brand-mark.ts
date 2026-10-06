import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { BRAND } from '../brand';

@Component({
  selector: 'app-brand-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.viewBox]="mark.viewBox"
      [attr.width]="size()"
      [attr.height]="size()"
      focusable="false"
      [attr.aria-hidden]="decorative() ? 'true' : null"
      [attr.role]="decorative() ? null : 'img'"
      [attr.aria-label]="decorative() ? null : name"
    >
      @if (!decorative()) {
        <title>{{ name }}</title>
      }
      <path class="l3" [attr.d]="mark.layers[0]" />
      <path class="l2" [attr.d]="mark.layers[1]" />
      <path class="l1" [attr.d]="mark.layers[2]" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    .l1 {
      fill: var(--ct-mark-1);
    }
    .l2 {
      fill: var(--ct-mark-2);
    }
    .l3 {
      fill: var(--ct-mark-3);
    }
  `,
})
export class BrandMark {
  readonly size = input(28);
  readonly decorative = input(true);
  protected readonly mark = BRAND.mark;
  protected readonly name = BRAND.name;
}
