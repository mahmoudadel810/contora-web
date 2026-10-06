import { Component, inject, Injectable } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

export interface PromptOptions {
  title: string;
  label: string;
  value?: string;
  confirmLabel?: string;
  required?: boolean;
  maxLength?: number;
}

@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>{{ data.message }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button [mat-dialog-close]="false">Cancel</button>
      <button mat-flat-button [class.danger]="data.danger" [mat-dialog-close]="true">
        {{ data.confirmLabel ?? 'Confirm' }}
      </button>
    </mat-dialog-actions>
  `,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmOptions>(MAT_DIALOG_DATA);
}

@Component({
  selector: 'app-prompt-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <mat-form-field appearance="outline" class="full-width">
        <mat-label>{{ data.label }}</mat-label>
        <input matInput [formControl]="value" (keydown.enter)="submit()" />
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button (click)="submit()" [disabled]="value.invalid">
        {{ data.confirmLabel ?? 'Save' }}
      </button>
    </mat-dialog-actions>
  `,
})
export class PromptDialog {
  protected readonly data = inject<PromptOptions>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PromptDialog, string | undefined>);
  protected readonly value = new FormControl(this.data.value ?? '', {
    nonNullable: true,
    validators: [
      ...(this.data.required === false ? [] : [Validators.required]),
      Validators.maxLength(this.data.maxLength ?? 200),
    ],
  });

  protected submit(): void {
    if (this.value.valid) this.ref.close(this.value.value.trim());
  }
}

@Injectable({ providedIn: 'root' })
export class Dialogs {
  private readonly dialog = inject(MatDialog);

  async confirm(options: ConfirmOptions): Promise<boolean> {
    const ref = this.dialog.open(ConfirmDialog, { data: options, width: '440px' });
    return (await firstValueFrom(ref.afterClosed())) === true;
  }

  prompt(options: PromptOptions): Promise<string | undefined> {
    const ref = this.dialog.open<PromptDialog, PromptOptions, string | undefined>(PromptDialog, {
      data: options,
      width: '440px',
    });
    return firstValueFrom(ref.afterClosed());
  }
}
