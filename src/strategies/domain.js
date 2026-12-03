import { domainKey } from '../util/domain.js';
import { colorFor, normalizeColor } from '../util/color.js';

export const domainStrategy = {
  id: 'domain',
  labelKey: 'strategy.domain',

  buildBuckets(tabs, settings) {
    const buckets = new Map();
    for (const tab of tabs) {
      const key = domainKey(tab.url || tab.pendingUrl || '', settings);
      if (!key) continue;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          key,
          title: key,
          tabIds: [],
          collapsed: Boolean(settings.grouping.collapseNewGroups),
        };
        buckets.set(key, bucket);
      }
      bucket.tabIds.push(tab.id);
    }
    const out = Array.from(buckets.values());
    for (const bucket of out) {
      bucket.color =
        settings.grouping.colorMode === 'fixed'
          ? normalizeColor(settings.grouping.fixedColor)
          : colorFor(bucket.key);
    }
    return out;
  },
};
