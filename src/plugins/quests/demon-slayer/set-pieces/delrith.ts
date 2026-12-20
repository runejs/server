import { activeWorld } from '@engine/world';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Arena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import { type BossOutcome, startBossFight } from '../../../bosses/boss-fight';
import type { WeakenedStep } from '../../../bosses/weakened';
import { turnOn } from '../../../combat/core/turn-on';
import { INCANTATION_WORDS, ensureIncantation, incantationOf } from './incantation';

/**
 * Delrith at the stone circle south of Varrock: the dark wizards summon him, Denath flees from Silverlight, and the
 * player fights him and the wizards in a private copy of the circle. Brought to nothing he becomes Weakened Delrith,
 * and the incantation finishes him: wrong, he rises at full hitpoints; right, he is banished and the fight is won.
 *
 * From 2009scape's DemonSlayerCutscene, DenathDialogue and DelrithDialoguePlugin on the circle's region (12852, base
 * 3200,3328): the wizards 4658, 4659, 4660 and Denath 4662 chant (4617, qip_ds_dark_wizard_chanting) around the middle
 * (base+27,42); the stone table appears (17437, qip_ds_stone_table_summoning) and breaks (17438) as Delrith rises
 * (4623, qip_ds_delrith_summoned); Denath runs west; three 4658s stay and fight. A wrong incantation: 4620
 * (qip_ds_delrith_portal_failed); the right one: 4624 (qip_ds_delrith_banished), ten ticks. The lines are the OSRS
 * wiki transcript's. Song 195, Delrith Summoning (`rs:song_195`, named in the server's song list), plays through the summoning.
 *
 * The fight is a boss fight (`boss:delrith`) whose arena is not sealed: walking out of it leaves it, as 2009scape
 * gives up the fight when the player is more than eight tiles from the middle.
 */
export const CIRCLE = { x: 3227, y: 3369 };
const STONE_TABLE = 17437;
const BROKEN_STONE_TABLE = 17438;
const WIZARD_TILES = [
    { x: 3229, y: 3368 },
    { x: 3226, y: 3368 },
    { x: 3226, y: 3371 },
];

export const delrithSummoned: Cutscene = Cutscene.parse({
    id: 'demon_slayer_delrith_summoned',
    stage: 'shared',
    player: { at: { x: 3229, y: 3375, level: 0 }, face: 'SOUTH' },
    actors: {
        first: { npc: 'rs:dark_wizard:4658', at: { x: 3229, y: 3371 }, face: 'WEST' },
        second: { npc: 'rs:dark_wizard:4659', at: { x: 3229, y: 3368 }, face: 'WEST' },
        third: { npc: 'rs:dark_wizard:4660', at: { x: 3226, y: 3371 }, face: 'EAST' },
        denath: { npc: 'rs:denath:4662', at: { x: 3226, y: 3368 }, face: 'EAST' },
        delrith: { npc: 'rs:delrith', at: { x: 3227, y: 3368 }, face: 'NORTH', enters: 7 },
    },
    steps: [
        { at: 0, song: 'rs:song_195' },
        { at: 0, camera: { moveTo: { x: 3231, y: 3379, height: 460 }, lookAt: { x: 3227, y: 3369, height: 100 } } },
        ...['first', 'second', 'third', 'denath'].flatMap(actor => [
            { at: 0, actor, face: { x: 3227, y: 3370 } },
            { at: 0, actor, anim: 4617 },
        ]),
        {
            at: 4,
            dialogue: [
                {
                    who: 'npc',
                    actor: 'denath',
                    emote: 'ANGRY',
                    text: 'Arise, O mighty Delrith! Bring destruction to this soft, weak city!',
                },
            ],
        },
        ...['first', 'second', 'third', 'denath'].map(actor => ({ at: 5, actor, say: 'Arise, Delrith!' })),
        { at: 5, dialogue: [{ who: 'npc', actor: 'first', emote: 'ANGRY', text: 'Arise, Delrith!' }] },
        { at: 6, actor: 'player', teleport: { x: 3228, y: 3363 } },
        { at: 6, object: { add: { id: STONE_TABLE, at: { x: 3227, y: 3369 } } } },
        { at: 6, camera: { moveTo: { x: 3227, y: 3360, height: 380 }, lookAt: { x: 3227, y: 3369, height: 120 } } },
        { at: 6, dialogue: [{ who: 'text', text: 'The wizards cast an evil spell...' }] },
        { at: 7, actor: 'delrith', anim: 4623 },
        { at: 7, object: { remove: { id: STONE_TABLE, at: { x: 3227, y: 3369 } } } },
        { at: 7, object: { add: { id: BROKEN_STONE_TABLE, at: { x: 3227, y: 3369 } } } },
        { at: 8, actor: 'player', teleport: { x: 3226, y: 3376 } },
        { at: 8, camera: { moveTo: { x: 3226, y: 3380, height: 400 }, lookAt: { x: 3227, y: 3368, height: 150 } } },
        {
            at: 9,
            dialogue: [
                {
                    who: 'npc',
                    actor: 'denath',
                    emote: 'LAUGH_EVIL',
                    text: 'Ha ha ha! At last you are free, my demonic brother! Rest now, and then have your revenge on this pitiful city!',
                },
            ],
        },
        ...['first', 'second', 'third', 'denath'].flatMap(actor => [
            { at: 10, actor, anim: null },
            { at: 10, actor, face: 'player' },
        ]),
        { at: 10, dialogue: [{ who: 'npc', actor: 'first', emote: 'SHOCKED', text: "Who's that?" }] },
        {
            at: 11,
            dialogue: [
                { who: 'npc', actor: 'denath', emote: 'SHOCKED', text: 'Noo! Not Silverlight! Delrith is not ready yet!' },
                { who: 'npc', actor: 'denath', emote: 'WORRIED', text: "I've got to get out of here..." },
            ],
        },
        { at: 12, actor: 'denath', run: [{ x: 3218, y: 3368 }], ticks: 5 },
        { at: 17, actor: 'denath', despawn: true },
        { at: 17, actor: 'player', teleport: { x: 3224, y: 3370 } },
        { at: 17, camera: 'reset' },
    ],
    length: 18,
    end: 'stay',
    fade: false,
});

