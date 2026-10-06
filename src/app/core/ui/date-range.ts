import { A11yModule } from '@angular/cdk/a11y';
import { CdkListbox, CdkOption } from '@angular/cdk/listbox';
import { OverlayModule, type ConnectedPosition } from '@angular/cdk/overlay';
import {
  afterNextRender,
  Component,
  computed,
  Directive,
  ElementRef,
  forwardRef,
  inject,
  Injectable,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
  type ControlValueAccessor,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { DateAdapter, MAT_DATE_FORMATS, NativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldControl, MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  DATE_PRESETS,
  describeRange,
  isoLocalDay,
  NO_RANGE,
  parseLocalDay,
  presetOf,
  presetRange,
  type DatePreset,
  type DateRangeValue,
  type DayClock,
} from './date-presets';

@Injectable()
export class LocalDayDateAdapter extends NativeDateAdapter {
  override parse(value: unknown, parseFormat?: unknown): Date | null {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
      return parseLocalDay(value.trim()) ?? this.invalid();
    }
    return super.parse(value, parseFormat);
  }
}

let nextId = 0;

@Directive({
  selector: 'button[appFieldButton]',
  providers: [{ provide: MatFormFieldControl, useExisting: FieldButton }],
  host: {
    '[id]': 'id',
    '[disabled]': 'disabled()',
    '[attr.aria-describedby]': 'describedBy() || null',
    '(focus)': 'focused.set(true)',
    '(blur)': 'focused.set(false)',
  },
})
export class FieldButton implements MatFormFieldControl<string> {
  private readonly element = inject<ElementRef<HTMLButtonElement>>(ElementRef);
  readonly id = `app-field-button-${nextId++}`;
  readonly ngControl = null;
  readonly focused = signal(false);
  readonly empty = false;
  readonly shouldLabelFloat = true;
  readonly required = false;
  readonly errorState = false;
  readonly controlType = 'app-field-button';
  readonly disableAutomaticLabeling = true;
  readonly disabled = input(false);
  protected readonly describedBy = signal('');

  setDescribedByIds(ids: string[]): void {
    this.describedBy.set(ids.join(' '));
  }

  onContainerClick(event: MouseEvent): void {
    if (!this.element.nativeElement.contains(event.target as Node)) {
      this.element.nativeElement.click();
    }
  }
}

type Choice = DatePreset | 'custom';

