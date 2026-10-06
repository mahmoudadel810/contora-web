import { Clipboard } from '@angular/cdk/clipboard';
import {
  afterNextRender,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  type ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ShareLinksApi } from '../../core/api/share-links.api';
import type { CreateShareLinkInput, ShareLinkView } from '../../core/api/share-links.models';
import { applyFieldErrors } from '../../core/ui/form-errors';
import { NotifyService } from '../../core/ui/notify.service';
import {
  expiryFor,
  MAX_EXPIRY_DAYS,
  PRESET_DAYS,
  type CustomExpiryError,
  validateCustomExpiry,
  validateSharePassword,
} from './expiry';
import { customExpiryMessage, shareErrorMessage, sharePasswordMessage } from './share-messages';

export interface ShareDialogData {
  recordId: string;
  fileName: string;
  maxDays?: number;
}

type Preset = (typeof PRESET_DAYS)[number] | 'custom';

const DAY_MS = 24 * 60 * 60 * 1000;

export function effectiveMaxDays(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return MAX_EXPIRY_DAYS;
  return Math.min(MAX_EXPIRY_DAYS, Math.max(1, Math.floor(value)));
}

export function presetsWithin(maxDays: number): { presets: number[]; initial: number } {
  const presets = PRESET_DAYS.filter((days) => days <= maxDays);
  const initial = presets.includes(7) ? 7 : presets[presets.length - 1];
  return { presets, initial };
}

export function validateExpiryWithin(
  date: Date,
  now: Date,
  maxDays: number,
): CustomExpiryError | null {
  const error = validateCustomExpiry(date, now);
  if (error) return error;
  return date.getTime() > now.getTime() + maxDays * DAY_MS ? 'too-far' : null;
}

export function localDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function customExpiry(day: string, now: Date): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return new Date(Number.NaN);
  const [year, month, date] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const result = new Date(
    year,
    month,
    date,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    now.getMilliseconds(),
  );
  return result.getMonth() === month && result.getDate() === date ? result : new Date(Number.NaN);
}

export function clampExpiry(date: Date, now: Date, maxDays: number): Date {
  const limit = now.getTime() + maxDays * DAY_MS;
  return date.getTime() > limit ? new Date(limit) : date;
}

export function validateCustomDay(
  day: string,
  now: Date,
  maxDays: number,
): CustomExpiryError | null {
  const date = customExpiry(day, now);
  const error = validateExpiryWithin(clampExpiry(date, now, maxDays), now, maxDays);
  if (error) return error;
  return day > localDateString(new Date(now.getTime() + maxDays * DAY_MS)) ? 'too-far' : null;
}

export function shareLinkInput(expiresAt: string, password: string): CreateShareLinkInput {
  return password ? { expiresAt, password } : { expiresAt };
}

