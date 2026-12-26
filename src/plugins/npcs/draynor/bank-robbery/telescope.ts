import { camLookAt, camMoveTo } from '@engine/world/actor/player/cutscene/runescript';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';

/**
 * What the Wise Old Man's telescope shows: the Wizards' Tower, since 23 August 2005 (the OSRS wiki: before that day it pointed at the
 * bank). All of it is OSRS recording 3202's, which looks through it twice, tick by tick the same (11419 to 11449 and 12626 to 12656;
 * these ticks are those less 11422): the eye put to it, dark, the tower seen from high up through the round of the lens, nearer and
 * lower for nineteen ticks, dark at once, and light again a tick after the player is back. The lens is the cache's.
 *
 * The tower and whoever walks about it are the world's own; the player is there, and nobody sees them.
 */
const LENS = 386;
const DOWNSTAIRS = { x: 3089, y: 3251, level: 0 };

export const throughTheTelescope: Cutscene = Cutscene.parse({
    id: 'wise_old_mans_telescope',
    stage: 'shared',
    player: { at: { x: 3108, y: 3174, level: 0 } },
    darkAfter: 3,
    darkWhenBack: 1,
    dressedInTheDark: true,
    caption: 'You look through the telescope...',
    hides: { minimap: 'black', tabs: { but: ['friends', 'ignores', 'logout', 'music'] } },
    steps: [
        { at: 0, actor: 'player', hidden: true },
        { at: 0, darkness: 4 },
        camMoveTo(1, { x: 3103, y: 3179 }, 1975, 232, 100),
        camLookAt(1, { x: 3106, y: 3167 }, 550, 232, 100),
        { at: 2, overlay: LENS },
        { at: 2, darkness: 0 },
        camMoveTo(6, { x: 3109, y: 3180 }, 1100, 2, 1),
        camLookAt(6, { x: 3109, y: 3167 }, 400, 1, 1),
        { at: 25, darkness: 4 },
    ],
    length: 26,
    end: { at: DOWNSTAIRS },
});
