import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type IllustrationName =
  | 'emptyFolder'
  | 'noResults'
  | 'emptyTrash'
  | 'noNotifications'
  | 'noFavorites'
  | 'noActivity'
  | 'noContentTypes'
  | 'welcome';

export interface IllustrationArt {
  dashed: boolean;
  glyph: string;
}

export const ILLUSTRATION_FRAME = {
  viewBox: '0 0 160 120',
  back: { x: 52, y: 10, width: 88, height: 66, rx: 12 },
  middle: { x: 36, y: 24, width: 88, height: 66, rx: 12 },
  front:
    'M26 38h24l6 7h46a10 10 0 0 1 10 10v44a10 10 0 0 1-10 10H26a10 10 0 0 1-10-10V48a10 10 0 0 1 10-10z',
  disc: { cx: 112, cy: 96, r: 16 },
} as const;

export const ILLUSTRATIONS = {
  emptyFolder: { dashed: true, glyph: 'M112 104v-15m-6 6 6-6 6 6' },
  noResults: { dashed: false, glyph: 'M104 93a5 5 0 1 0 10 0a5 5 0 1 0-10 0M113 97l5 5' },
  emptyTrash: { dashed: false, glyph: 'M105 96l5 5 9-10' },
  noNotifications: { dashed: false, glyph: 'M106 100h12M108 100v-5a4 4 0 0 1 8 0v5M110 104h4' },
  noFavorites: {
    dashed: true,
    glyph:
      'M112 88L114.1 93.2L119.6 93.5L115.3 97.1L116.7 102.5L112 99.5L107.3 102.5L108.7 97.1L104.4 93.5L109.9 93.2Z',
  },
  noActivity: { dashed: false, glyph: 'M105 96a7 7 0 1 0 14 0a7 7 0 1 0-14 0M112 92v4l3 2' },
  noContentTypes: { dashed: true, glyph: 'M112 89v14M105 96h14' },
  welcome: { dashed: false, glyph: 'M112 87q1.5 7.5 9 9q-7.5 1.5-9 9q-1.5-7.5-9-9q7.5-1.5 9-9z' },
} as const satisfies Record<IllustrationName, IllustrationArt>;

export const ILLUSTRATION_NAMES = Object.keys(ILLUSTRATIONS) as IllustrationName[];

@Component({
  selector: 'app-illustration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-illustration]': 'name()' },
  template: `
    <svg class="ct-illus" [attr.viewBox]="frame.viewBox" aria-hidden="true" focusable="false">
      <rect
        class="l3"
        [attr.x]="frame.back.x"
        [attr.y]="frame.back.y"
        [attr.width]="frame.back.width"
        [attr.height]="frame.back.height"
        [attr.rx]="frame.back.rx"
      />
      <rect
        class="l2"
        [attr.x]="frame.middle.x"
        [attr.y]="frame.middle.y"
        [attr.width]="frame.middle.width"
        [attr.height]="frame.middle.height"
        [attr.rx]="frame.middle.rx"
      />
      <path class="l1" [class.dashed]="art().dashed" [attr.d]="frame.front" />
      <circle
        class="acc"
        [attr.cx]="frame.disc.cx"
        [attr.cy]="frame.disc.cy"
        [attr.r]="frame.disc.r"
      />
      <path class="glyph" [attr.d]="art().glyph" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      max-inline-size: 100%;
    }
  `,
})
export class Illustration {
  readonly name = input.required<IllustrationName>();
  protected readonly frame = ILLUSTRATION_FRAME;
  protected readonly art = computed<IllustrationArt>(() => ILLUSTRATIONS[this.name()]);
}
