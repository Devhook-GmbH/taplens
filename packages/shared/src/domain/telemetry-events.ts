import type { Deck } from '../schemas/deck.ts';
import type { SideboardGuide } from '../schemas/guide.ts';
import type { Match } from '../schemas/match.ts';
import { isLocalArchetype } from '../schemas/other-archetype.ts';
import {
  type SideboardTelemetryEvent,
  SideboardTelemetryEventSchema,
  TELEMETRY_SCHEMA_VERSION,
  toIsoWeek,
} from '../schemas/telemetry.ts';

/**
 * Anonymous sideboard events for a confirmed match (opt-in telemetry, ADR-0014): one per decided
 * game from game 2, only when both archetypes are known (the player's deck archetype and the
 * opponent archetype the player confirmed, never "Other" nor a deck name the player typed, ADR-0045).
 * Cards in/out are the player's own plan for that matchup
 * (their guide), empty without one: the game protocol does not expose the real sideboarding.
 * Every event passes the strict telemetry contract; nothing else about the match is sent.
 */
export const telemetryEventsFor = (
  match: Match,
  deck: Pick<Deck, 'archetypeId'> | undefined,
  guide: Pick<SideboardGuide, 'plan'> | undefined,
): SideboardTelemetryEvent[] => {
  // A practice match against a bot says nothing about the metagame (ADR-0060).
  if (match.vsBot) return [];
  const player = deck?.archetypeId;
  const opponent = match.opponentArchetypeId;
  // "Other" (ADR-0033) and custom names (ADR-0045) exist on this device only: never sent, either side.
  if (!player || !opponent || isLocalArchetype(player) || isLocalArchetype(opponent)) return [];
  const isoWeek = toIsoWeek(new Date(match.startedAt));
  return match.games.flatMap((game) => {
    if (game.number < 2 || !game.result) return [];
    const event = SideboardTelemetryEventSchema.safeParse({
      schemaVersion: TELEMETRY_SCHEMA_VERSION,
      isoWeek,
      format: match.format,
      playerArchetypeId: player,
      opponentArchetypeId: opponent,
      gameNumber: game.number,
      onThePlay: game.onThePlay,
      sideIn: guide?.plan.in ?? [],
      sideOut: guide?.plan.out ?? [],
      result: game.result,
    });
    return event.success ? [event.data] : [];
  });
};
