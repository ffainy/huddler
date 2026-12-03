import { domainKey, hostnameFromUrl, matchDomainGroup } from '../util/domain.js';
import { matchCustomRule } from '../util/rules.js';
import { BROWSER_PAGES_KEY, browserInternalPageKind, browserPagesTitle } from '../util/internal.js';
import { colorFor, normalizeColor } from '../util/color.js';

export const domainStrategy = {
  id: 'domain',
  labelKey: 'strategy.domain',

  buildBuckets(tabs, settings) {
    const buckets = new Map();
    const colorHints = new Map();
    for (const tab of tabs) {
      const url = tab.url || tab.pendingUrl || '';
      const host = hostnameFromUrl(url);
      const internal = !host && settings.rules.browserPages && settings.rules.browserPages.enabled !== false
        ? browserInternalPageKind(url)
        : null;
      const key = host ? domainKey(url, settings) : internal ? BROWSER_PAGES_KEY : undefined;
      if (!key) continue;
      const rule = matchCustomRule(tab, settings);
      const cluster = rule || internal ? null : matchDomainGroup(host, settings);
      const bucketKey = rule ? 'rule:' + rule.id : cluster ? 'cluster:' + cluster.id : key;
      let bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          key: bucketKey,
          title: rule ? rule.name : cluster ? cluster.title : internal ? browserPagesTitle(settings) : key,
          tabIds: [],
          collapsed: Boolean(settings.grouping.collapseNewGroups),
        };
        buckets.set(bucketKey, bucket);
      }
      if (rule && rule.color) colorHints.set(bucketKey, rule.color);
      else if (cluster && cluster.color) colorHints.set(bucketKey, cluster.color);
      bucket.tabIds.push(tab.id);
    }
    const out = Array.from(buckets.values());
    for (const bucket of out) {
      const hint = colorHints.get(bucket.key);
      if (hint) bucket.color = normalizeColor(hint);
      else if (settings.grouping.colorMode === 'fixed') bucket.color = normalizeColor(settings.grouping.fixedColor);
      else bucket.color = colorFor(bucket.key);
    }
    return out;
  },
};
