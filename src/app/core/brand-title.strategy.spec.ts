import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { BrandTitleStrategy, brandTitle } from './brand-title.strategy';

@Component({ template: '' })
class Blank {}

describe('brandTitle', () => {
  it('appends the product name to a page title', () => {
    expect(brandTitle('Trash')).toBe('Trash · Contora');
  });

  it('is just the product name when there is no page title', () => {
    expect(brandTitle(undefined)).toBe('Contora');
    expect(brandTitle('')).toBe('Contora');
  });
});

describe('BrandTitleStrategy', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'trash', component: Blank, title: 'Trash' },
          { path: 'untitled', component: Blank },
        ]),
        { provide: TitleStrategy, useClass: BrandTitleStrategy },
      ],
    });
  });

  it('shows the route title with the product name in the browser tab', async () => {
    await TestBed.inject(Router).navigateByUrl('/trash');
    expect(TestBed.inject(Title).getTitle()).toBe('Trash · Contora');
  });

  it('shows the product name alone for a route without a title', async () => {
    await TestBed.inject(Router).navigateByUrl('/untitled');
    expect(TestBed.inject(Title).getTitle()).toBe('Contora');
  });
});
