import { Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api-error';
import { MembersApi } from '../../core/api/admin.api';
import { AuthService } from '../../core/auth/auth.service';
import { SessionStore } from '../../core/auth/session.store';
import type { InvitationPreview } from '../../core/models';
import { applyFieldErrors, errorText } from '../../core/ui/form-errors';
import { AuthLayout } from '../auth/auth-layout';

@Component({
  selector: 'app-accept-invitation-page',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    RouterLink,
    AuthLayout,
  ],
  template: `
    <app-auth-layout heading="Join a workspace">
      @if (preview(); as p) {
        <p>
          You are invited to <strong>{{ p.tenantName }}</strong> as
          {{ p.role === 'admin' ? 'an admin' : 'a member' }}, using <strong>{{ p.email }}</strong
          >.
        </p>
        @if (session.isSignedIn()) {
          <p class="failure">
            You are signed in as {{ session.user()?.email }}. Sign out first to accept this
            invitation.
          </p>
          <button mat-stroked-button (click)="signOut()">Sign out</button>
        } @else if (p.status !== 'pending') {
          <p class="failure">This invitation is {{ p.status }}. Ask an admin for a new one.</p>
        } @else {
          <form [formGroup]="form" (ngSubmit)="accept()" class="stack">
            <mat-form-field appearance="outline">
              <mat-label>Your name</mat-label>
              <input matInput formControlName="displayName" autocomplete="name" />
              <mat-error>{{ error('displayName', 'Name') }}</mat-error>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Choose a password</mat-label>
              <input
                matInput
                type="password"
                formControlName="password"
                autocomplete="new-password"
              />
              <mat-hint>At least 8 characters</mat-hint>
              <mat-error>{{ error('password', 'Password') }}</mat-error>
            </mat-form-field>
            @if (failure()) {
              <p class="failure" role="alert">{{ failure() }}</p>
            }
            <button mat-flat-button type="submit" [disabled]="busy()">Accept and join</button>
          </form>
        }
      } @else if (failure()) {
        <p class="failure" role="alert">{{ failure() }}</p>
        <a mat-button routerLink="/sign-in">Go to sign in</a>
      } @else {
        <p class="muted">Checking invitation…</p>
      }
    </app-auth-layout>
  `,
})
export class AcceptInvitationPage implements OnInit {
  protected readonly session = inject(SessionStore);
  private readonly api = inject(MembersApi);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    displayName: ['', [Validators.required, Validators.maxLength(80)]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });
  protected readonly preview = signal<InvitationPreview | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly busy = signal(false);
  private readonly token = this.route.snapshot.queryParamMap.get('token') ?? '';

  async ngOnInit(): Promise<void> {
    if (!this.token) {
      this.failure.set('This link has no invitation token.');
      return;
    }
    try {
      this.preview.set(await this.api.preview(this.token));
    } catch (error) {
      this.failure.set(
        toApiError(error).status === 404
          ? 'This invitation link is not valid.'
          : toApiError(error).message,
      );
    }
  }

  protected error(path: string, label: string): string | null {
    return errorText(this.form.get(path), label);
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigate(['/invitations/accept'], { queryParams: { token: this.token } });
  }

  protected async accept(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.failure.set(null);
    try {
      const { displayName, password } = this.form.getRawValue();
      this.auth.startSession(await this.api.accept(this.token, displayName.trim(), password));
      await this.router.navigateByUrl('/dashboard');
    } catch (error) {
      this.failure.set(applyFieldErrors(this.form, error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
