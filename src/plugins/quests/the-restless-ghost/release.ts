import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Mood } from '@plugins/quests/mesanim';
import { GHOST_VANISH, WHIRLWIND } from './animations';
import { GHOST } from './ghost';

/**
 * The ghost's release, the ending of the rework of 22 May 2006, as two videos show it (uploaded 10 September and
 * 12 December 2006; the ticks were read from their stills, good to about one either way): the crypt closed and fading
 * out, then the player and the ghost face to face inside it, its thanks in a chatbox without a continue line, the
 * whirlwind taking it, and a second view from above the churchyard that follows the whirlwind to the River Lum. The
 * minimap is black and the side tabs are gone throughout.
 *
 * The cameras, the whirlwind's three flights, its sound and where the player is left are a recording's (OSRS, revision 240), as the TSPS
 * project wrote them down (docs/f2p-varrock-parity.md, RestlessGhost.Quest.js at d9d9433). The videos show the same: the whirlwind at the
 * ghost's head leaves by the crypt's door (QcLBljlGwOo, 6:30), and the player stands in that doorway afterwards (6:40).
 *
 * The clock's tick 0 is the videos' second tick after "You put the skull in the coffin.".
 */
const FADE_IN = 3;
const STRANGER = 6;
const WHIRLWIND_TAKES_IT = 10;
const OUTSIDE = 12;
const TO_THE_RIVER = 14;
/** The videos rest on the river until the scene is rebuilt, 21 ticks after the skull is placed. */
const LENGTH = 19;

const GHOST_STANDS = { x: 3248, y: 3193 };
const OUT_OF_THE_DOOR = { x: 3244, y: 3193 };
const BY_THE_FENCE = { x: 3244, y: 3190 };
const IN_THE_RIVER = { x: 3253, y: 3181 };
const IN_THE_DOORWAY = { x: 3247, y: 3193 };
const flight = (from: { x: number; y: number }, to: { x: number; y: number }, duration: number) => ({
    from,
    to,
    gfx: WHIRLWIND,
    startHeight: 12,
    endHeight: 12,
    duration,
    slope: 30,
    offset: 0,
});
/** Jagex's shade_sigh. */
const GHOST_SIGH = 748;

/** The crypt's door, shut on the map, and its open leaf (door.plugin's pair). */
const DOOR = { id: 1530, at: { x: 3247, y: 3193 } };
const OPEN_DOOR = { id: 1531, at: { x: 3246, y: 3193 }, type: 0, rotation: 1 };

/** Until it is dark the player stands in the crypt where they laid the skull down, its door shut again (7_wYkNHq8rs, 12 December 2006, 8:25). */
export const ghostReleased = (from: { x: number; y: number }): Cutscene =>
    Cutscene.parse({
        id: 'restless_ghost_release',
        // The videos show this copy's southern edge cutting the river off, and the crypt without its roof, the floor above not being there
        // (27RndYNyFeM, 10 September 2006; QcLBljlGwOo, May 2007)
        stage: { around: { x: 3248, y: 3188 }, radiusChunks: 1, cut: 1 },
        player: { at: { x: from.x, y: from.y } },
        actors: { ghost: { npc: GHOST, at: GHOST_STANDS, face: 'SOUTH', enters: FADE_IN } },
        fade: false,
        // Four pictures a tick apart: nearly black, two lighter ones with the scroll open, and the full light (QcLBljlGwOo, 6:37 to 6:38.5)
        lightens: true,
        steps: [
            { at: 0, minimap: 'black' },
            { at: 0, tabs: 'hidden' },
            { at: 0, fade: 'out' },
            { at: FADE_IN, object: { remove: DOOR } },
            { at: FADE_IN, object: { add: OPEN_DOOR } },
            { at: FADE_IN, actor: 'player', teleport: { x: 3248, y: 3192 }, face: 'ghost' },
            {
                at: FADE_IN,
                camera: { moveTo: { x: 3252, y: 3193, height: 350 }, lookAt: { x: 3246, y: 3193, height: 200 } },
            },
            {
                at: FADE_IN,
                dialogue: [{ who: 'npc', actor: 'ghost', emote: Mood.happy, text: `Release! Thank you stranger..`, continue: false }],
            },
            { at: FADE_IN, actor: 'ghost', say: 'Release! Thank you' },
            { at: FADE_IN, fade: 'in' },
            { at: STRANGER, actor: 'ghost', say: 'stranger..' },
            { at: WHIRLWIND_TAKES_IT, actor: 'ghost', anim: GHOST_VANISH },
            { at: WHIRLWIND_TAKES_IT, sound: { id: GHOST_SIGH } },
            { at: WHIRLWIND_TAKES_IT, projectile: flight(GHOST_STANDS, OUT_OF_THE_DOOR, 60) },
            { at: OUTSIDE, actor: 'ghost', despawn: true },
            {
                at: OUTSIDE,
                camera: { moveTo: { x: 3240, y: 3193, height: 900 }, lookAt: { x: 3243, y: 3191, height: 25 } },
            },
            { at: OUTSIDE, projectile: flight(OUT_OF_THE_DOOR, BY_THE_FENCE, 60) },
            { at: TO_THE_RIVER, projectile: flight(BY_THE_FENCE, IN_THE_RIVER, 95) },
            { at: TO_THE_RIVER, camera: { lookAt: { ...IN_THE_RIVER, height: 25 }, speed: { base: 5, scale: 5 } } },
        ],
        length: LENGTH,
        end: { at: IN_THE_DOORWAY },
    });
