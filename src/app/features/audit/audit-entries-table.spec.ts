import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import type { AuditEntry, Page } from '../../core/models';
import { moreFiltersLabel } from '../../core/ui/more-filters-toggle';
import {
  auditColumns,
  AuditEntriesTable,
  hasContext,
  resourceTypeLabel,
} from './audit-entries-table';

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  id: 'a1',
  action: 'MEMBER_SUSPENDED',
  actor: { id: 'u1', email: 'ada@example.test', displayName: 'Ada' },
  resource: { type: 'user', id: 'u2', label: 'max@example.test' },
  context: { role: 'member' },
  createdAt: '2026-09-28T10:00:00.000Z',
  ...over,
});

const page = (items: AuditEntry[]): Page<AuditEntry> => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 25,
});

describe('audit table helpers', () => {
  it('chooses the columns', () => {
    expect(auditColumns({ showActor: true, detail: 'resource' })).toEqual([
      'time',
      'action',
      'actor',
      'resource',
      'details',
    ]);
    expect(auditColumns({ showActor: false, detail: 'summary' })).toEqual([
      'time',
      'action',
      'summary',
      'details',
    ]);
  });

  it('names resource types and tells entries with context apart', () => {
    expect(resourceTypeLabel('contentType')).toBe('Content type');
    expect(resourceTypeLabel('widget')).toBe('widget');
    expect(hasContext(entry())).toBe(true);
    expect(hasContext(entry({ context: {} }))).toBe(false);
  });

  it('labels the More filters toggle with the number set', () => {
    expect(moreFiltersLabel(0)).toBe('More filters');
    expect(moreFiltersLabel(2)).toBe('More filters (2)');
  });
});

describe('AuditEntriesTable', () => {
  let fixture: ComponentFixture<AuditEntriesTable>;
  let opened: unknown[];
  const el = () => fixture.nativeElement as HTMLElement;

  function render(inputs: Record<string, unknown>): void {
    opened = [];
    TestBed.configureTestingModule({
      imports: [AuditEntriesTable],
      providers: [
        provideRouter([]),
        {
          provide: MatDialog,
          useValue: { open: (_: unknown, config: unknown) => opened.push(config) },
        },
      ],
    });
    fixture = TestBed.createComponent(AuditEntriesTable);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
  }

  it('shows the audit log columns, with details only where there is context', () => {
    render({
      entries: page([entry(), entry({ id: 'a2', action: 'SIGN_OUT', context: {} })]),
      label: 'Audit entries',
    });
    expect(el().querySelector('table')?.getAttribute('aria-label')).toBe('Audit entries');
    expect(el().textContent).toContain('Member suspended');
    expect(el().textContent).toContain('max@example.test');
    const buttons = el().querySelectorAll('button[aria-label^="Details of"]');
    expect(buttons.length).toBe(1);
    (buttons[0] as HTMLButtonElement).click();
    expect(opened).toEqual([
      expect.objectContaining({ data: expect.objectContaining({ id: 'a1' }) }),
    ]);
  });

  it('shows the security summary and details on every row', () => {
    render({
      entries: page([entry(), entry({ id: 'a2', action: 'SESSION_REVOKED', context: {} })]),
      label: 'Security events',
      actionHeading: 'Event',
      detail: 'summary',
      detailsForAll: true,
    });
    expect(el().textContent).toContain('Event');
    expect(el().textContent).toContain('As member');
    expect(el().querySelectorAll('button[aria-label^="Details of"]').length).toBe(2);
  });

  it('leaves the table out when asked and there is nothing to show', () => {
    render({ entries: page([]), label: 'Security events', hideWhenEmpty: true });
    expect(el().querySelector('table')).toBeNull();
    expect(el().querySelector('mat-paginator')).not.toBeNull();
  });

  it('leaves out Who for members', () => {
    render({ entries: page([entry()]), label: 'Audit entries', showActor: false });
    expect(el().textContent).not.toContain('ada@example.test');
  });
});
