import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MembersApi } from '../../core/api/admin.api';
import type { Invitation, Role } from '../../core/models';
import { applyFieldErrors, errorText } from '../../core/ui/form-errors';
import { NotifyService } from '../../core/ui/notify.service';

export interface InviteDialogData {
  email?: string;
  role?: Role;
  rejoining?: string;
}

@Component({
  selector: 'app-invite-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ data.rejoining ? 'Re-invite ' + data.rejoining : 'Invite someone' }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content class="stack">
        @if (data.rejoining) {
          <p class="note">
            They get their account back when they accept, with the role chosen here and a name and
            password they choose again. Their records and comments are still theirs; their
            favorites, recently viewed records, saved searches and notifications start empty.
          </p>
        }
        <mat-form-field appearance="outline">
          <mat-label>Email</mat-label>
          <input matInput type="email" formControlName="email" cdkFocusInitial />
          <mat-error>{{ error('email', 'Email') }}</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Role</mat-label>
          <mat-select formControlName="role">
            <mat-option value="member">Member</mat-option>
            <mat-option value="admin">Admin</mat-option>
          </mat-select>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="busy()">
          <mat-icon>send</mat-icon> Create invitation
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .note {
      margin-top: 0;
    }
  `,
})
export class InviteDialog {
  protected readonly data =
    inject<InviteDialogData | null>(MAT_DIALOG_DATA, { optional: true }) ?? {};
  private readonly ref = inject(MatDialogRef<InviteDialog, Invitation | undefined>);
  private readonly api = inject(MembersApi);
  private readonly notify = inject(NotifyService);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: [this.data.email ?? '', [Validators.required, Validators.email]],
    role: [this.data.role ?? ('member' as Role)],
  });
  protected readonly busy = signal(false);

  protected error(path: string, label: string): string | null {
    return errorText(this.form.get(path), label);
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    try {
      const { email, role } = this.form.getRawValue();
      this.ref.close(await this.api.invite(email.trim(), role));
    } catch (error) {
      this.notify.error(applyFieldErrors(this.form, error));
    } finally {
      this.busy.set(false);
    }
  }
}
