import { TestBed } from '@angular/core/testing';
import { Avatar, AvatarStack, avatarStackLabel, avatarTone, initials } from './avatar';
import { hashString, paletteIndex } from './hash';

describe('hashString', () => {
  it('is 32-bit FNV-1a (published test vectors)', () => {
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('a')).toBe(0xe40c292c);
    expect(hashString('b')).toBe(0xe70c2de5);
    expect(hashString('foobar')).toBe(0xbf9cf968);
  });

  it('indexes a palette with the hash modulo its size', () => {
    expect(paletteIndex('a', 8)).toBe(4);
    expect(paletteIndex('b', 10)).toBe(7);
  });
});

describe('avatarTone and initials', () => {
  it('derives the colour from the user id only', () => {
    expect(avatarTone('a')).toBe(4);
    expect(avatarTone('b')).toBe(5);
    expect(avatarTone('66f0c0ffee00000000000001')).toBe(avatarTone('66f0c0ffee00000000000001'));
  });

  it('takes the first letters of the first and last words', () => {
    expect(initials('Alice Admin')).toBe('AA');
    expect(initials('  max   van der member ')).toBe('MM');
    expect(initials('Bob')).toBe('B');
    expect(initials('élodie durand')).toBe('ÉD');
    expect(initials('')).toBe('?');
    expect(initials(null)).toBe('?');
  });
});

describe('Avatar', () => {
  const render = (inputs: Record<string, unknown>) => {
    const fixture = TestBed.createComponent(Avatar);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('keeps one colour per id whatever the name, and draws the initials', () => {
    const before = render({ userId: 'a', name: 'Alice Admin' });
    const renamed = render({ userId: 'a', name: 'Alice Archer' });
    expect(before.classList).toContain('ct-avatar-tone-4');
    expect(renamed.classList).toContain('ct-avatar-tone-4');
    expect(before.textContent?.trim()).toBe('AA');
    expect(render({ userId: 'b', name: 'Alice Admin' }).classList).toContain('ct-avatar-tone-5');
  });

  it('is decoration beside a visible name, or an image named after the person', () => {
    const decorative = render({ userId: 'a', name: 'Alice Admin' });
    expect(decorative.getAttribute('aria-hidden')).toBe('true');
    expect(decorative.getAttribute('role')).toBeNull();
    const alone = render({ userId: 'a', name: 'Alice Admin', decorative: false });
    expect(alone.getAttribute('role')).toBe('img');
    expect(alone.getAttribute('aria-label')).toBe('Alice Admin');
    expect(alone.getAttribute('aria-hidden')).toBeNull();
  });

  it('draws the system and an external viewer as glyphs, not initials', () => {
    const system = render({ kind: 'system', name: 'System' });
    expect(system.classList).toContain('ct-avatar-system');
    expect(system.querySelector('mat-icon')?.textContent?.trim()).toBe('settings');
    const external = render({ kind: 'external', name: 'External viewer' });
    expect(external.classList).toContain('ct-avatar-external');
    expect(external.querySelector('mat-icon')?.textContent?.trim()).toBe('link');
    expect(external.textContent).not.toContain('EV');
  });

  it('has a size class', () => {
    expect(render({ userId: 'a', name: 'A', size: 48 }).classList).toContain('ct-avatar-48');
  });
});

describe('AvatarStack', () => {
  const people = [
    { id: 'a', displayName: 'Alice Admin' },
    { id: 'b', displayName: 'Bob Member' },
    { id: 'c', displayName: 'Carol Chen' },
    { id: 'd', displayName: 'Dan Diaz' },
    { id: 'e', displayName: 'Eve Evans' },
  ];

  it('names everyone in one label', () => {
    expect(avatarStackLabel(people.slice(0, 1), 3)).toBe('Alice Admin');
    expect(avatarStackLabel(people.slice(0, 2), 3)).toBe('Alice Admin and Bob Member');
    expect(avatarStackLabel(people.slice(0, 3), 3)).toBe('Alice Admin, Bob Member and Carol Chen');
    expect(avatarStackLabel(people, 3)).toBe('Alice Admin, Bob Member, Carol Chen and 2 more');
    expect(avatarStackLabel([], 3)).toBe('');
  });

  it('draws up to max avatars and "+N" for the rest', () => {
    const fixture = TestBed.createComponent(AvatarStack);
    fixture.componentRef.setInput('users', people);
    fixture.componentRef.setInput('max', 3);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.getAttribute('role')).toBe('img');
    expect(host.getAttribute('aria-label')).toBe('Alice Admin, Bob Member, Carol Chen and 2 more');
    expect(host.querySelectorAll('app-avatar').length).toBe(3);
    expect(host.querySelector('.ct-avatar-more')?.textContent?.trim()).toBe('+2');
  });
});
