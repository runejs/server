import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { Mood } from '@plugins/quests/mesanim';
import { CHICKEN, ERNEST, ODDENSTEIN } from './stages';

/**
 * Oddenstein's machine turns Ernest back: 2009scape's ProfessorOddensteinPlugin, tick for tick from "Oddenstein
 * starts up the machine.": a tick later the professor works the controls (832, human_pickuptable) facing the machine
 * at 3112,3367; the next the machine hums and shakes, the weaken spell's cast on him (105, at height 96) and its bolt
 * (106) flying to the chicken; two ticks after that Ernest stands where the chicken was, and thanks the player.
 * 2009scape puts the weaken spell's impact (107) on the professor a tick later; here it is on Ernest as the bolt lands,
 * with Jagex's chicken_into_human sound (1564). Oddenstein's "Let's get this fixed then." is the OSRS transcript's.
 *
 * 2009scape plays it in the world, hiding its chicken from the player for good; here it is a private stage of the
 * room, and the world's chicken, multi-NPC 3290, is gone for the player once the quest is done (stages.ts). Tiles: 2009scape's for the professor
 * (3111,3367, in the machine's nook) and the chicken (3110,3366); the player stands west of the chicken.
 */
const CASTING = 105;
const BOLT = 106;
const IMPACT = 107;
const CASTING_HEIGHT = 96;
const WORKING_THE_MACHINE = 832;
const CHICKEN_INTO_HUMAN = 1564;

/** 2009scape's projectile heights, 40 and 36 (in quarters of a tile's height step). */
const BOLT_FROM = 40;
const BOLT_TO = 36;

/** Ernest's thanks name the player as 2004scape does, sir or m'lady. */
export const machineCutscene = (male: boolean): Cutscene =>
    Cutscene.parse({
        id: `ernest_the_chicken_machine_${male ? 'sir' : 'lady'}`,
        stage: { around: { x: 3110, y: 3366, level: 2 }, radiusChunks: 1 },
        player: { at: { x: 3109, y: 3366 }, face: 'EAST' },
        actors: {
            oddenstein: { npc: ODDENSTEIN, at: { x: 3111, y: 3367 }, face: 'WEST' },
            chicken: { npc: CHICKEN, at: { x: 3110, y: 3366 }, face: 'WEST' },
        },
        steps: [
            // UNVERIFIED (MR-13): the camera, ours; no source has it move here. A film of the scene would settle it
            { at: 0, camera: { moveTo: { x: 3106, y: 3363, height: 520 }, lookAt: { x: 3111, y: 3367, height: 150 } } },
            { at: 0, actor: 'player', face: 'oddenstein' },
            { at: 4, dialogue: [{ who: 'npc', actor: 'oddenstein', emote: Mood.happy, text: `Let's get this fixed then.` }] },
            { at: 5, message: 'Oddenstein starts up the machine.' },
            { at: 6, actor: 'oddenstein', face: { x: 3112, y: 3367 }, anim: WORKING_THE_MACHINE },
            { at: 7, message: 'The machine hums and shakes.' },
            { at: 7, actor: 'oddenstein', gfx: { id: CASTING, height: CASTING_HEIGHT } },
            { at: 7, projectile: { from: 'oddenstein', to: 'chicken', gfx: BOLT, ticks: 2, startHeight: BOLT_FROM, endHeight: BOLT_TO } },
            { at: 7, actor: 'player', face: 'chicken' },
            { at: 9, actor: 'chicken', transform: ERNEST, gfx: { id: IMPACT, height: CASTING_HEIGHT } },
            { at: 9, sound: { id: CHICKEN_INTO_HUMAN } },
            { at: 10, actor: 'chicken', face: 'player' },
            {
                at: 10,
                dialogue: [
                    {
                        who: 'npc',
                        actor: 'chicken',
                        emote: Mood.happy,
                        text: `Thank you ${male ? 'sir' : `m'lady`}. It was dreadfully irritating being a chicken. How can I ever thank you?`,
                    },
                    { who: 'player', emote: Mood.shifty, text: `Well a cash reward is always nice...` },
                    { who: 'npc', actor: 'chicken', emote: Mood.neutral, text: `Of course, of course.` },
                ],
            },
        ],
        end: 'return',
    });
