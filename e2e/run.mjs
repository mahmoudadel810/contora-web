import { contentTypeBuilderFlow } from './content-type-builder.mjs';
import { aiExtractionFlow } from './ai-extraction-flow.mjs';
import { coreFlow, teamFlow } from './core-flow.mjs';
import { shareFlow } from './share-flow.mjs';
import { BASE, launch, SHOTS, watch } from './support.mjs';

const failures = [];
const browser = await launch();
const watchPage = (page, label) => watch(page, label, failures);
let exitCode = 0;

console.log(`End-to-end UI tests against ${BASE}`);
try {
  console.log('Core flow (auth, content types, folders, records, versions, search)');
  const admin = await coreFlow(browser, failures, watchPage);
  console.log('Team flow (trash, invitations, roles, check-out, audit, bulk)');
  await teamFlow(browser, failures, watchPage, admin);
  console.log('Share flow (share links, the public page, passwords, revoke)');
  await shareFlow(browser, failures, watchPage);
  console.log('Content type builder (palette, generated keys, drag and drop, newer field types)');
  await contentTypeBuilderFlow(browser, watchPage);
  console.log('AI metadata extraction (review strip with AI, "not available" without)');
  await aiExtractionFlow(browser, failures);
  if (failures.length > 0) throw new Error(`Browser reported problems:\n${failures.join('\n')}`);
  console.log('PASS');
} catch (error) {
  exitCode = 1;
  console.error('FAIL', error instanceof Error ? error.message : error);
  const pages = browser.contexts().flatMap((context) => context.pages());
  await Promise.all(
    pages.map((page, i) =>
      page.screenshot({ path: `${SHOTS}failure-${i}.png`, fullPage: true }).catch(() => undefined),
    ),
  );
  console.error(`Screenshots in ${SHOTS}`);
} finally {
  await browser.close();
}
process.exit(exitCode);