@Component({
  selector: 'app-share-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatRadioModule,
    MatTooltipModule,
  ],
  template: `
    <h2 mat-dialog-title>Share “{{ data.fileName }}”</h2>
    @if (created(); as link) {
      <mat-dialog-content class="stack">
        <p class="ct-banner info" role="status">
          <mat-icon aria-hidden="true">link</mat-icon>
          <span>Link created. Copy it now: it will not be shown again.</span>
        </p>
        <div class="url-row">
          <mat-form-field appearance="outline" class="url">
            <mat-label>Share link</mat-label>
            <input matInput readonly #urlInput [value]="link.url" (focus)="selectAll($event)" />
          </mat-form-field>
          <button mat-flat-button type="button" (click)="copy(link.url)">
            <mat-icon>content_copy</mat-icon> Copy
          </button>
        </div>
        <p class="muted">
          Anyone with the link can open it — no account needed. To pass it on again later, create a
          new link.
        </p>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="done()">Done</button>
      </mat-dialog-actions>
    } @else {
      <form [formGroup]="form" (ngSubmit)="submit()">
        <mat-dialog-content class="stack">
          <p class="ct-banner info">
            <mat-icon aria-hidden="true">public</mat-icon>
            <span>Anyone with the link can open it — no account needed.</span>
          </p>
          <fieldset class="expiry">
            <legend id="share-expiry-label">Link expires after</legend>
            <mat-radio-group
              formControlName="preset"
              aria-labelledby="share-expiry-label"
              class="presets"
            >
              @for (days of presets; track days) {
                <mat-radio-button [value]="days">{{
                  days === 1 ? '1 day' : days + ' days'
                }}</mat-radio-button>
              }
              <mat-radio-button value="custom">Custom date</mat-radio-button>
            </mat-radio-group>
            @if (form.controls.preset.value === 'custom') {
              <mat-form-field appearance="outline">
                <mat-label>Expiry date</mat-label>
                <input
                  matInput
                  type="date"
                  formControlName="customDate"
                  [min]="minDate"
                  [max]="maxDate"
                />
                <mat-hint>Up to {{ maxDays === 1 ? '1 day' : maxDays + ' days' }} ahead</mat-hint>
                <mat-error>{{ message(form.controls.customDate) }}</mat-error>
              </mat-form-field>
            }
            @if (expiryError()) {
              <p class="failure" role="alert">{{ expiryError() }}</p>
            }
          </fieldset>
          <mat-form-field appearance="outline">
            <mat-label>Password (optional)</mat-label>
            <input
              matInput
              [type]="showPassword() ? 'text' : 'password'"
              formControlName="password"
              autocomplete="new-password"
            />
            <button
              mat-icon-button
              matSuffix
              type="button"
              (click)="showPassword.set(!showPassword())"
              [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
              [attr.aria-pressed]="showPassword()"
              [matTooltip]="showPassword() ? 'Hide password' : 'Show password'"
            >
              <mat-icon>{{ showPassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
            </button>
            <mat-hint>At least 8 characters. Send it separately from the link.</mat-hint>
            <mat-error>{{ message(form.controls.password) }}</mat-error>
          </mat-form-field>
          @if (failure(); as text) {
            <p class="failure" role="alert">{{ text }}</p>
          }
        </mat-dialog-content>
        <mat-dialog-actions align="end">
          <button mat-button type="button" mat-dialog-close>Cancel</button>
          <button mat-flat-button type="submit" [disabled]="busy()">
            <mat-icon>add_link</mat-icon> Create link
          </button>
        </mat-dialog-actions>
      </form>
    }
  `,
  styles: `
    .expiry {
      border: 0;
      margin: 0;
      padding: 0;
      min-inline-size: 0;
    }
    legend {
      padding: 0;
      margin-block-end: var(--ct-space-1);
      font: var(--ct-font-body-strong);
    }
    .presets {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--ct-space-2);
      margin-block-end: var(--ct-space-2);
    }
    .url-row {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--ct-space-2);
    }
    .url {
      flex: 1 1 16rem;
      min-inline-size: 0;
    }
    .url-row > button {
      margin-block-start: var(--ct-space-2);
    }
    .ct-banner {
      margin: 0;
    }
  `,
})
export class ShareDialog {
  protected readonly data = inject<ShareDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ShareDialog, ShareLinkView | undefined>);
  private readonly api = inject(ShareLinksApi);
  private readonly clipboard = inject(Clipboard);
  private readonly notify = inject(NotifyService);
  private readonly injector = inject(Injector);
  private readonly urlInput = viewChild<ElementRef<HTMLInputElement>>('urlInput');

  protected readonly maxDays = effectiveMaxDays(this.data.maxDays);
  private readonly choices = presetsWithin(this.maxDays);
  protected readonly presets = this.choices.presets;
  protected readonly minDate = localDateString(new Date(Date.now() + DAY_MS));
  protected readonly maxDate = localDateString(new Date(Date.now() + this.maxDays * DAY_MS));

  protected readonly form = inject(FormBuilder).nonNullable.group({
    preset: [this.choices.initial as Preset],
    customDate: ['', [(control: AbstractControl) => this.checkCustomDate(control)]],
    password: ['', [checkPassword]],
  });
  protected readonly showPassword = signal(false);
  protected readonly busy = signal(false);
  protected readonly expiryError = signal('');
  protected readonly failure = signal<string | null>(null);
  protected readonly created = signal<{ url: string; view: ShareLinkView } | null>(null);

  constructor() {
    this.form.controls.preset.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.expiryError.set('');
      this.form.controls.customDate.updateValueAndValidity();
    });
    inject(DestroyRef).onDestroy(() => this.created.set(null));
  }

  protected message(control: AbstractControl): string {
    const errors = control.errors;
    if (!control.touched || !errors) return '';
    return typeof errors['server'] === 'string' ? errors['server'] : (errors['share'] ?? '');
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy()) return;
    const { preset, customDate, password } = this.form.getRawValue();
    const now = new Date();
    const expiresAt =
      preset === 'custom'
        ? clampExpiry(customExpiry(customDate, now), now, this.maxDays).toISOString()
        : expiryFor(preset, now);
    this.busy.set(true);
    this.failure.set(null);
    this.expiryError.set('');
    this.ref.disableClose = true;
    try {
      const { url, ...view } = await this.api.create(
        this.data.recordId,
        shareLinkInput(expiresAt, password),
      );
      this.created.set({ url, view });
      afterNextRender(() => this.urlInput()?.nativeElement.focus(), { injector: this.injector });
    } catch (error) {
      this.ref.disableClose = false;
      const apiError = applyFieldErrors(this.form, error);
      if (apiError.code === 'SHARE_LINK_EXPIRY_INVALID')
        this.expiryError.set(shareErrorMessage(error));
      else this.failure.set(shareErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected copy(url: string): void {
    if (this.clipboard.copy(url)) this.notify.success('Link copied');
    else this.notify.info('Could not copy. Select the link and copy it by hand.');
  }

  protected selectAll(event: FocusEvent): void {
    (event.target as HTMLInputElement | null)?.select();
  }

  protected done(): void {
    this.ref.close(this.created()?.view);
  }

  private checkCustomDate(control: AbstractControl): ValidationErrors | null {
    if (control.parent?.get('preset')?.value !== 'custom') return null;
    const error = validateCustomDay(String(control.value ?? ''), new Date(), this.maxDays);
    return error ? { share: customExpiryMessage(error, this.maxDays) } : null;
  }
}

function checkPassword(control: AbstractControl): ValidationErrors | null {
  const error = validateSharePassword(control.value as string);
  return error ? { share: sharePasswordMessage(error) } : null;
}