/** "Now what was that incantation again?", then a word at a time, as the player chooses them. */
const sayIncantation = async (player: Player): Promise<boolean | null> => {
    const said = await dialogue([player], [(player: unknown) => [Emote.GENERIC, 'Now what was that incantation again?']]);
    if (!said) {
        return null;
    }
    const chosen: string[] = [];
    for (let place = 0; place < INCANTATION_WORDS.length; place++) {
        let word: string | null = null;
        const choices = INCANTATION_WORDS.flatMap(candidate => [candidate, [execute(() => (word = candidate))]]);
        const answered = await dialogue([player], [(options: unknown) => choices]);
        if (!answered || word === null) {
            return null;
        }
        const line = `${word}${place === INCANTATION_WORDS.length - 1 ? '!' : '...'}`;
        player.overhead(line);
        await dialogue([player], [(player: unknown) => [Emote.GENERIC, line]]);
        chosen.push(word);
    }
    return chosen.every((word, place) => word === incantationOf(player)[place]);
};

/** Delrith weakened: the incantation, and what each answer does. */
export const delrithWeakened: WeakenedStep = {
    into: 'rs:weakened_delrith',
    ask: sayIncantation,
    wrong: { animation: 4620, message: 'The vortex collapses. That was the wrong incantation.' },
    right: {
        animation: 4624,
        messages: ['Delrith is sucked into the vortex...', '...back into the dark dimension from which he came.'],
        ticks: 10,
    },
};

/** The fight after the summoning: the broken stone table stays, and three of the wizards stand their ground. */
const afterSummoning = async (arena: Arena, player: Player): Promise<void> => {
    arena.instance.spawnGameObject({
        objectId: BROKEN_STONE_TABLE,
        x: CIRCLE.x,
        y: CIRCLE.y,
        level: 0,
        type: 10,
        orientation: 0,
    });
    const wizards: Npc[] = [];
    for (const tile of WIZARD_TILES) {
        wizards.push(
            await activeWorld.spawnNpc('rs:dark_wizard:4658', new Position(tile.x, tile.y, 0), 'SOUTH', 2, arena.instance, {
                respawn: false,
            }),
        );
    }
    for (const wizard of wizards) {
        turnOn(wizard, player);
    }
};

/**
 * The summoning, then the fight with Delrith and the wizards, in a private copy of the circle. Settles when the fight
 * is over: won (banished), died, or left (walked out of the circle or logged out).
 */
export const startDelrithEncounter = async (player: Player): Promise<BossOutcome> => {
    ensureIncantation(player);
    const fight = await startBossFight(player, 'boss:delrith', {
        around: new Position(CIRCLE.x, CIRCLE.y, 0),
        before: async arena => {
            const outcome = await playCutscene(player, delrithSummoned);
            if (outcome === 'finished' && arena.open) {
                await afterSummoning(arena, player);
            }
        },
    });
    const outcome = await fight.outcome;
    if (outcome === 'won') {
        player.sendMessage('You scurry away from the enraged dark wizards having defeated the demon.');
    }
    return outcome;
};