@Component({
  selector: 'app-date-range',
  imports: [
    A11yModule,
    CdkListbox,
    CdkOption,
    FieldButton,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatTooltipModule,
    OverlayModule,
    ReactiveFormsModule,
  ],
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DateRange), multi: true },
    { provide: DateAdapter, useClass: LocalDayDateAdapter },
  ],
  template: `
    <mat-form-field appearance="outline" class="field" #field>
      <mat-label>{{ label() }}</mat-label>
      <mat-icon matIconPrefix aria-hidden="true">calendar_month</mat-icon>
      <button
        #trigger
        appFieldButton
        type="button"
        class="trigger"
        [disabled]="disabled()"
        [attr.aria-label]="label() + ': ' + text()"
        aria-haspopup="dialog"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? panelId : null"
        (click)="toggle()"
        (keydown.arrowdown)="show($event)"
      >
        <span class="text">{{ text() }}</span>
        <mat-icon class="caret" aria-hidden="true">arrow_drop_down</mat-icon>
      </button>
      @if (allowAnyTime() && !isEmpty()) {
        <button
          mat-icon-button
          matIconSuffix
          type="button"
          class="clear"
          aria-label="Clear dates"
          matTooltip="Clear dates"
          [disabled]="disabled()"
          (click)="clear($event)"
        >
          <mat-icon>close</mat-icon>
        </button>
      }
    </mat-form-field>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="field.getConnectedOverlayOrigin()"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      (backdropClick)="close()"
      (overlayKeydown)="onPanelKeydown($event)"
      (detach)="open.set(false)"
    >
      <div
        class="panel"
        role="dialog"
        [id]="panelId"
        [attr.aria-label]="label() + ' dates'"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
      >
        <ul class="presets" cdkListbox [cdkListboxValue]="[chosen()]" aria-label="Date presets">
          @for (preset of presets(); track preset.key) {
            <li
              class="preset"
              tabindex="0"
              [cdkOption]="preset.key"
              [cdkOptionTypeaheadLabel]="preset.label"
              (click)="choose(preset.key)"
              (keydown.enter)="choose(preset.key)"
              (keyup.space)="choose(preset.key)"
            >
              <mat-icon class="check" aria-hidden="true">check</mat-icon>
              <span class="label">{{ preset.label }}</span>
            </li>
          }
        </ul>
        @if (chosen() === 'custom') {
          <div class="custom" [formGroup]="custom">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="custom-field">
              <mat-label>Custom range</mat-label>
              <mat-date-range-input [rangePicker]="picker">
                <input
                  matStartDate
                  formControlName="start"
                  aria-label="From"
                  placeholder="From"
                  #start
                />
                <input matEndDate formControlName="end" aria-label="To" placeholder="To" />
              </mat-date-range-input>
              <mat-datepicker-toggle matIconSuffix [for]="picker" />
              <mat-date-range-picker #picker />
              <mat-hint>Type a day as {{ example }} or yyyy-mm-dd</mat-hint>
            </mat-form-field>
            <button mat-flat-button type="button" class="done" (click)="close()">Done</button>
          </div>
        }
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: inline-block;
      inline-size: 17rem;
      max-inline-size: 100%;
      vertical-align: top;
    }
    .field {
      inline-size: 100%;
    }
    .trigger {
      display: flex;
      align-items: center;
      gap: var(--ct-space-1);
      inline-size: 100%;
      min-block-size: 24px;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .trigger:focus {
      outline: none;
    }
    .trigger:disabled {
      cursor: default;
      color: var(--ct-color-text-disabled);
    }
    .text {
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .caret {
      flex: none;
      color: var(--ct-color-text-secondary);
    }
    .panel {
      box-sizing: border-box;
      inline-size: min(22rem, calc(100vw - 2 * var(--ct-space-2)));
      max-block-size: calc(100vh - 2 * var(--ct-space-4));
      overflow: auto;
      padding: var(--ct-space-2);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface-raised);
      color: var(--ct-color-text);
      box-shadow: var(--ct-elevation-3);
    }
    @media (prefers-reduced-motion: no-preference) {
      .panel {
        animation: ct-range-in 120ms ease-out;
      }
    }
    @keyframes ct-range-in {
      from {
        opacity: 0;
        transform: translateY(-4px);
      }
    }
    .presets {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .preset {
      display: flex;
      align-items: center;
      gap: var(--ct-space-2);
      min-block-size: 40px;
      padding-inline: var(--ct-space-2) var(--ct-space-3);
      border-radius: var(--ct-radius-sm);
      font: var(--ct-font-body);
      cursor: pointer;
    }
    .preset:hover {
      background: var(--ct-color-surface-hover);
    }
    .preset:focus-visible {
      outline: 2px solid var(--ct-color-focus);
      outline-offset: -2px;
    }
    .preset[aria-selected='true'] {
      background: var(--ct-color-primary-soft);
      color: var(--ct-color-on-primary-soft);
      font-weight: 600;
    }
    .check {
      visibility: hidden;
      font-size: 20px;
      inline-size: 20px;
      block-size: 20px;
    }
    .preset[aria-selected='true'] .check {
      visibility: visible;
    }
    .custom {
      display: grid;
      gap: var(--ct-space-2);
      margin-block-start: var(--ct-space-2);
      padding-block-start: var(--ct-space-3);
      border-block-start: 1px solid var(--ct-color-border);
    }
    .custom-field {
      inline-size: 100%;
    }
    .done {
      justify-self: end;
    }
    @media (max-width: 599.98px) {
      .panel {
        inline-size: calc(100vw - 2 * var(--ct-space-2));
      }
    }
  `,
})
export class DateRange implements ControlValueAccessor {
  readonly label = input('Date');
  readonly allowAnyTime = input(true);
  readonly utcDays = input(false);

