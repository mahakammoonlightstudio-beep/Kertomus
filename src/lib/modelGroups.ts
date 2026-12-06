import type { Provider } from '../types';

/**
 * A model picker reads like a provider list, not one long soup: every API-key
 * connection is its own section. The helper is pure so the search and grouping
 * can be tested without a window.
 */
export interface ModelGroup {
  provider: Provider;
  models: string[];
}

export function providerModels(provider: Provider): string[] {
  return Array.isArray(provider.models) ? provider.models : [];
}

export function groupModels(
  providers: Provider[],
  query = '',
  options: { enabledOnly?: boolean } = {}
): ModelGroup[] {
  const enabledOnly = options.enabledOnly !== false;
  const needle = query.trim().toLowerCase();
  const groups: ModelGroup[] = [];

  for (const provider of providers) {
    if (enabledOnly && !provider.enabled) continue;
    const models = providerModels(provider);
    if (!models.length) continue;

    // A provider-name hit keeps its whole section: the user is looking for the
    // connection, not one exact model. A model search narrows within sections.
    const providerHit = !needle || provider.name.toLowerCase().includes(needle);
    const matches = providerHit
      ? models
      : models.filter((m) => m.toLowerCase().includes(needle));
    if (!matches.length) continue;
    groups.push({ provider, models: matches });
  }

  return groups;
}

/** Flat count of matches, used to explain an empty search. */
export function groupModelCount(groups: ModelGroup[]): number {
  return groups.reduce((sum, group) => sum + group.models.length, 0);
}
