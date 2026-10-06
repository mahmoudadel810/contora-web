import { DatePipe } from '@angular/common';
import {
  afterNextRender,
  Component,
  type ElementRef,
  inject,
  Injector,
  OnDestroy,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DomSanitizer, Meta, type SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { toApiError } from '../../core/api/api-error';
import { PublicShareApi } from '../../core/api/public-share.api';
import type { PublicShareResolution, PublicShareView } from '../../core/api/share-links.models';
import { BRAND } from '../../core/brand';
import { BrandMark } from '../../core/ui/brand-mark';
import { saveBlob } from '../../core/ui/files';
import { FileSizePipe } from '../../core/ui/pipes';
import { previewBlob, previewKind, type PreviewKind } from '../records/file-preview';
import { fileTypeLabel } from './file-type-label';
import { shareErrorMessage } from './share-messages';
import { tokenFromHash } from './share-token';

export type PublicShareState =
  | { kind: 'loading' }
  | { kind: 'not-found'; message: string }
  | { kind: 'failed'; message: string }
  | { kind: 'password' }
  | { kind: 'ready'; file: PublicShareView };

export const SHARE_NOT_FOUND = 'Share link not found';

const TEXT_LIMIT = 256 * 1024;

const NO_PREVIEW = 'No preview right now. Download the file to open it.';

function previewKindOf(mimeType: string): PreviewKind {
  return previewKind({ fileName: '', size: 0, mimeType, sha256: '' });
}

function isPasswordRequired(error: unknown): boolean {
  const apiError = toApiError(error);
  return apiError.status === 403 && apiError.code === 'SHARE_LINK_PASSWORD_REQUIRED';
}

@Component({
  selector: 'app-public-share-page',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    BrandMark,
    FileSizePipe,
  ],
  template: `
    <header class="brand">
      <app-brand-mark [size]="28" />
      <span class="brand-name">{{ brandName }}</span>
    </header>
    <main class="main" id="main-content">
      <section class="card" aria-labelledby="share-heading">
        @switch (state().kind) {
          @case ('loading') {
            <mat-spinner diameter="40" aria-label="Opening the shared file" />
            <h1 id="share-heading" class="cdk-visually-hidden">Opening the shared file</h1>
          }
          @case ('not-found') {
            <mat-icon class="big" aria-hidden="true">link_off</mat-icon>
            <h1 id="share-heading" #heading tabindex="-1">{{ message() }}</h1>
            <p class="secondary">
              The link may have expired or been revoked. Ask the person who shared it for a new one.
            </p>
          }
          @case ('failed') {
            <mat-icon class="big" aria-hidden="true">cloud_off</mat-icon>
            <h1 id="share-heading" #heading tabindex="-1">Could not open the link</h1>
            <p class="secondary" role="alert">{{ message() }}</p>
            <button mat-flat-button type="button" (click)="open()">
              <mat-icon>refresh</mat-icon> Try again
            </button>
          }
          @case ('password') {
            <mat-icon class="big" aria-hidden="true">lock</mat-icon>
            <h1 id="share-heading" #heading tabindex="-1">This file is protected</h1>
            <p class="secondary">Enter the password you were given with the link.</p>
            <form class="unlock" [formGroup]="unlockForm" (ngSubmit)="unlock()">
              <mat-form-field appearance="outline" class="password">
                <mat-label>Password</mat-label>
                <input
                  matInput
                  [type]="showPassword() ? 'text' : 'password'"
                  formControlName="password"
                  autocomplete="off"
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
              </mat-form-field>
              @if (passwordError(); as text) {
                <p class="failure" role="alert">{{ text }}</p>
              }
              <button mat-flat-button type="submit" [disabled]="busy()">
                <mat-icon>lock_open</mat-icon> Open
              </button>
            </form>
          }
          @case ('ready') {
            @if (file(); as f) {
              <mat-icon class="big file-icon" aria-hidden="true">description</mat-icon>
              <h1 id="share-heading" #heading tabindex="-1" class="file-name">{{ f.fileName }}</h1>
              <p class="secondary">
                {{ f.size | fileSize }}
                @if (typeLabel(f.mimeType); as type) {
                  · {{ type }}
                }
              </p>
              <p class="secondary">
                Shared by {{ f.sharedByName }} · expires {{ f.expiresAt | date: 'medium' }}
              </p>
              <button mat-flat-button type="button" (click)="download()" [disabled]="busy()">
                <mat-icon>download</mat-icon> Download
              </button>
              @if (downloadError(); as text) {
                <p class="failure" role="alert">{{ text }}</p>
              }
              @if (preview() !== 'none') {
                <div class="preview" aria-label="Preview" role="region">
                  @if (previewError(); as text) {
                    <p class="secondary">{{ text }}</p>
                  } @else if (previewUrl(); as url) {
                    @if (preview() === 'image') {
                      <img [src]="url" [alt]="f.fileName" />
                    } @else {
                      <iframe [src]="url" [title]="'Preview of ' + f.fileName"></iframe>
                    }
                  } @else if (previewText() !== null) {
                    <pre>{{ previewText() }}</pre>
                  } @else {
                    <mat-spinner diameter="32" aria-label="Loading the preview" />
                  }
                </div>
              }
            }
          }
        }
      </section>
    </main>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-block-size: 100dvh;
      background: var(--ct-color-bg);
      color: var(--ct-color-text);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: var(--ct-space-2);
      padding-block: var(--ct-space-4);
      padding-inline: var(--ct-space-5);
    }
    .brand-name {
      font: var(--ct-font-section);
      letter-spacing: var(--ct-tracking-section);
    }
    .main {
      flex: 1;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      padding-block: var(--ct-space-6) var(--ct-space-12);
      padding-inline: var(--ct-space-4);
    }
    .card {
      box-sizing: border-box;
      inline-size: 100%;
      max-inline-size: 40rem;
      min-inline-size: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--ct-space-3);
      padding: var(--ct-space-8) var(--ct-space-6);
      text-align: center;
      background: var(--ct-color-surface);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-lg);
    }
    h1 {
      margin: 0;
      font: var(--ct-font-title);
      overflow-wrap: anywhere;
    }
    .secondary {
      margin: 0;
      color: var(--ct-color-text-secondary);
      overflow-wrap: anywhere;
    }
    .big {
      inline-size: 48px;
      block-size: 48px;
      font-size: 48px;
      color: var(--ct-color-text-secondary);
    }
    .file-icon {
      color: var(--ct-color-primary);
    }
    .unlock {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: var(--ct-space-2);
      inline-size: 100%;
      max-inline-size: 22rem;
    }
    .failure {
      margin: 0;
      color: var(--ct-color-danger);
    }
    .preview {
      inline-size: 100%;
      margin-block-start: var(--ct-space-3);
    }
    .preview img {
      display: block;
      max-inline-size: 100%;
      max-block-size: 70vh;
      margin-inline: auto;
    }
    .preview iframe {
      inline-size: 100%;
      block-size: 70vh;
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
    }
    .preview pre {
      margin: 0;
      max-block-size: 60vh;
      overflow: auto;
      padding: var(--ct-space-3);
      text-align: start;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      background: var(--ct-color-surface-sunken);
      border-radius: var(--ct-radius-md);
    }
  `,
})
export class PublicSharePage implements OnInit, OnDestroy {
  private readonly api = inject(PublicShareApi);
  private readonly meta = inject(Meta);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly token = tokenFromHash(inject(ActivatedRoute).snapshot.fragment ?? '');

