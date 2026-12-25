import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { activeWorld } from '@engine/world';
import { Emote, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import type { Arena } from '@engine/world/arena';
import type { Direction } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { type BossOutcome, startBossFight } from '../../../bosses/boss-fight';
import type { WeakenedStep } from '../../../bosses/weakened';
import { turnOn } from '../../../combat/core/turn-on';
import { setSummoningSeen, summoningSeen, wizardKilled, wizardsKilled } from '../stages';
import { DEMON_SLAYER, INCANTATION_WORDS, ensureIncantation, incantationOf } from './incantation';

/**
 * Delrith at the stone circle south of Varrock: the dark wizards summon him, Denath turns from Silverlight, and the
 * player fights him and the wizards in a private copy of the circle. Brought to nothing he becomes Weakened Delrith,
 * and the incantation finishes him: wrong, he rises at full hitpoints; right, he is banished and the fight is won.
 *
 * Rebuilt from an OSRS recording of the quest (cap1843, ticks 10110-10227; its NPC ids are ours by Jagex name: 5086-5088
 * the dark wizards 4658-4660, 5091 Denath "sneaky" 4663, 5079 Delrith 879): who stands where, the camera, the stone
 * table's explosion and its sounds, the chat heads, the fight's wizards, the banishing and the player's pose after it.
 * The lines are the OSRS wiki transcript's, as the recording shows them. Song 195, Delrith Summoning (`rs:song_195`),
 * plays through the summoning. The summoning's clock: tick 1 is the recording's 10111, and each dialogue holds it
 * while the player reads (the recording's next line comes on the click's tick, as here).
 *
 * The fight is a boss fight (`boss:delrith`) whose arena is not sealed: walking out of it leaves it, as 2009scape
 * gives up the fight when the player is more than eight tiles from the middle. The recording enters it and leaves it
 * without a fade (t10110, t10227).
 *
 * Where films of 2006 differ from the recording, they win: Denath runs off, and the incantation is said aloud (YouTube,
 * w7uLKC_rYfc of 25 December 2006, and 7J-eNJ66auE of 3 November).
 *
 * The summoning plays once: a player who leaves, or dies, comes back to the broken table and the wizards still alive (stages.ts).
 *
 * They find Delrith whole again beside it, to be attacked at once (film dNKWBS7xVls of 12 April 2007, 1:14).
 *
 * UNVERIFIED (DS-3): that it plays once and the dead stay dead are the game's own two varbits and the OSRS wiki's; the film is
 * cut before the player walks in. Ours: each wizard left where he stood and the first, if he lives, setting on the player at
 * once; which wizards died is remembered, where the game has only their number. A recording or a 2006-07 video of the walk
 * back in would settle it.
 */
export const CIRCLE = { x: 3227, y: 3369 };
// The stone table: whole (17454 qip_ds_stone_table), exploding (17436), Delrith rising from it (17437), broken (17438)
const STONE_TABLE = 17454;
const EXPLODING_STONE_TABLE = 17436;
const SUMMONING_STONE_TABLE = 17437;
const BROKEN_STONE_TABLE = 17438;
const TABLE = { x: CIRCLE.x, y: CIRCLE.y };
// Where the player watches from, and stays for the fight: the recording never moves them (SELF_EXT t10110-10135)
const WATCHING = { x: 3225, y: 3375, level: 0 };
// The wizards and Denath, by the recording's NPC_ADD at t10110
const WIZARD_1 = { x: 3226, y: 3371 };
const WIZARD_2 = { x: 3229, y: 3371 };
const WIZARD_3 = { x: 3226, y: 3368 };
const DENATH = { x: 3229, y: 3368 };
// Between the circle's southeast and east arches, and out of the picture (t10134-10143)
const DENATH_RUNS_TO = { x: 3239, y: 3368 };
// Off the table, on its south side (t10127, t10128)
const DELRITH_STEPS_DOWN = [
    { x: 3227, y: 3368 },
    { x: 3227, y: 3367 },
];
// Each faces the middle from their corner (the spawn facing in the same NPC_ADD)
const FACING = { first: 'SOUTHEAST', second: 'SOUTHWEST', third: 'NORTHEAST', denath: 'NORTHWEST' } as const;
// The explosion's four rocks fly from the table's corners three tiles out, and burst where they land (t10117, t10118)
const ROCKS = [
    { from: { x: 3227, y: 3369 }, to: { x: 3224, y: 3366 } },
    { from: { x: 3227, y: 3370 }, to: { x: 3224, y: 3373 } },
    { from: { x: 3228, y: 3369 }, to: { x: 3231, y: 3366 } },
    { from: { x: 3228, y: 3370 }, to: { x: 3231, y: 3373 } },
];
const ROCK_FLYING = 782;
const ROCK_BLAST = 783;
// Sounds, by Jagex name (gamevals)
const SUMMON_NPC = 188;
const DS_TABLE_EXPLOSION = 2988;
const DS_BREAK_TABLE = 2974;
const DS_DELRITH_APPEAR = 2980;
const DS_PORTAL_OPEN = 'rs:sound/ds_portal_open';
const DS_DELRITH_BANISHED = 'rs:sound/ds_delrith_banished';
const DS_REPLACE_TABLE = 'rs:sound/ds_replace_table';
const EQUIP_SILVERLIGHT = 'rs:sound/equip_silverlight';
// Sequences and the spot animation, by Jagex name
const CHANTING = 4617; // qip_ds_dark_wizard_chanting
const TABLE_EXPLOSION = 4622; // qip_ds_table_explosion
const DELRITH_SUMMONED = 4623; // qip_ds_delrith_summoned
const DELRITH_PORTAL_FAILED = 4620; // qip_ds_delrith_portal_failed
const DELRITH_BANISHED = 4624; // qip_ds_delrith_banished
const RECEIVING_SILVERLIGHT = 4604; // qip_ds_recieving_silverlight
const SWORD_GLINT = 778; // qip_ds_sword_glint
// Where the player stands for the quest's end, back in the world (t10227)
const COMPLETED_AT = new Position(3226, 3368, 0);
// UNVERIFIED (NS-71): Delrith left weakened is himself again after 100 ticks, at full hitpoints and waiting to be struck, as a
// wrong incantation leaves him. Lost City's note, "lasts 100 ticks in osrs" (quest_demon/delrith.rs2:10); the OSRS wiki says he "will
// disappear", with no time. A recording or 2006 video of a player leaving him weakened would settle it.
const WEAKENED_TICKS = 100;
/** How long each word of the incantation stands in the chatbox (t10179, 10186, 10195, 10201, 10206). */
const WORD_TICKS = 3;

const wizards = ['first', 'second', 'third', 'denath'];

export const delrithSummoned: Cutscene = Cutscene.parse({
    id: 'demon_slayer_delrith_summoned',
    stage: 'shared',
    player: { at: WATCHING },
    actors: {
        first: { npc: 'rs:dark_wizard:4658', at: WIZARD_1, face: FACING.first },
        second: { npc: 'rs:dark_wizard:4659', at: WIZARD_2, face: FACING.second },
        third: { npc: 'rs:dark_wizard:4660', at: WIZARD_3, face: FACING.third },
        denath: { npc: 'rs:denath:4663', at: DENATH, face: FACING.denath },
        // Size 2, rising from the table's tiles, facing south (t10121)
        delrith: { npc: 'rs:delrith', at: TABLE, face: 'SOUTH', enters: 7 },
    },
    steps: [
        // The minimap and the side tabs are gone for the summoning (MINIMAP_TOGGLE 2 and the tabs closed at t10110)
        { at: 0, song: 'rs:song_195' },
        { at: 0, minimap: 'black' },
        { at: 0, tabs: 'hidden' },
        // The player is nowhere in the picture, though the camera looks over their tile (w7uLKC_rYfc, 0:12 to 0:20)
        { at: 0, actor: 'player', hidden: true },
        ...wizards.map(actor => ({ at: 0, actor, anim: CHANTING })),
        // t10111: over the player's shoulder, at once, then a slow pan east
        { at: 1, camera: { moveTo: { x: 3224, y: 3376, height: 475 }, lookAt: { x: 3227, y: 3369, height: 300 } } },
        { at: 1, camera: { moveTo: { x: 3231, y: 3376, height: 475 }, speed: { base: 1, scale: 1 } } },
        {
            at: 1,
            dialogue: [
                {
                    who: 'npc',
                    actor: 'denath',
                    emote: 'HAPPY',
                    text: 'Arise, O mighty Delrith! Bring destruction to this soft, weak city!',
                },
            ],
        },
        // t10114: the four chant over their heads; the chorus speaks with wizard 2's head
        ...wizards.map(actor => ({ at: 1, actor, say: 'Arise, Delrith!' })),
        { at: 1, dialogue: [{ who: 'npc', actor: 'second', name: 'Dark wizards', emote: 'HAPPY', text: 'Arise, Delrith!' }] },
        // t10115: the spell, a box the game times itself; the table set to explode, the camera down on it
        { at: 1, object: { add: { id: EXPLODING_STONE_TABLE, at: TABLE } } },
        { at: 1, sound: { id: SUMMON_NPC } },
        { at: 1, dialogue: [{ who: 'text', text: 'The wizards cast an evil spell...', continue: false }] },
        { at: 1, camera: { lookAt: { x: 3227, y: 3369, height: 100 }, moveTo: { x: 3227, y: 3365, height: 500 } } },
        { at: 1, sound: { id: DS_TABLE_EXPLOSION } },
        // t10116-10118: the table explodes, rocks fly from its corners, the camera shakes for a tick, the rocks burst
        { at: 2, object: { animate: { id: EXPLODING_STONE_TABLE, at: TABLE, anim: TABLE_EXPLOSION } } },
        ...ROCKS.map(({ from, to }) => ({
            at: 3,
            projectile: { from, to, gfx: ROCK_FLYING, ticks: 1, startHeight: 0, endHeight: 0, slope: 0, offset: 0 },
        })),
        { at: 3, shake: { axis: 'x', jitter: 15, amplitude: 0, frequency: 0 } },
        ...ROCKS.map(({ to }) => ({ at: 4, spotAnim: { id: ROCK_BLAST, at: to } })),
        { at: 4, shake: { axis: 'x', jitter: 0, amplitude: 0, frequency: 0 } },
        // t10121: Delrith rises through the table, the camera lifting slowly to him
        { at: 7, actor: 'delrith', anim: DELRITH_SUMMONED },
        { at: 7, object: { remove: { id: EXPLODING_STONE_TABLE, at: TABLE } } },
        { at: 7, object: { add: { id: SUMMONING_STONE_TABLE, at: TABLE } } },
        { at: 7, sound: { id: DS_BREAK_TABLE, delay: 10 } },
        { at: 7, sound: { id: DS_DELRITH_APPEAR } },
        { at: 7, camera: { lookAt: { x: 3227, y: 3369, height: 400 }, speed: { base: 1, scale: 1 } } },
        // t10126: the table broken
        { at: 12, object: { remove: { id: SUMMONING_STONE_TABLE, at: TABLE } } },
        { at: 12, object: { add: { id: BROKEN_STONE_TABLE, at: TABLE } } },
        // t10127-10128: Delrith steps down over its far side, where the fight finds him
        { at: 13, actor: 'delrith', walk: DELRITH_STEPS_DOWN, forced: true },
        // t10128: behind the player
        { at: 14, camera: { moveTo: { x: 3226, y: 3375, height: 500 }, lookAt: { x: 3227, y: 3367, height: 300 } } },
        // t10129: the chanting stops as Denath laughs
        ...wizards.map(actor => ({ at: 15, actor, anim: null })),
        {
            at: 15,
            dialogue: [
                {
                    who: 'npc',
                    actor: 'denath',
                    emote: 'LAUGH',
                    text: 'Ha ha ha! At last you are free, my demonic brother! Rest now, and then have your revenge on this pitiful city!',
                },
            ],
        },
        // t10132: Delrith turns to the player
        { at: 15, actor: 'delrith', face: 'player' },
        { at: 15, dialogue: [{ who: 'npc', actor: 'first', emote: 'SHOCKED', text: "Who's that?" }] },
        { at: 15, dialogue: [{ who: 'npc', actor: 'denath', emote: 'WORRIED', text: 'Noo! Not Silverlight! Delrith is not ready yet!' }] },
        // t10134: the camera pulls slowly back and up. As his line comes up Denath runs out of the picture to the left, within a
        // second and a half (w7uLKC_rYfc, 0:29), where the recording has him walk
        { at: 15, actor: 'denath', run: [DENATH_RUNS_TO], cutShort: true },
        { at: 15, camera: { moveTo: { x: 3226, y: 3383, height: 1000 }, speed: { base: 1, scale: 1 } } },
        { at: 15, dialogue: [{ who: 'npc', actor: 'denath', emote: 'SKEPTICAL', text: "I've got to get out of here..." }] },
    ],
    length: 16,
    end: 'stay',
    fade: false,
});

/**
 * "Now what was that incantation again?" (angry, as the recording's chat head and Lost City 377's `<p,angry>` have it),
 * then a word at a time, as the player chooses them (cap1843 t10168-10206). Each is said over the player's head as well, and so in their
 * own chat (four films of 2006 and 2007, w7uLKC_rYfc at 1:17); the recording has the chatbox alone.
 */
const sayIncantation = async (player: Player): Promise<boolean | null> => {
    const said = await dialogue([player], [(player: unknown) => [Emote.ANGRY, 'Now what was that incantation again?']]);
    if (!said) {
        return null;
    }
    const chosen: string[] = [];
    for (let place = 0; place < INCANTATION_WORDS.length; place++) {
        let word: string | null = null;
        const choices = INCANTATION_WORDS.flatMap(candidate => [candidate, [execute(() => (word = candidate))]]);
        // Each of the five menus is headed "Select a word" (t10176, 10182, 10189, 10198, 10204)
        const answered = await dialogue([player], [(options: unknown) => titled('Select a word', choices)]);
        if (!answered || word === null) {
            return null;
        }
        const line = `${word}${place === INCANTATION_WORDS.length - 1 ? '!' : '...'}`;
        player.overhead(line);
        // A box the game times: the next menu, or the vortex, comes three ticks on without a click
        await dialogue([player], [(player: unknown) => [Emote.GENERIC, line]], { held: true });
        chosen.push(word);
        await activeWorld.ticks(WORD_TICKS);
    }
    return chosen.every((word, place) => word === incantationOf(player)[place]);
};

/** The table's state in each fight's copy of the circle, to be made whole again when Delrith is banished. */
const tables = new WeakMap<WorldInstance, LandscapeObject>();

const placeTable = (instance: WorldInstance, id: number): void => {
    const previous = tables.get(instance);
    if (previous) {
        instance.despawnGameObject(previous);
    }
    const table: LandscapeObject = { objectId: id, x: TABLE.x, y: TABLE.y, level: 0, type: 10, orientation: 0 };
    instance.spawnGameObject(table);
    tables.set(instance, table);
};

/**
 * Delrith weakened: the portal opens (t10168), the incantation is asked, and each answer does its part. The right one:
 * a box the game times, without continue, as he is sucked into the vortex with his banishing sound; 16 ticks later
 * he is gone, the table is whole again with its sound, and the last box (t10209-10225).
 */
export const delrithWeakened: WeakenedStep = {
    into: 'rs:weakened_delrith',
    sound: DS_PORTAL_OPEN,
    lasts: WEAKENED_TICKS,
    ask: sayIncantation,
    wrong: { animation: DELRITH_PORTAL_FAILED, message: 'The vortex collapses. That was the wrong incantation.' },
    right: {
        animation: DELRITH_BANISHED,
        sound: { id: DS_DELRITH_BANISHED, delay: 10 },
        messages: ['Delrith is sucked into the vortex...', '...back into the dark dimension from which he came.'],
        held: true,
        ticks: 16,
        gone: (npc, player) => {
            // The table shows itself whole to one who has no summoning behind them (t10225: the bit goes down with it)
            setSummoningSeen(player, false);
            placeTable(npc.instance, STONE_TABLE);
            player.playSound(DS_REPLACE_TABLE);
        },
    },
};

/** The dark wizards of the summoning, who can be killed. */
const WIZARDS = [
    { npc: 'rs:dark_wizard:4658', at: WIZARD_1, face: FACING.first },
    { npc: 'rs:dark_wizard:4659', at: WIZARD_2, face: FACING.second },
    { npc: 'rs:dark_wizard:4660', at: WIZARD_3, face: FACING.third },
] as const;
export const WIZARD_KEYS: string[] = WIZARDS.map(({ npc }) => npc);
/** Whose fight each wizard of a fight's own belongs to: the same wizards walk the shared world's circle. */
const fightOfWizard = new WeakMap<Npc, Player>();

/** A wizard has died: one of a fight's own does not come back in it (the count goes up as he is gone, t10155). */
export const onWizardDeath: npcDeathActionHandler = ({ npc }) => {
    const player = fightOfWizard.get(npc);
    if (player) {
        wizardKilled(player, npc.key);
    }
};

/**
 * The fight after the summoning: the broken table stays, and so do the summoning's wizards, where they stood (the
 * recording's NPCs go on into the fight, t10135-10227). Only the first wizard turns on the player at once, casting; the
 * other two are left to their own aggression. A wizard killed in an earlier fight is not there.
 */
const afterSummoning = async (arena: Arena, player: Player): Promise<void> => {
    placeTable(arena.instance, BROKEN_STONE_TABLE);
    const stand = (npc: string, at: { x: number; y: number }, face: Direction): Promise<Npc> =>
        activeWorld.spawnNpc(npc, new Position(at.x, at.y, 0), face, 0, arena.instance, { respawn: false });
    const dead = wizardsKilled(player.getQuest(DEMON_SLAYER));
    for (const { npc, at, face } of WIZARDS.filter(wizard => !dead.includes(wizard.npc))) {
        const wizard = await stand(npc, at, face);
        fightOfWizard.set(wizard, player);
        if (npc === WIZARDS[0].npc) {
            turnOn(wizard, player);
        }
    }
};

/** The quest's end, back in the world: the player on the circle, raising Silverlight with its glint and sound (t10227). */
const raiseSilverlight = (player: Player): void => {
    player.teleport(COMPLETED_AT);
    player.playAnimation(RECEIVING_SILVERLIGHT);
    player.playGraphics({ id: SWORD_GLINT, height: 0, delay: 0 });
    player.playSound(EQUIP_SILVERLIGHT);
};

/**
 * The summoning, the first time, then the fight with Delrith and the wizards, in a private copy of the circle. Settles when the fight
 * is over: won (banished, the player raising Silverlight on the circle), died, or left (walked out of the circle or
 * logged out).
 */
export const startDelrithEncounter = async (player: Player): Promise<BossOutcome> => {
    ensureIncantation(player);
    const fight = await startBossFight(player, 'boss:delrith', {
        around: new Position(CIRCLE.x, CIRCLE.y, 0),
        fade: false,
        before: async arena => {
            if (!summoningSeen(player.getQuest(DEMON_SLAYER))) {
                const outcome = await playCutscene(player, delrithSummoned);
                if (outcome !== 'finished' || !arena.open) {
                    return;
                }
                setSummoningSeen(player, true);
            }
            await afterSummoning(arena, player);
        },
    });
    const outcome = await fight.outcome;
    if (outcome === 'won') {
        raiseSilverlight(player);
    }
    return outcome;
};
