import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Mood } from '@plugins/quests/mesanim';
import { type Colour, GENERALS, GRUBFOOT } from './stages';

/**
 * Grubfoot tries the armour on, one cutscene for each colour, on a private stage around the generals' hut: Wartface (4494)
 * and Bentnoze (4493) side by side, the player beside them, all looking west to the changing room's curtain (16558, on the
 * east edge of 2953,3511), out of which Grubfoot comes changed. The player turns to each general as he speaks, and both turn
 * to the player for the thanks. All of it is on a video of 25 May 2007 (FVdWI8uTVH8; see tryOn); the tiles are 2009scape's,
 * which agree with it. The curtain's opening and closing are Jagex's curtain_open (4346) and curtain_closing (4347); the
 * verdicts are the OSRS transcript's.
 */

const CURTAIN = { id: 16558, at: { x: 2953, y: 3511 } };
const CURTAIN_OPEN = 4346;
const CURTAIN_CLOSING = 4347;

const BY_THE_CURTAIN = { x: 2954, y: 3511 };
const BEHIND_THE_CURTAIN = { x: 2953, y: 3511 };
/** Before Wartface, where Grubfoot stands to be sent off. */
const BEFORE_WARTFACE = { x: 2957, y: 3511 };

/** How far he strolls from the curtain once he is changed: up to beside the generals, on both films. */
const STROLLS = 3;

/**
 * The tick of the first line, and the one he asks what they think. On each film a box follows the last in the tick it is clicked
 * away, whether or not he has come up to the generals yet, so all that is said between two waits stands at one tick: the clock
 * waits for every click, and goes on from the last.
 */
const SENT_FOR = 1;
const ASKS = SENT_FOR + 12;

type Speaker = 'wartface' | 'bentnoze' | 'player';
/** A line of the generals' verdict; `toPlayer` turns both generals to the player as it is said. */
type Reaction = [Speaker, string, { toPlayer: true }?];

const line = ([who, text]: Reaction) =>
    who === 'player' ? { who: 'player' as const, emote: Mood.quiz, text } : { who: 'npc' as const, actor: who, emote: Mood.goblin, text };

/**
 * As a video of 25 May 2007 shows all three (FVdWI8uTVH8, 4:14, 4:44 and 5:18): no fade, the minimap black and the side tabs
 * gone, the camera from the first line on (worked out from the floor's tile lines), and the changing room's ticks, the same
 * in each; and so does one of 7 October 2006 (CZ0g7pr1-9g, 4:22, 5:12 and 5:41). He strolls about while they judge him.
 */
