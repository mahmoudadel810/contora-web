import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import type { Folder } from '../../core/models';

export interface FolderNode {
  folder: Folder;
  children: FolderNode[];
}

export function buildFolderTree(folders: readonly Folder[]): FolderNode[] {
  const nodes = new Map(
    folders.map((folder) => [folder.id, { folder, children: [] as FolderNode[] }]),
  );
  const roots: FolderNode[] = [];
  for (const node of nodes.values()) {
    const parentId = node.folder.parentId;
    if (parentId === null) roots.push(node);
    else nodes.get(parentId)?.children.push(node);
  }
  const sort = (list: FolderNode[]) => {
    list.sort((a, b) => a.folder.name.localeCompare(b.folder.name));
    for (const node of list) sort(node.children);
  };
  sort(roots);
  return roots;
}

export function folderPathIds(folders: readonly Folder[], id: string | null | undefined): string[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: string[] = [];
  const seen = new Set<string>();
  let current = id ? byId.get(id) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

@Component({
  selector: 'app-folder-tree',
  imports: [RouterLink, MatIconModule, NgTemplateOutlet],
  template: `
    <nav [attr.aria-label]="label()">
      <ul class="level" role="list">
        @for (node of roots(); track node.folder.id) {
          <ng-container *ngTemplateOutlet="item; context: { $implicit: node }" />
        }
      </ul>
    </nav>
    <ng-template #item let-node>
      <li>
        <div class="entry" [class.current]="node.folder.id === currentId()">
          @if (node.children.length > 0) {
            <button
              type="button"
              class="twisty"
              (click)="toggle(node.folder.id)"
              [attr.aria-expanded]="isOpen(node.folder.id)"
              [attr.aria-label]="
                (isOpen(node.folder.id) ? 'Collapse ' : 'Expand ') + node.folder.name
              "
            >
              <mat-icon aria-hidden="true">{{
                isOpen(node.folder.id) ? 'expand_more' : 'chevron_right'
              }}</mat-icon>
            </button>
          } @else {
            <span class="twisty-space" aria-hidden="true"></span>
          }
          <a
            [routerLink]="['/repository', node.folder.id]"
            queryParamsHandling="preserve"
            [attr.aria-current]="node.folder.id === currentId() ? 'page' : null"
          >
            <mat-icon class="icon-inline" aria-hidden="true">{{
              node.folder.id === currentId() ? 'folder_open' : 'folder'
            }}</mat-icon>
            <span class="name">{{ node.folder.name }}</span>
          </a>
        </div>
        @if (node.children.length > 0 && isOpen(node.folder.id)) {
          <ul class="level nested" role="list">
            @for (child of node.children; track child.folder.id) {
              <ng-container *ngTemplateOutlet="item; context: { $implicit: child }" />
            }
          </ul>
        }
      </li>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
    .level {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .nested {
      padding-left: 16px;
    }
    .entry {
      display: flex;
      align-items: center;
      gap: 2px;
      min-height: 36px;
      border-radius: 8px;
    }
    .entry.current {
      background: var(--mat-sys-secondary-container);
      color: var(--mat-sys-on-secondary-container);
    }
    .twisty,
    .twisty-space {
      flex: 0 0 28px;
      width: 28px;
      height: 28px;
    }
    .twisty {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: none;
      color: inherit;
      cursor: pointer;
    }
    .twisty:hover {
      background: var(--mat-sys-surface-container-high);
    }
    a {
      display: flex;
      align-items: center;
      gap: 6px;
      flex: 1;
      min-width: 0;
      padding: 6px 8px 6px 2px;
      color: inherit;
      text-decoration: none;
      border-radius: 8px;
    }
    a:hover .name {
      text-decoration: underline;
    }
    .current a {
      font-weight: 500;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class FolderTree {
  readonly folders = input.required<readonly Folder[]>();
  readonly currentId = input<string | null>(null);
  readonly label = input('Folder tree');

  protected readonly roots = computed(() => buildFolderTree(this.folders()));
  private readonly open = signal<ReadonlySet<string>>(new Set());

  constructor() {
    effect(() => {
      const path = folderPathIds(this.folders(), this.currentId());
      const roots = this.roots().map((node) => node.folder.id);
      this.open.update((open) => {
        const missing = [...roots, ...path].filter((id) => !open.has(id));
        return missing.length === 0 ? open : new Set([...open, ...missing]);
      });
    });
  }

  protected isOpen(id: string): boolean {
    return this.open().has(id);
  }

  protected toggle(id: string): void {
    this.open.update((open) => {
      const next = new Set(open);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
}
