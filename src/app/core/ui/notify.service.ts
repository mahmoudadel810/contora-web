import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { toApiError } from '../api/api-error';

@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly snackBar = inject(MatSnackBar);

  success(message: string): void {
    this.snackBar.open(message, 'OK', { duration: 3000 });
  }

  info(message: string): void {
    this.snackBar.open(message, 'OK', { duration: 6000 });
  }

  error(error: unknown): void {
    this.snackBar.open(toApiError(error).message, 'Dismiss', { duration: 6000 });
  }
}
