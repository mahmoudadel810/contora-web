import { Component, computed, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { toApiError } from '../api/api-error';

export class Loader {
  readonly loading = signal(false);
  readonly error = signal<unknown>(null);
  private seq = 0;

  async run<T>(task: () => Promise<T>, apply: (value: T) => void): Promise<boolean> {
    const seq = ++this.seq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const value = await task();
      if (seq !== this.seq) return false;
      apply(value);
      return true;
    } catch (error) {
      if (seq === this.seq) this.error.set(error);
      return false;
    } finally {
      if (seq === this.seq) this.loading.set(false);
    }
  }
}

@Component({
  selector: 'app-load-state',
  imports: [MatProgressBarModule, MatButtonModule, MatIconModule],
  template: `
    @if (loading()) {
      <mat-progress-bar mode="indeterminate" [attr.aria-label]="'Loading ' + what()" />
    } @else if (message(); as text) {
      <div class="failure-box" role="alert">
        <mat-icon>error_outline</mat-icon>
        <span class="text">Could not load {{ what() }}: {{ text }}</span>
        <button mat-stroked-button type="button" (click)="retry.emit()">
          <mat-icon>refresh</mat-icon> Retry
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    mat-progress-bar {
      margin: 4px 0 12px;
    }
    .failure-box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 12px 16px;
      margin-bottom: 16px;
      border-radius: 8px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
    .text {
      flex: 1;
      min-width: 200px;
    }
  `,
})
export class LoadState {
  readonly loading = input(false);
  readonly error = input<unknown>(null);
  readonly what = input('this page');
  readonly retry = output<void>();
  protected readonly message = computed(() => {
    const error = this.error();
    return error === null || error === undefined ? null : toApiError(error).message;
  });
}
