import { describe, expect, it } from 'vitest';
import { reconcile } from '../src/core/reconcile.js';
import { normalizeSettings } from '../src/core/settings.js';
import { createFakeBrowser, tab } from './helpers/fake-browser.js';
import { assertInvariants, snapshot } from './helpers/invariants.js';

describe('reconcile', () => {
  it('groups once, then reports no work and makes no writes', async () => {
    const fake = createFakeBrowser({
      tabs: [
        tab(1, 'https://github.com/a'),
        tab(2, 'https://github.com/b'),
        tab(3, 'https://example.com/only'),
      ],
    });
    const settings = normalizeSettings({});
    const before = snapshot(fake);
    const first = await reconcile({ windowId: 1, api: fake.api, settings });
    assertInvariants(before, fake, first.planSet, fake.calls, first.report);
    expect(first.unchanged).toBe(false);
    expect(first.report.created).toHaveLength(1);
    const callCount = fake.calls.length;

    const second = await reconcile({
      windowId: 1,
      api: fake.api,
      settings,
      lastSignature: first.planSet.signature,
    });
    expect(second.unchanged).toBe(true);
    expect(fake.calls.length).toBe(callCount);
    expect(fake.groups).toHaveLength(1);
  });

  it('keeps distinct sites apart', async () => {
    const fake = createFakeBrowser({
      tabs: [
        tab(1, 'https://github.com/a'),
        tab(2, 'https://github.com/b'),
        tab(3, 'https://news.ycombinator.com/a'),
        tab(4, 'https://news.ycombinator.com/b'),
      ],
    });
    const settings = normalizeSettings({});
    const result = await reconcile({ windowId: 1, api: fake.api, settings });
    expect(result.planSet.plans).toHaveLength(2);
    expect(fake.groups).toHaveLength(2);
    expect(fake.groups.map((g) => g.title).sort()).toEqual(['github.com', 'ycombinator.com']);
  });
});
