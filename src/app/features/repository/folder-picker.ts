import { Component, inject, Injectable, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { firstValueFrom } from 'rxjs';
import { FoldersApi } from '../../core/api/folders.api';
import type { Folder } from '../../core/models';
import { NotifyService } from '../../core/ui/notify.service';

export interface FolderOption {
  id: string;
  name: string;
  depth: number;
  path: string;
}

export function flattenTree(folders: Folder[], excludeSubtreeOf?: string): FolderOption[] {
  const children = new Map<string | null, Folder[]>();
  for (const folder of folders) {
    const siblings = children.get(folder.parentId) ?? [];
    siblings.push(folder);
    children.set(folder.parentId, siblings);
  }
  const out: FolderOption[] = [];
  const walk = (parentId: string | null, depth: number, prefix: string) => {
    for (const folder of (children.get(parentId) ?? []).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (folder.id === excludeSubtreeOf) continue;
      const path = prefix ? `${prefix} / ${folder.name}` : folder.name;
      out.push({ id: folder.id, name: folder.name, depth, path });
      walk(folder.id, depth + 1, path);
    }
  };
  walk(null, 0, '');
  return out;
}

export interface FolderPickerData {
  title: string;
  excludeSubtreeOf?: string;
  currentId?: string;
}

@Component({
  selector: 'app-folder-picker-dialog',
  imports: [MatDialogModule, MatListModule, MatButtonModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <mat-selection-list
        [multiple]="false"
        (selectionChange)="selected.set($event.options[0].value)"
      >
        @for (option of options(); track option.id) {
          <mat-list-option [value]="option.id" [selected]="option.id === selected()">
            <span [style.padding-left.px]="option.depth * 20">
              <mat-icon class="icon-inline">folder</mat-icon> {{ option.name }}
            </span>
          </mat-list-option>
        }
      </mat-selection-list>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button [disabled]="!selected()" (click)="choose()">Select</button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content {
      min-width: min(420px, 80vw);
      max-height: 60vh;
    }
  `,
})
export class FolderPickerDialog implements OnInit {
  protected readonly data = inject<FolderPickerData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<FolderPickerDialog, FolderOption | undefined>);
  private readonly folders = inject(FoldersApi);
  private readonly notify = inject(NotifyService);
  protected readonly options = signal<FolderOption[]>([]);
  protected readonly selected = signal<string | null>(this.data.currentId ?? null);

  async ngOnInit(): Promise<void> {
    try {
      this.options.set(flattenTree(await this.folders.tree(), this.data.excludeSubtreeOf));
    } catch (error) {
      this.notify.error(error);
    }
  }

  protected choose(): void {
    this.ref.close(this.options().find((o) => o.id === this.selected()));
  }
}

@Injectable({ providedIn: 'root' })
export class FolderPicker {
  private readonly dialog = inject(MatDialog);

  pick(data: FolderPickerData): Promise<FolderOption | undefined> {
    const ref = this.dialog.open<FolderPickerDialog, FolderPickerData, FolderOption | undefined>(
      FolderPickerDialog,
      {
        data,
      },
    );
    return firstValueFrom(ref.afterClosed());
  }
}
