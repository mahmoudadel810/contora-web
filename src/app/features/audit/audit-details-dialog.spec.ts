import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import type { AuditEntry } from '../../core/models';
import { AuditDetailsDialog, contextLines } from './audit-details-dialog';

describe('contextLines', () => {
  it('shows plain values as text and nested values as JSON', () => {
    expect(
      contextLines({ name: 'Invoices', count: 3, force: true, missing: null, ids: ['a', 'b'] }),
    ).toEqual([
      { key: 'name', value: 'Invoices', structured: false },
      { key: 'count', value: '3', structured: false },
      { key: 'force', value: 'true', structured: false },
      { key: 'missing', value: '—', structured: false },
      { key: 'ids', value: '[\n  "a",\n  "b"\n]', structured: true },
    ]);
  });

  it('has no lines without a context', () => {
    expect(contextLines({})).toEqual([]);
    expect(contextLines(null)).toEqual([]);
  });
});

describe('AuditDetailsDialog', () => {
  const entry: AuditEntry = {
    id: 'a1',
    action: 'RECORD_MOVED',
    actor: { id: 'u1', email: 'ada@example.test', displayName: 'Ada Admin' },
    resource: { type: 'record', id: 'r1', label: 'Invoice ACME-001' },
    context: { from: 'Inbox', to: { id: 'f2', path: 'Finance' } },
    createdAt: '2026-09-28T10:00:00.000Z',
  };

  it('shows the action, the actor, the resource and every context value', async () => {
    TestBed.configureTestingModule({
      imports: [AuditDetailsDialog],
      providers: [{ provide: MAT_DIALOG_DATA, useValue: entry }],
    });
    const fixture = TestBed.createComponent(AuditDetailsDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('h2')?.textContent?.trim()).toBe('Record moved');
    const text = host.textContent ?? '';
    expect(text).toContain('Ada Admin');
    expect(text).toContain('ada@example.test');
    expect(text).toContain('record Invoice ACME-001');
    expect(text).toContain('Inbox');
    expect(host.querySelector('pre')?.textContent).toContain('"path": "Finance"');
  });

  it('names the system when there is no actor', async () => {
    TestBed.configureTestingModule({
      imports: [AuditDetailsDialog],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { ...entry, actor: null, resource: null } },
      ],
    });
    const fixture = TestBed.createComponent(AuditDetailsDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('System');
    expect(text).not.toContain('Resource');
  });
});