/** A cutscene in which Grubfoot, wearing `from`, comes out of the changing room in `to`, and the generals react. */
const tryOn = (id: string, from: string, to: string, colour: Colour, reactions: Reaction[]): Cutscene => {
    const reacting = reactions.flatMap(([who, text, turn]) => [
        ...(who === 'player' ? [] : [{ at: ASKS, actor: 'player', face: who }]),
        ...(turn?.toPlayer ? ['wartface', 'bentnoze'].map(general => ({ at: ASKS, actor: general, face: 'player' })) : []),
        { at: ASKS, dialogue: [line([who, text])] },
    ]);
    return Cutscene.parse({
        id,
        stage: { around: { x: 2957, y: 3512, level: 0 }, radiusChunks: 1 },
        player: { at: { x: 2957, y: 3513 }, face: 'NORTH' },
        actors: {
            wartface: { npc: GENERALS.rework.wartface, at: { x: 2958, y: 3511 }, face: 'WEST' },
            bentnoze: { npc: GENERALS.rework.bentnoze, at: { x: 2958, y: 3512 }, face: 'WEST' },
            grubfoot: { npc: from, at: BY_THE_CURTAIN, face: 'WEST' },
        },
        fade: false,
        steps: [
            { at: 0, minimap: 'black' },
            { at: 0, tabs: 'hidden' },
            { at: 0, actor: 'player', face: 'wartface' },
            { at: SENT_FOR, camera: { moveTo: { x: 2961, y: 3514, height: 450 }, lookAt: { x: 2955, y: 3511, height: 0 } } },
            { at: SENT_FOR, dialogue: [{ who: 'npc', actor: 'wartface', emote: Mood.goblin, text: `Grubfoot!` }] },
            { at: SENT_FOR, actor: 'grubfoot', walk: [BEFORE_WARTFACE], ticks: 4 },
            { at: SENT_FOR, actor: 'player', face: 'grubfoot' },
            { at: SENT_FOR, dialogue: [{ who: 'npc', actor: 'grubfoot', emote: Mood.goblin, text: `Yes General Wartface sir?` }] },
            { at: SENT_FOR, actor: 'player', face: 'wartface' },
            { at: SENT_FOR, dialogue: [{ who: 'npc', actor: 'wartface', emote: Mood.goblin, text: `Put on this armour!` }] },
            { at: SENT_FOR, actor: 'grubfoot', walk: [BY_THE_CURTAIN], ticks: 4 },
            { at: SENT_FOR, actor: 'player', face: 'grubfoot' },
            { at: SENT_FOR, dialogue: [{ who: 'text', text: `Grubfoot goes into the changing room...`, continue: false }] },
            { at: SENT_FOR + 5, object: { animate: { ...CURTAIN, anim: CURTAIN_OPEN } } },
            { at: SENT_FOR + 5, actor: 'grubfoot', walk: [BEHIND_THE_CURTAIN], forced: true },
            { at: SENT_FOR + 6, object: { animate: { ...CURTAIN, anim: CURTAIN_CLOSING } } },
            { at: SENT_FOR + 8, actor: 'grubfoot', transform: to },
            { at: SENT_FOR + 10, object: { animate: { ...CURTAIN, anim: CURTAIN_OPEN } } },
            { at: SENT_FOR + 10, actor: 'grubfoot', walk: [BY_THE_CURTAIN], forced: true },
            { at: SENT_FOR + 10, dialogue: [{ who: 'text', text: `...And emerges wearing ${colour} armour.`, continue: false }] },
            { at: SENT_FOR + 11, object: { animate: { ...CURTAIN, anim: CURTAIN_CLOSING } } },
            { at: ASKS, actor: 'grubfoot', strolls: STROLLS },
            { at: ASKS, dialogue: [{ who: 'npc', actor: 'grubfoot', emote: Mood.goblin, text: `What do you think?` }] },
            ...reacting,
        ],
        length: ASKS + 1,
        end: 'return',
    });
};

// The three talks' words are those of films of 7 October 2006 (CZ0g7pr1-9g) and 25 May 2007 (FVdWI8uTVH8, 4:15 to 5:33);
// OSRS's transcript differs where the comments say so.
/** The orange armour: too bright. */
export const ORANGE_TRY_ON = tryOn('goblin_diplomacy_orange', GRUBFOOT.brown, GRUBFOOT.orange, 'orange', [
    ['wartface', `No I don't like that much.`],
    ['bentnoze', `It clashes with skin colour.`],
    ['wartface', `We need darker colour, like blue.`],
    ['bentnoze', `Yeah blue might be good.`],
    ['wartface', `Human! Get us blue armour!`, { toPlayer: true }],
]);

/** The blue armour: not a goblin colour. The player's mood is 2004scape's for the line, the words the film's (5:03). */
export const BLUE_TRY_ON = tryOn('goblin_diplomacy_blue', GRUBFOOT.orange, GRUBFOOT.blue, 'blue', [
    ['bentnoze', `That not right. Not goblin colour at all.`],
    ['wartface', `Goblins wear dark earthy colours like brown.`],
    ['bentnoze', `Yeah brown might be good.`],
    ['wartface', `Human! Get us brown armour!`, { toPlayer: true }],
    ['player', `I thought that was the armour you were changing from. Never mind, anything is worth a try.`],
]);

/**
 * The plain goblin mail, the brown they started with: a deal, and the reward, both generals turned to the player. The
 * scroll follows at once; OSRS has "You have reward now." and the player's "Thanks... I think...".
 */
export const BROWN_TRY_ON = tryOn('goblin_diplomacy_brown', GRUBFOOT.blue, GRUBFOOT.brown, 'brown', [
    ['wartface', `That colour quite nice. Me can see myself wearing that.`],
    ['bentnoze', `It a deal then. Brown armour it is.`],
    ['wartface', `Thank you for sorting out our argument. Take this gold bar as reward!`, { toPlayer: true }],
]);

export const TRY_ONS: { [colour in Colour]: Cutscene } = {
    orange: ORANGE_TRY_ON,
    blue: BLUE_TRY_ON,
    brown: BROWN_TRY_ON,
};