  protected readonly value = signal<DateRangeValue>({ ...NO_RANGE });
  protected readonly open = signal(false);
  protected readonly disabled = signal(false);
  private readonly customPicked = signal(false);
  private readonly picked = signal<DatePreset | null>(null);
  private readonly clock = computed<DayClock>(() => (this.utcDays() ? 'utc' : 'local'));
  protected readonly panelId = `app-date-range-panel-${nextId++}`;
  protected readonly presets = computed<readonly { key: Choice; label: string }[]>(() => [
    ...DATE_PRESETS.filter((p) => this.allowAnyTime() || p.key !== 'any'),
    { key: 'custom', label: 'Custom…' },
  ]);
  protected readonly chosen = computed<Choice>(() =>
    this.customPicked()
      ? 'custom'
      : (presetOf(this.value(), new Date(), this.clock(), this.picked()) ?? 'custom'),
  );
  protected readonly text = computed(() =>
    describeRange(this.value(), new Date(), this.clock(), this.picked()),
  );
  protected readonly isEmpty = computed(() => !this.value().from && !this.value().to);
  protected readonly custom = new FormGroup({
    start: new FormControl<Date | null>(null),
    end: new FormControl<Date | null>(null),
  });
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  ];
  protected readonly example: string;

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly startInput = viewChild<ElementRef<HTMLInputElement>>('start');
  private readonly injector = inject(Injector);
  private onChange: (value: DateRangeValue) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    const adapter = inject<DateAdapter<Date>>(DateAdapter);
    this.example = adapter.format(new Date(), inject(MAT_DATE_FORMATS).display.dateInput);
    this.custom.valueChanges.pipe(takeUntilDestroyed()).subscribe(({ start, end }) => {
      this.customPicked.set(true);
      this.picked.set(null);
      this.set({
        from: start && !isNaN(start.getTime()) ? isoLocalDay(start) : '',
        to: end && !isNaN(end.getTime()) ? isoLocalDay(end) : '',
      });
    });
  }

  writeValue(value: DateRangeValue | null | undefined): void {
    const range = { from: value?.from ?? '', to: value?.to ?? '' };
    this.value.set(range);
    this.customPicked.set(false);
    this.syncCustom(range);
  }

  registerOnChange(fn: (value: DateRangeValue) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  protected toggle(): void {
    if (this.open()) this.close();
    else this.open.set(true);
  }

  protected show(event: Event): void {
    event.preventDefault();
    this.open.set(true);
  }

  protected choose(choice: Choice): void {
    if (choice === 'custom') {
      this.customPicked.set(true);
      afterNextRender(() => this.startInput()?.nativeElement.focus(), { injector: this.injector });
      return;
    }
    const range = presetRange(choice, new Date(), this.clock());
    this.picked.set(choice);
    this.syncCustom(range);
    this.set(range);
    this.close();
  }

  protected clear(event: Event): void {
    event.stopPropagation();
    this.syncCustom(NO_RANGE);
    this.set({ ...NO_RANGE });
    this.customPicked.set(false);
    this.picked.set(null);
    this.focusTrigger();
  }

  protected onPanelKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      this.close();
    }
  }

  protected close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.customPicked.set(false);
    this.onTouched();
    this.focusTrigger();
  }

  private set(range: DateRangeValue): void {
    if (!this.allowAnyTime() && !range.from && !range.to) return;
    const current = this.value();
    if (current.from === range.from && current.to === range.to) return;
    this.value.set(range);
    this.onChange(range);
  }

  private syncCustom(range: DateRangeValue): void {
    this.custom.setValue(
      { start: parseLocalDay(range.from), end: parseLocalDay(range.to) },
      { emitEvent: false },
    );
  }

  private focusTrigger(): void {
    afterNextRender(() => this.trigger().nativeElement.focus(), { injector: this.injector });
  }
}
