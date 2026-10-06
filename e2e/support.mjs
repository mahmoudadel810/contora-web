import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

export const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:4300';
export const SHOTS = new URL('./screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

export function launch() {
  const executablePath = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
  return chromium.launch({ executablePath, headless: process.env.HEADED !== '1' });
}

export function step(name) {
  console.log(`  · ${name}`);
}

export function watch(page, label, failures) {
  page.on('pageerror', (error) => failures.push(`${label}: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 500) failures.push(`${label}: ${response.status()} ${response.url()}`);
  });
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame() && frame.url().endsWith('?')) failures.push(`${label}: native form submit to ${frame.url()}`);
  });
}

export async function selectOption(page, label, option) {
  await page.locator('mat-form-field:has(mat-select)').filter({ hasText: label }).last().click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await page.locator('.cdk-overlay-backdrop').waitFor({ state: 'detached' }).catch(() => undefined);
}

export async function signIn(page, email, password) {
  await page.goto(`${BASE}/sign-in`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/dashboard');
  await dashboardShown(page);
}

export async function signUp(page, { tenant, name, email, password }) {
  await page.goto(`${BASE}/sign-up`);
  await page.getByLabel('Organisation name').fill(tenant);
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await page.waitForURL('**/dashboard');
  await dashboardShown(page);
}

export async function dashboardShown(page) {
  await page.getByRole('heading', { level: 1, name: /^Welcome, / }).waitFor();
}

export async function prompt(page, label, value, button) {
  const dialog = page.locator('mat-dialog-container');
  await dialog.getByLabel(label).fill(value);
  await dialog.getByRole('button', { name: button, exact: true }).click();
}

export function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}
