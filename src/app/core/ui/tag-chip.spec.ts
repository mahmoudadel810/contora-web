import { TestBed } from '@angular/core/testing';
import { TagChip, tagTone } from './tag-chip';

describe('tagTone', () => {
  it('picks a file-tile pair from hash(tag) mod 10, never the form pair', () => {
    expect(tagTone('a')).toBe('pdf');
    expect(tagTone('b')).toBe('archive');
    expect(tagTone(' B ')).toBe('archive');
    for (const tag of ['urgent', 'q3', 'finance', 'legal', 'hr', 'draft', 'x', 'y', 'z']) {
      expect(tagTone(tag)).not.toBe('form');
      expect(tagTone(tag)).toBe(tagTone(tag));
    }
  });
});

describe('TagChip', () => {
  const render = (inputs: Record<string, unknown>) => {
    const fixture = TestBed.createComponent(TagChip);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture;
  };

  it('shows the tag text in its deterministic colour pair, with the full text as a title', () => {
    const host = render({ tag: 'b' }).nativeElement as HTMLElement;
    expect(host.textContent?.trim()).toBe('b');
    expect(host.classList).toContain('ct-tag');
    expect(host.classList).toContain('ct-file-archive');
    expect(host.getAttribute('title')).toBe('b');
    expect(host.querySelector('button')).toBeNull();
  });

  it('offers a named remove button when removable', () => {
    const fixture = render({ tag: 'urgent', removable: true });
    const removed: string[] = [];
    fixture.componentInstance.remove.subscribe((tag) => removed.push(tag));
    const button = (fixture.nativeElement as HTMLElement).querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('Remove tag urgent');
    button?.click();
    expect(removed).toEqual(['urgent']);
  });
});