  protected readonly brandName = BRAND.name;
  protected readonly typeLabel = fileTypeLabel;
  protected readonly state = signal<PublicShareState>({ kind: 'loading' });
  protected readonly message = signal('');
  protected readonly file = signal<PublicShareView | null>(null);
  protected readonly busy = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly passwordError = signal<string | null>(null);
  protected readonly downloadError = signal<string | null>(null);
  protected readonly preview = signal<PreviewKind>('none');
  protected readonly previewUrl = signal<SafeResourceUrl | null>(null);
  protected readonly previewText = signal<string | null>(null);
  protected readonly previewError = signal<string | null>(null);
  protected readonly unlockForm = new FormGroup({
    password: new FormControl('', { nonNullable: true }),
  });

  private readonly access = signal<string | null>(null);
  private objectUrl: string | null = null;
  private previewSeq = 0;
  private destroyed = false;

  ngOnInit(): void {
    this.meta.updateTag({ name: 'robots', content: 'noindex' });
    void this.open();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.meta.removeTag("name='robots'");
    this.releasePreview();
    this.access.set(null);
  }

  protected async open(): Promise<void> {
    if (!this.token) {
      this.show({ kind: 'not-found', message: SHARE_NOT_FOUND });
      return;
    }
    this.show({ kind: 'loading' });
    let resolution: PublicShareResolution;
    try {
      resolution = await this.api.resolve(this.token, this.access() ?? undefined);
    } catch (error) {
      if (!this.destroyed) this.fail(error);
      return;
    }
    if (this.destroyed) return;
    if (resolution.passwordRequired) this.show({ kind: 'password' });
    else this.ready(resolution);
  }

