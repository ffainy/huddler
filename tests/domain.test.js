import { describe, expect, it } from 'vitest';
import {
  domainKey,
  hostnameFromUrl,
  isIpLiteral,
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
