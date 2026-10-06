import { inject, Injectable } from '@angular/core';
import type { Folder, FolderDetail } from '../models';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class FoldersApi {
  private readonly api = inject(ApiService);

  root(): Promise<FolderDetail> {
    return this.api.get<FolderDetail>('/folders/root');
  }

  get(id: string): Promise<FolderDetail> {
    return this.api.get<FolderDetail>(`/folders/${id}`);
  }

  tree(): Promise<Folder[]> {
    return this.api.get<Folder[]>('/folders/tree');
  }

  create(name: string, parentId: string): Promise<Folder> {
    return this.api.post<Folder>('/folders', { name, parentId });
  }

  rename(id: string, name: string): Promise<Folder> {
    return this.api.patch<Folder>(`/folders/${id}`, { name });
  }

  move(id: string, parentId: string): Promise<Folder> {
    return this.api.post<Folder>(`/folders/${id}/move`, { parentId });
  }

  trash(id: string): Promise<void> {
    return this.api.delete(`/folders/${id}`);
  }
}
