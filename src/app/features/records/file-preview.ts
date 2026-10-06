import { Component, effect, inject, input, OnDestroy, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { RecordsApi } from '../../core/api/records.api';
import type { FileRef } from '../../core/models';
import { toApiError } from '../../core/api/api-error';
import { FileSizePipe } from '../../core/ui/pipes';

export type PreviewKind = 'image' | 'pdf' | 'text' | 'none';

const TEXT_LIMIT = 256 * 1024;

export function previewKind(file: FileRef | null): PreviewKind {
  if (!file) return 'none';
  if (/^image\/(png|jpeg|gif|webp)$/.test(file.mimeType)) return 'image';
  if (file.mimeType === 'application/pdf') return 'pdf';
  if (/^text\//.test(file.mimeType) || /^application\/(json|xml)$/.test(file.mimeType))
    return 'text';
  return 'none';
}

const PREVIEW_TYPES: Partial<Record<PreviewKind, string>> = { pdf: 'application/pdf' };

export function previewBlob(blob: Blob, kind: PreviewKind): Blob {
  const type = PREVIEW_TYPES[kind];
  return type && blob.type !== type ? new Blob([blob], { type }) : blob;
}
@Component({
  selector: 'app-file-preview',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, FileSizePipe],
  template: `
    @switch (kind()) {
      @case ('none') {
        <p class="muted">
          No preview for {{ file()?.mimeType ?? 'this record' }}. Download the file to open it.
        </p>
      }
      @default {
        @if (failure()) {
          <p class="failure">{{ failure() }}</p>
        } @else if (loading()) {
          <mat-spinner diameter="32" />
        } @else {
          @switch (kind()) {
            @case ('image') {
              <img [src]="url()" [alt]="file()?.fileName" class="image" />
            }
            @case ('pdf') {
              <iframe [src]="url()" title="PDF preview" class="pdf"></iframe>
            }
            @case ('text') {
              <pre class="text">{{ text() }}</pre>
              @if (truncated()) {
                <p class="muted">
                  Showing the first {{ limit | fileSize }} of {{ file()?.size | fileSize }}.
                </p>
              }
            }
          }
        }
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .image {
      max-width: 100%;
      max-height: 70vh;
      display: block;
      margin: 0 auto;
    }
    .pdf {
      width: 100%;
      height: 70vh;
      border: 0;
    }
    .text {
      max-height: 60vh;
      overflow: auto;
      padding: 12px;
      margin: 0;
      background: var(--mat-sys-surface-container);
      border-radius: 8px;
      white-space: pre-wrap;
      word-break: break-word;
    }
  `,
})
export class FilePreview implements OnDestroy {
  readonly recordId = input.required<string>();
  readonly version = input.required<number | 'current'>();
  readonly file = input.required<FileRef | null>();
  private readonly records = inject(RecordsApi);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly limit = TEXT_LIMIT;
  protected readonly kind = signal<PreviewKind>('none');
  protected readonly loading = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly url = signal<SafeResourceUrl | null>(null);
  protected readonly text = signal('');
  protected readonly truncated = signal(false);
  private objectUrl: string | null = null;
  private seq = 0;

  constructor() {
    effect(() => {
      void this.load(this.recordId(), this.version(), this.file());
    });
  }

  ngOnDestroy(): void {
    this.seq++;
    this.release();
  }

  private async load(
    recordId: string,
    version: number | 'current',
    file: FileRef | null,
  ): Promise<void> {
    const seq = ++this.seq;
    const current = () => seq === this.seq;
    this.release();
    const kind = previewKind(file);
    this.kind.set(kind);
    this.failure.set(null);
    this.loading.set(false);
    if (kind === 'none') return;
    this.loading.set(true);
    try {
      const blob = await this.records.download(recordId, version);
      if (!current()) return;
      if (kind === 'text') {
        const text = await blob.slice(0, TEXT_LIMIT).text();
        if (!current()) return;
        this.truncated.set(blob.size > TEXT_LIMIT);
        this.text.set(text);
      } else {
        this.release();
        this.objectUrl = URL.createObjectURL(previewBlob(blob, kind));
        this.url.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.objectUrl));
      }
    } catch (error) {
      if (current()) this.failure.set(toApiError(error).message);
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  private release(): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.url.set(null);
  }
}
