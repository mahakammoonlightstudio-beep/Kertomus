/**
 * Which rail (Chat, Agent, Writing) a route belongs to.
 *
 * The sidebar used to derive this from the current route alone and fell back
 * to Chat for anything it did not recognise. That made Flow — an Agent-only
 * page — swap the Agent session list for the Chat one, and made shared pages
 * like Notes or Stats do the same when opened from Agent. The desk is now
 * remembered and shared pages keep the rail they were opened from.
 */
export type DeskRoute = 'chat' | 'agent' | 'write';

/** The desk a route owns, or null when the route is a shared page. */
export function deskForRoute(route: string): DeskRoute | null {
  if (route === 'chat') return 'chat';
  if (route === 'agent' || route === 'story-agent' || route === 'flow') return 'agent';
  if (route === 'write') return 'write';
  return null;
}

/**
 * The rail to show. `lastDesk` is the desk of the last screen that owned one;
 * shared pages keep it instead of jumping to Chat. Home is the studio's front
 * door and always shows the Chat rail, and Settings remembers where it was
 * opened from.
 */
export function railDesk(
  route: string,
  lastDesk: DeskRoute,
  settingsFrom: string | null = null
): DeskRoute {
  const origin = route.startsWith('settings') ? (settingsFrom || lastDesk) : route;
  if (origin === 'home') return 'chat';
  return deskForRoute(origin) || lastDesk;
}
