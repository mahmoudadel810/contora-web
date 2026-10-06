import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

@Component({
  selector: 'app-assistant-trigger-button',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <button
      #button
      mat-icon-button
      type="button"
      aria-label="Assistant"
      matTooltip="Assistant"
      [attr.aria-expanded]="expanded()"
      [attr.aria-controls]="controls()"
      (click)="activated.emit()"
    >
      <mat-icon>smart_toy</mat-icon>
    </button>
  `,
})
export class AssistantTriggerButton {
  readonly expanded = input(false);
  readonly controls = input<string | null>(null);

  readonly activated = output<void>();

  private readonly button = viewChild.required<string, ElementRef<HTMLButtonElement>>('button', {
    read: ElementRef,
  });

  focus(): void {
    this.button().nativeElement.focus();
  }
}