  protected async unlock(): Promise<void> {
    const token = this.token;
    if (!token || this.busy()) return;
    const password = this.unlockForm.controls.password.value;
    if (!password) {
      this.passwordError.set('Enter the password.');
      return;
    }
    this.busy.set(true);
    this.passwordError.set(null);
    try {
      const result = await this.api.unlock(token, password);
      if (this.destroyed) return;
      this.access.set(result.access);
      this.unlockForm.reset();
      this.ready(result.file);
      this.focusHeading();
    } catch (error) {
      if (this.destroyed) return;
      const apiError = toApiError(error);
      if (apiError.status === 404)
        this.show({ kind: 'not-found', message: shareErrorMessage(error) });
      else this.passwordError.set(shareErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async download(): Promise<void> {
    const token = this.token;
    const file = this.file();
    if (!token || !file || this.busy()) return;
    this.busy.set(true);
    this.downloadError.set(null);
    try {
      const blob = await this.api.content(token, this.access() ?? undefined, 'attachment');
      if (!this.destroyed) saveBlob(blob, file.fileName);
    } catch (error) {
      if (this.destroyed) return;
      if (isPasswordRequired(error)) this.askPasswordAgain(error);
      else if (toApiError(error).status === 404) this.fail(error);
      else this.downloadError.set(shareErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  private ready(file: PublicShareView): void {
    this.show({ kind: 'ready', file });
    const kind = file.inlinePreview ? previewKindOf(file.mimeType) : 'none';
    this.preview.set(kind);
    if (kind !== 'none') void this.loadPreview(kind);
  }

  private async loadPreview(kind: PreviewKind): Promise<void> {
    const token = this.token;
    if (!token) return;
    const seq = ++this.previewSeq;
    const current = () => !this.destroyed && seq === this.previewSeq;
    try {
      const blob = await this.api.content(token, this.access() ?? undefined, 'inline');
      if (!current()) return;
      if (previewKindOf(blob.type) !== kind) {
        this.previewError.set(NO_PREVIEW);
        return;
      }
      if (kind === 'text') {
        const text = await blob.slice(0, TEXT_LIMIT).text();
        if (current()) this.previewText.set(text);
        return;
      }
      this.objectUrl = URL.createObjectURL(previewBlob(blob, kind));
      this.previewUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.objectUrl));
    } catch (error) {
      if (!current()) return;
      if (isPasswordRequired(error)) this.askPasswordAgain(error);
      else this.previewError.set(NO_PREVIEW);
    }
  }

  private askPasswordAgain(error: unknown): void {
    this.access.set(null);
    this.show({ kind: 'password' });
    this.passwordError.set(shareErrorMessage(error));
    this.focusHeading();
  }

  private focusHeading(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }

  private fail(error: unknown): void {
    const apiError = toApiError(error);
    if (apiError.status === 404)
      this.show({ kind: 'not-found', message: shareErrorMessage(error) });
    else this.show({ kind: 'failed', message: shareErrorMessage(error) });
  }

  private show(state: PublicShareState): void {
    if (state.kind !== 'ready') {
      this.releasePreview();
      this.preview.set('none');
      this.file.set(null);
    } else {
      this.file.set(state.file);
    }
    this.message.set('message' in state ? state.message : '');
    this.downloadError.set(null);
    this.passwordError.set(null);
    this.state.set(state);
  }

  private releasePreview(): void {
    this.previewSeq++;
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.previewUrl.set(null);
    this.previewText.set(null);
    this.previewError.set(null);
  }
}
