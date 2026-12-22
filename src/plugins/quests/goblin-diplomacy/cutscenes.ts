import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Mood } from '@plugins/quests/mesanim';
import { type Colour, GENERALS, GRUBFOOT } from './stages';

/**
 * Grubfoot tries the armour on: 2009scape's GDiplomacyCutscene and GoblinGeneralDialogue, one cutscene for each
 * colour. 2009scape plays it in its own copy of the village's region; here it is a private stage around the generals'
 * hut. Its tiles are 2009scape's: Wartface (4494) and Bentnoze (4493) side by side at the hut's west end, Grubfoot by
 * the changing curtain (16558, on the east edge of 2953,3511), the player south of the generals, everyone facing
 * west. 2009scape stands its camera at the player's tile +4,+1 looking west; here it looks down at the hut towards
 * the curtain.
 *
 * 2009scape changes Grubfoot in view a tick before he steps behind the curtain; here he changes out of sight. The
 * curtain's opening and closing are Jagex's curtain_open (4346) and curtain_closing (4347), in the 435 cache.
 * Its two "Grubfoot goes into the changing room..." messages hold no click and are timed as 2009scape has them. He asks
 * "What do you think?" from beside the curtain, in full view, as the OSRS wiki's still of the scene has him, where
 * 2009scape walks him back to Wartface; then the player turns to each general as he speaks, as 2009scape has it. The
 * verdicts are the OSRS transcript's.
 */

const CURTAIN = { id: 16558, at: { x: 2953, y: 3511 } };
const CURTAIN_OPEN = 4346;
const CURTAIN_CLOSING = 4347;

const BY_THE_CURTAIN = { x: 2954, y: 3511 };
const BEHIND_THE_CURTAIN = { x: 2953, y: 3511 };
/** Before Wartface, where 2009scape walks Grubfoot to stand. */
const BEFORE_WARTFACE = { x: 2957, y: 3511 };

/** The tick he is sent off to change, and the one the generals start to judge, after his question. */
const CHANGING = 7;
const VERDICT = CHANGING + 13;

type Speaker = 'wartface' | 'bentnoze' | 'player';
/** A line of the generals' verdict; `toPlayer` turns both generals to the player as it is said. */
type Reaction = [Speaker, string, { toPlayer: true }?];

const line = ([who, text]: Reaction) =>
    who === 'player' ? { who: 'player' as const, emote: Mood.quiz, text } : { who: 'npc' as const, actor: who, emote: Mood.goblin, text };

/**
 * As a video of 25 May 2007 shows all three (FVdWI8uTVH8, 4:14, 4:44 and 5:18): no fade, the minimap black and the side tabs
 * gone, the camera from the first line on (worked out from the floor's tile lines), and the changing room's ticks, the same
 * in each. He stays by the curtain while they judge him; that he strays from it in two of them is his ordinary wandering.
 */
/** A cutscene in which Grubfoot, wearing `from`, comes out of the changing room in `to`, and the generals react. */
const tryOn = (id: string, from: string, to: string, colour: Colour, reactions: Reaction[]): Cutscene => {
    const reacting = reactions.flatMap(([who, text, turn], index) => {
        const at = VERDICT + index;
        return [
            ...(who === 'player' ? [] : [{ at, actor: 'player', face: who }]),
            ...(turn?.toPlayer ? ['wartface', 'bentnoze'].map(general => ({ at, actor: general, face: 'player' })) : []),
            { at, dialogue: [line([who, text])] },
        ];
    });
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
            { at: 1, camera: { moveTo: { x: 2961, y: 3514, height: 450 }, lookAt: { x: 2955, y: 3511, height: 0 } } },
            { at: 1, dialogue: [{ who: 'npc', actor: 'wartface', emote: Mood.goblin, text: `Grubfoot!` }] },
            { at: 2, actor: 'grubfoot', walk: [BEFORE_WARTFACE], ticks: 4 },
            { at: 2, actor: 'player', face: 'grubfoot' },
            { at: 2, dialogue: [{ who: 'npc', actor: 'grubfoot', emote: Mood.goblin, text: `Yes General Wartface sir?` }] },
            { at: 6, actor: 'grubfoot', face: 'wartface' },
            { at: 6, actor: 'player', face: 'wartface' },
            { at: 6, dialogue: [{ who: 'npc', actor: 'wartface', emote: Mood.goblin, text: `Put on this armour!` }] },
            { at: CHANGING, actor: 'grubfoot', walk: [BY_THE_CURTAIN], ticks: 4 },
            { at: CHANGING, actor: 'player', face: 'grubfoot' },
            { at: CHANGING, dialogue: [{ who: 'text', text: `Grubfoot goes into the changing room...`, continue: false }] },
            { at: CHANGING + 5, object: { animate: { ...CURTAIN, anim: CURTAIN_OPEN } } },
            { at: CHANGING + 5, actor: 'grubfoot', walk: [BEHIND_THE_CURTAIN], forced: true },
            { at: CHANGING + 6, object: { animate: { ...CURTAIN, anim: CURTAIN_CLOSING } } },
            { at: CHANGING + 8, actor: 'grubfoot', transform: to },
            { at: CHANGING + 10, object: { animate: { ...CURTAIN, anim: CURTAIN_OPEN } } },
            { at: CHANGING + 10, actor: 'grubfoot', walk: [BY_THE_CURTAIN], forced: true },
            { at: CHANGING + 10, dialogue: [{ who: 'text', text: `...And emerges wearing ${colour} armour.`, continue: false }] },
            { at: CHANGING + 11, object: { animate: { ...CURTAIN, anim: CURTAIN_CLOSING } } },
            { at: CHANGING + 12, dialogue: [{ who: 'npc', actor: 'grubfoot', emote: Mood.goblin, text: `What do you think?` }] },
            ...reacting,
        ],
        length: VERDICT + reactions.length,
        end: 'return',
    });
};

// The three talks' words are those of a video of 25 May 2007 (FVdWI8uTVH8, 4:15 to 5:33), after the rework of July 2006;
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
