import { domainStrategy } from './domain.js';

const strategies = new Map();

export function registerStrategy(strategy) {
  if (!strategy || !strategy.id) throw new Error('strategy.id is required');
  strategies.set(strategy.id, strategy);
}

export function getStrategy(id) {
  return strategies.get(id) || domainStrategy;
}

export function listStrategies() {
  return Array.from(strategies.values());
}

registerStrategy(domainStrategy);
