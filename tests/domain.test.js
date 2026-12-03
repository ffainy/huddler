import { describe, expect, it } from 'vitest';
import {
  domainKey,
  hostnameFromUrl,
  isIpLiteral,
  matchDomainGroup,
  matchesExcludedDomain,
  registrableDomain,
  stripWww,
} from '../src/util/domain.js';
import { normalizeSettings } from '../src/core/settings.js';

const base = normalizeSettings({});

describe('hostnameFromUrl', () => {
  it('keeps only http(s) hosts', () => {
    expect(hostnameFromUrl('https://www.GitHub.com/a')).toBe('www.github.com');
    expect(hostnameFromUrl('about:blank')).toBeUndefined();
    expect(hostnameFromUrl('chrome://settings')).toBeUndefined();
    expect(hostnameFromUrl('file:///c:/x')).toBeUndefined();
    expect(hostnameFromUrl('not a url')).toBeUndefined();
  });
});

describe('registrableDomain', () => {
  it('reduces to eTLD+1', () => {
    expect(registrableDomain('docs.github.com')).toBe('github.com');
    expect(registrableDomain('github.com')).toBe('github.com');
    expect(registrableDomain('localhost')).toBe('localhost');
  });

  it('knows a handful of multi-label suffixes', () => {
    expect(registrableDomain('news.bbc.co.uk')).toBe('bbc.co.uk');
    expect(registrableDomain('foo.bar.com.cn')).toBe('bar.com.cn');
  });

  it('leaves IP literals alone', () => {
    expect(registrableDomain('192.168.1.10')).toBe('192.168.1.10');
    expect(isIpLiteral('[::1]')).toBe(true);
  });
});

describe('domainKey', () => {
  it('groups subdomains together by default', () => {
    expect(domainKey('https://docs.github.com/x', base)).toBe('github.com');
    expect(domainKey('https://gist.github.com/y', base)).toBe('github.com');
  });

  it('can keep hostnames separate', () => {
    const settings = normalizeSettings({ grouping: { normalization: 'hostname', stripWww: false } });
    expect(domainKey('https://docs.github.com/', settings)).toBe('docs.github.com');
  });

  it('folds www and localhost', () => {
    expect(domainKey('https://www.example.com/', base)).toBe('example.com');
    expect(stripWww('www.example.com')).toBe('example.com');
    expect(domainKey('http://app.localhost:3000/', base)).toBe('localhost');
  });

  it('skips non-http(s) urls', () => {
    expect(domainKey('chrome://extensions', base)).toBeUndefined();
  });
});

describe('matchesExcludedDomain', () => {
  it('matches exact hosts and wildcard suffixes', () => {
    expect(matchesExcludedDomain('mail.google.com', ['mail.google.com'])).toBe(true);
    expect(matchesExcludedDomain('mail.google.com', ['*.google.com'])).toBe(true);
    expect(matchesExcludedDomain('google.com', ['*.google.com'])).toBe(false);
    expect(matchesExcludedDomain('example.com', ['google.com'])).toBe(false);
  });
});

describe('matchDomainGroup', () => {
  const settings = normalizeSettings({
    rules: {
      domainGroups: [
        { id: 'work', title: 'Work', domains: ['github.com', 'gitlab.com', '*.gitlab.com'], color: 'purple' },
        { id: 'docs', title: 'Docs', domains: ['docs.example.com'], color: 'green' },
        { id: 'wide', title: 'Wide', domains: ['*.example.com'], color: 'blue' },
        { id: 'off', title: 'Off', domains: ['off.test'], enabled: false },
      ],
    },
  });

  it('matches exact hosts and wildcard subdomains', () => {
    expect(matchDomainGroup('github.com', settings)?.title).toBe('Work');
    expect(matchDomainGroup('code.gitlab.com', settings)?.title).toBe('Work');
    expect(matchDomainGroup('mail.google.com', settings)).toBeNull();
  });

  it('prefers an exact entry over a broader wildcard', () => {
    expect(matchDomainGroup('docs.example.com', settings)?.title).toBe('Docs');
    expect(matchDomainGroup('blog.example.com', settings)?.title).toBe('Wide');
  });

  it('does not let a wildcard match the bare suffix', () => {
    expect(matchDomainGroup('example.com', settings)).toBeNull();
  });

  it('picks the longest wildcard suffix', () => {
    const deep = normalizeSettings({
      rules: {
        domainGroups: [
          { id: 'wide', title: 'Wide', domains: ['*.example.com'] },
          { id: 'deep', title: 'Deep', domains: ['*.sub.example.com'] },
        ],
      },
    });
    expect(matchDomainGroup('a.sub.example.com', deep)?.title).toBe('Deep');
  });

  it('follows rule order for equal wildcards and ignores disabled rules', () => {
    const ordered = normalizeSettings({
      rules: {
        domainGroups: [
          { id: 'first', title: 'First', domains: ['*.example.com'] },
          { id: 'second', title: 'Second', domains: ['*.example.com'] },
        ],
      },
    });
    expect(matchDomainGroup('a.example.com', ordered)?.title).toBe('First');
    expect(matchDomainGroup('off.test', settings)).toBeNull();
  });

  it('folds www according to the stripWww setting', () => {
    const strip = normalizeSettings({
      grouping: { stripWww: true },
      rules: { domainGroups: [{ id: 'example', title: 'Example', domains: ['www.example.com'] }] },
    });
    const keep = normalizeSettings({
      grouping: { stripWww: false },
      rules: { domainGroups: [{ id: 'example', title: 'Example', domains: ['www.example.com'] }] },
    });
    expect(matchDomainGroup('www.example.com', strip)?.title).toBe('Example');
    expect(matchDomainGroup('example.com', strip)?.title).toBe('Example');
    expect(matchDomainGroup('www.example.com', keep)?.title).toBe('Example');
    expect(matchDomainGroup('example.com', keep)).toBeNull();
  });

  it('lets a wildcard cover www when stripWww folds it', () => {
    const strip = normalizeSettings({
      grouping: { stripWww: true },
      rules: { domainGroups: [{ id: 'wild', title: 'Wild', domains: ['*.example.com'] }] },
    });
    expect(matchDomainGroup('www.example.com', strip)?.title).toBe('Wild');
    expect(matchDomainGroup('docs.example.com', strip)?.title).toBe('Wild');
    expect(matchDomainGroup('example.com', strip)).toBeNull();
  });
});
