import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { toApiError } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { SessionStore } from '../../core/auth/session.store';
import { applyFieldErrors, errorText, matchesField } from '../../core/ui/form-errors';
import { NotifyService } from '../../core/ui/notify.service';
import { PageHeader } from '../../core/ui/page-header';
import { AccountSessions } from './account-sessions';

@Component({
  selector: 'app-account-page',
  imports: [
    PageHeader,
    AccountSessions,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  template: `
    <app-page-header title="Account" />
    <div class="columns">
      <mat-card appearance="outlined">
        <mat-card-header>
          <mat-card-title>Profile</mat-card-title>
          <mat-card-subtitle
            >{{ session.user()?.email }} · {{ session.isAdmin() ? 'Admin' : 'Member' }} of
            {{ session.tenant()?.name }}</mat-card-subtitle
          >
        </mat-card-header>
        <mat-card-content>
          <form [formGroup]="profile" (ngSubmit)="saveProfile()" class="stack form">
            <mat-form-field appearance="outline">
              <mat-label>Display name</mat-label>
              <input matInput formControlName="displayName" />
              <mat-error>{{ error(profile.controls.displayName, 'Display name') }}</mat-error>
            </mat-form-field>
            <button mat-flat-button type="submit" class="submit" [disabled]="busy()">
              Save profile
            </button>
          </form>
        </mat-card-content>
      </mat-card>
      <mat-card appearance="outlined">
        <mat-card-header
          ><mat-card-title>Change password</mat-card-title
          ><mat-card-subtitle>Signs out your other sessions</mat-card-subtitle></mat-card-header
        >
        <mat-card-content>
          <form [formGroup]="password" (ngSubmit)="changePassword()" class="stack form">
            <mat-form-field appearance="outline">
              <mat-label>Current password</mat-label>
              <input
                matInput
                type="password"
                formControlName="currentPassword"
                autocomplete="current-password"
              />
              <mat-error>{{
                error(password.controls.currentPassword, 'Current password')
              }}</mat-error>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>New password</mat-label>
              <input
                matInput
                type="password"
                formControlName="newPassword"
                autocomplete="new-password"
              />
              <mat-hint>At least 8 characters</mat-hint>
              <mat-error>{{ error(password.controls.newPassword, 'New password') }}</mat-error>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Confirm new password</mat-label>
              <input
                matInput
                type="password"
                formControlName="confirmPassword"
                autocomplete="new-password"
              />
              <mat-error>{{
                error(password.controls.confirmPassword, 'Confirm new password')
              }}</mat-error>
            </mat-form-field>
            <button mat-flat-button type="submit" class="submit" [disabled]="busy()">
              Update password
            </button>
          </form>
        </mat-card-content>
      </mat-card>
      <app-account-sessions class="wide" />
    </div>
  `,
  styles: `
    .columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 16px;
    }
    .wide {
      grid-column: 1 / -1;
    }
    .form {
      padding-top: 12px;
    }
    .submit {
      justify-self: start;
    }
  `,
})
export class AccountPage {
  protected readonly session = inject(SessionStore);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly profile = this.fb.group({
    displayName: [
      this.session.user()?.displayName ?? '',
      [Validators.required, Validators.maxLength(80)],
    ],
  });
  protected readonly password = this.fb.group({
    currentPassword: ['', [Validators.required]],
    newPassword: ['', [Validators.required, Validators.minLength(8)]],
    confirmPassword: [
      '',
      [Validators.required, matchesField('newPassword', 'The new passwords do not match')],
    ],
  });
  protected readonly busy = signal(false);
  protected readonly error = errorText;

  constructor() {
    this.password.controls.newPassword.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.password.controls.confirmPassword.updateValueAndValidity());
  }

  protected async saveProfile(): Promise<void> {
    this.profile.markAllAsTouched();
    if (this.profile.invalid) return;
    this.busy.set(true);
    try {
      await this.auth.updateProfile(this.profile.getRawValue().displayName.trim());
      this.notify.success('Profile updated');
    } catch (error) {
      this.notify.error(applyFieldErrors(this.profile, error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async changePassword(): Promise<void> {
    this.password.markAllAsTouched();
    if (this.password.invalid) return;
    this.busy.set(true);
    try {
      const { currentPassword, newPassword } = this.password.getRawValue();
      await this.auth.changePassword(currentPassword, newPassword);
      this.password.reset();
      this.notify.success('Password changed');
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.code === 'WRONG_PASSWORD') {
        this.password.controls.currentPassword.setErrors({ server: apiError.message });
      } else {
        applyFieldErrors(this.password, error);
      }
      this.notify.error(apiError);
    } finally {
      this.busy.set(false);
    }
  }
}
