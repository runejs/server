import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Tile } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import type { Direction } from '@engine/world/direction';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { swingDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import {
    ARENA_ENTER,
    BOUNCER_CAGE,
    FREE_JEREMY,
    OGRE_AT_JUSTIN,
    SCORPION_CAGE,
    TO_THE_CELLS,
    ogreAttacksJustin,
    outOfCage,
    releaseBouncer,
    releaseScorpion,
} from './cutscenes';
import {
    BOUNCER,
    GENERAL_KHAZARD,
    GUARD,
    JEREMY,
    JEREMY_IN_ARENA,
    JUSTIN,
    OGRE,
    SCORPION,
    SKULL,
    Stage,
    TOWN_GUARD,
    inArena,
    npcNear,
    setStage,
    stageOf,
    tile,
    tilesApart,
} from './stages';

/**
 * The arena and its fights: Lost City 377's quest_arena.rs2 (the arena's door, `arena_enter`, the cages' releases),
 * jeremy_servil.rs2 (`free_jeremy_servil`, `ogre_attack_justin`), general_khazard.rs2 (the General's set pieces),
 * and the death scripts of the ogre, the scorpion, Bouncer and the General. The words are the OSRS transcript's where
 * they differ from Lost City's.
 *
 * Lost City adds the ogre, the scorpion, Bouncer and the angry General to the shared world. Here they are the
 * player's own: put up in the player's personal instance, seen and fought by them alone, ordinary deaths (keep 3,
 * drop the rest) when they win. They go when the player leaves the arena floor (377's zone, where the kills count),
 * as the General gives up a player who runs. The shared world's arena keeps its own creatures in their cages, and
 * its Jeremy, Justin and General to talk to.
 */

type Fighter = 'ogre' | 'scorpion' | 'bouncer' | 'general';

const FIGHTER_NPCS: Record<Fighter, string> = { ogre: OGRE, scorpion: SCORPION, bouncer: BOUNCER, general: GENERAL_KHAZARD };

/** Where the angry General comes in: 377's npc_add(0_40_49_46_18, general_khazard). */
const GENERAL_COMES_IN = { x: 2606, y: 3154 };

/** 377's p_aprange(2): how near an approach-option NPC answers from, through cell bars. */
const APPROACH_RANGE = 2;

const fightersOf = new WeakMap<Player, Map<Fighter, Npc>>();

const alive = (npc: Npc | undefined): npc is Npc => npc !== undefined && npc.exists && !isDying(npc);

/** The player's own creature or General, while it stands. */
export const fighterOf = (player: Player, fighter: Fighter): Npc | undefined => {
    const npc = fightersOf.get(player)?.get(fighter);
    return alive(npc) ? npc : undefined;
};

/** Puts up one of the player's fights where the script adds it, in place of any of that kind still standing. */
const putUp = async (player: Player, fighter: Fighter, at: Tile, face: Direction): Promise<Npc> => {
    fighterOf(player, fighter)?.despawn();
    const npc = await activeWorld.spawnNpc(FIGHTER_NPCS[fighter], tile(at.x, at.y), face, 0, player.personalInstance, {
        respawn: false,
    });
    let fighters = fightersOf.get(player);
    if (!fighters) {
        fighters = new Map();
        fightersOf.set(player, fighters);
    }
    fighters.set(fighter, npc);
    return npc;
};

/** The player left the arena floor: their fights there are over. */
export const leftArena = (player: Player): void => {
    for (const npc of fightersOf.get(player)?.values() ?? []) {
        if (alive(npc)) {
            npc.despawn();
        }
    }
    fightersOf.delete(player);
};

/** Where the player stands, as a cutscene's tile. */
const standing = (player: Player): Tile => ({ x: player.position.x, y: player.position.y, level: player.position.level });

/** 2004scape's ~forcemove: the player stepped a tile a tick, diagonally first, until they stand on `to`. */
const forceMove = async (player: Player, to: { x: number; y: number }): Promise<void> => {
    while (player.position.x !== to.x || player.position.y !== to.y) {
        const { x, y, level } = player.position;
        player.teleport(new Position(x + Math.sign(to.x - x), y + Math.sign(to.y - y), level));
        await player.delayManager.scriptDelay(0);
    }
};

/**
 * An approach option (377's apnpc1 with p_aprange(2)): the player walks until within two tiles of the NPC with a
 * clear line to it, and talks from there, through a cell's bars.
 */
export const approach =
    (handler: npcInteractionActionHandler): npcInteractionActionHandler =>
    action => {
        const { player, npc } = action;
        player.interact({
            target: { kind: 'actor', actor: npc },
            arriveDelay: false,
            reach: actor =>
                tilesApart(actor.position, npc.position) <= APPROACH_RANGE &&
                hasLineOfSight(actor.position, npc.position, 1, npc.size, actor.instance),
            run: async () => {
                await handler(action);
            },
        });
    };

// --- The announcer ---

const announce = (player: Player, words: string): Promise<boolean> => dialogue([player], [text => words]);

const SCORPION_FIGHT = `From above you hear a voice..... 'Ladies and gentlemen! Let today's first fight between the outsider and everyone's favourite scorpion commence.'`;
const BOUNCER_FIGHT = `From above you hear a voice..... 'Ladies and gentlemen! Today's second round of battle is between the outsider and Bouncer.'`;

/** The announcer's call to the first fight, from above. */
export const announceScorpionFight = (player: Player): Promise<boolean> => announce(player, SCORPION_FIGHT);

// --- The fights ---

/** 377's `[label,ogre_attack_justin]`: the ogre let out on Justin, then on the player. An ogre already out just fights. */
export const ogreGoesForJustin = async (player: Player): Promise<void> => {
    const standingOgre = fighterOf(player, 'ogre');
    if (standingOgre) {
        turnOn(standingOgre, player);
        return;
    }
    if ((await playCutscene(player, ogreAttacksJustin(standing(player)))) !== 'finished' || stageOf(player) !== Stage.enteredOgreFight) {
        return;
    }
    turnOn(await putUp(player, 'ogre', OGRE_AT_JUSTIN, 'WEST'), player);
};

/** 377's `[label,arena_release_scorp]`: the scorpion let out at the player. One already out just fights. */
export const letOutScorpion = async (player: Player): Promise<void> => {
    const standingScorpion = fighterOf(player, 'scorpion');
    if (standingScorpion) {
        turnOn(standingScorpion, player);
        return;
    }
    if ((await playCutscene(player, releaseScorpion(standing(player)))) !== 'finished' || stageOf(player) !== Stage.sentToJail) {
        return;
    }
    turnOn(await putUp(player, 'scorpion', outOfCage(SCORPION_CAGE), 'WEST'), player);
};

/** 377's `[label,arena_release_bouncer]`. */
export const letOutBouncer = async (player: Player): Promise<void> => {
    const standingBouncer = fighterOf(player, 'bouncer');
    if (standingBouncer) {
        turnOn(standingBouncer, player);
        return;
    }
    if ((await playCutscene(player, releaseBouncer(standing(player)))) !== 'finished' || stageOf(player) !== Stage.defeatedScorpion) {
        return;
    }
    turnOn(await putUp(player, 'bouncer', outOfCage(BOUNCER_CAGE), 'WEST'), player);
};

/** The next fight for a player sent to the cells: the scorpion, or after it Bouncer. */
export const nextFight = (player: Player): Promise<void> =>
    stageOf(player) === Stage.sentToJail ? letOutScorpion(player) : letOutBouncer(player);

/** 377's `[label,arena_enter]`: through the door into the arena, and what waits there. */
export const enterArena = async (player: Player): Promise<void> => {
    if ((await playCutscene(player, ARENA_ENTER)) !== 'finished') {
        return;
    }
    const stage = stageOf(player);
    if (stage === Stage.enteredOgreFight) {
        // The transcript has the player ask first; 377 has Jeremy's line alone
        const asked = await dialogue(
            [player, { npc: JEREMY_IN_ARENA, key: 'jeremy' }],
            [
                player => [Mood.quiz, `Jeremy, where's your father?`],
                jeremy => [Mood.shock, `Quick, help him! That beast will kill him. He's too old to fight.`],
            ],
        );
        if (asked) {
            await ogreGoesForJustin(player);
        }
    } else if (stage === Stage.sentToJail) {
        if (await announceScorpionFight(player)) {
            await letOutScorpion(player);
        }
    }
};

/** 377's `[label,free_jeremy_servil]`: the keys shown, the gate opened, Jeremy away to the arena and the player after him. */
export const freeJeremy = async (player: Player, jeremy: Npc | string): Promise<void> => {
    const talked = await dialogue(
        [player, { npc: jeremy, key: 'jeremy' }],
        [
            player => [Mood.happy, `Jeremy look, I have the keys.`],
            jeremy => [
                Mood.happy,
                `Wow! Please set me free, then we can find my dad. I overheard a guard talking. I think they've taken him to the arena.`,
            ],
            player => [Mood.neutral, `Ok, we'd better hurry.`],
        ],
    );
    if (!talked || stageOf(player) !== Stage.givenKhaliBrew) {
        return;
    }
    if ((await playCutscene(player, FREE_JEREMY)) !== 'finished' || stageOf(player) !== Stage.givenKhaliBrew) {
        return;
    }
    setStage(player, Stage.enteredOgreFight);
    await enterArena(player);
};

// --- General Khazard's set pieces ---

const GENERAL = { npc: GENERAL_KHAZARD, key: 'general' };

/** 377's `[label,general_khazard_welldone]`. */
export const wellDone: DialogueTree = [
    general => [
        SKULL,
        `Haha, well done, well done that was rather entertaining. I am the great General Khazard, and the two men you just 'saved' are my property.`,
    ],
];

/**
 * 377's `[label,general_khazard_belong_nobody]`, its conversation: "him" whatever the player, as Lost City has it (from
 * a recording) and the quest's trivia says, where the transcript writes [him/her].
 */
const belongToNobody: DialogueTree = [
    player => [Mood.angry, `They belong to nobody.`],
    general => [SKULL, `Well, I suppose we could find some arrangement for their freedom... hmm?`],
    player => [Mood.quiz, `What do you mean?`],
    general => [
        SKULL,
        `I'll let them go, but you must stay and fight for me. You'll make me double the gold if you manage to last a few fights.`,
    ],
    general => [SKULL, `Guards! Take him to the cells.`],
];

/**
 * After the ogre: the General claims the Servils, strikes his bargain and has the player taken to the cells. `opening`
 * leads in (Justin's thanks, Jeremy's, the player's demand); `others` speak in it beside the player and the General.
 */
export const sentToTheCells = async (
    player: Player,
    opening: DialogueTree,
    others: { npc: Npc | string; key: string }[] = [],
): Promise<void> => {
    const talked = await dialogue([player, GENERAL, ...others], [...opening, ...belongToNobody]);
    if (!talked || stageOf(player) !== Stage.defeatedOgre) {
        return;
    }
    if ((await playCutscene(player, TO_THE_CELLS)) === 'finished' && stageOf(player) === Stage.defeatedOgre) {
        setStage(player, Stage.sentToJail);
    }
};

/** Justin's thanks for his life: the transcript's comma when the ogre falls. */
const justinSaved: DialogueTree = [justin => [Mood.happy, `You saved my life and my son's, I am eternally in your debt brave traveller.`]];

/** 377's `[label,general_khazard_summon_bouncer]`. */
const summonBouncer = async (player: Player): Promise<void> => {
    const summoned = await dialogue(
        [player, GENERAL],
        [
            general => [
                SKULL,
                `Not bad, not bad at all. I think you need a tougher challenge. Time for my puppy. Guards! Guards! Bring on Bouncer!`,
            ],
        ],
    );
    if (summoned && (await announce(player, BOUNCER_FIGHT))) {
        await letOutBouncer(player);
    }
};

/** The General who comes for the player: their own, put up where 377 adds him unless he is already about. */
const angryGeneral = async (player: Player): Promise<Npc> =>
    fighterOf(player, 'general') ?? putUp(player, 'general', GENERAL_COMES_IN, 'SOUTH');

/** 377's `[label,general_khazard_attack]`: the Servils go free, and the General comes at the player. */
const generalAttacks: DialogueTree = [
    general => [
        SKULL,
        `You however have caused me much trouble today. You must remain here so that I may at least have the pleasure of killing you myself.`,
    ],
];

const setOnPlayer = (player: Player, general: Npc): void => {
    if (stageOf(player) === Stage.defeatedBouncer) {
        setStage(player, Stage.freedServils);
    }
    turnOn(general, player);
};

/** 377's `[label,general_khazard_bouncer_killed]`. */
const bouncerKilled = async (player: Player): Promise<void> => {
    const general = await angryGeneral(player);
    const talked = await dialogue(
        [player, { npc: general, key: 'general' }],
        [
            general => [
                SKULL,
                `Nooooo! Bouncer! How dare you? You've taken the life of my only friend. Now you'll suffer traveller, prepare to meet your maker.`,
            ],
            player => [Mood.angry, `You agreed to let the Servils go if I stayed to fight.`],
            general => [
                SKULL,
                `Indeed. I obviously underestimated you, although you still pale in comparison to the might of General Khazard.`,
            ],
            general => [SKULL, `You shall see that I am not cowardly enough to make false promises. They may go.`],
            ...generalAttacks,
        ],
    );
    if (talked) {
        setOnPlayer(player, general);
    }
};

/** 377's `[label,general_khazard_agreement]`, after Jeremy's or Justin's answer (`opening`), spoken by `servil`. */
export const generalsAgreement = async (
    player: Player,
    servil: { npc: Npc | string; key: string },
    opening: DialogueTree,
): Promise<void> => {
    const general = await angryGeneral(player);
    const talked = await dialogue(
        [player, servil, { npc: general, key: 'general' }],
        [
            ...opening,
            general => [
                SKULL,
                `The agreement was that the Servils may leave if you won a few fights, and indeed they are now free to do so.`,
            ],
            ...generalAttacks,
        ],
    );
    if (talked) {
        setOnPlayer(player, general);
    }
};

/** The General talked to after he set on the player: he (the player's own) comes on. */
export const generalComesOn = async (player: Player, clicked: Npc): Promise<void> => {
    const general = clicked.instanceId === player.personalInstance.instanceId ? clicked : await angryGeneral(player);
    general.overhead('You shall die for your insolence.');
    turnOn(general, player);
};

// --- Deaths ---

/** A creature or the General killed by the player: 377's ai_queue3 death scripts for each. */
export const npcDied = (npc: Npc, player: Player): void => {
    const stage = stageOf(player);
    if (npc.key === OGRE && stage === Stage.enteredOgreFight) {
        setStage(player, Stage.defeatedOgre);
        void sentToTheCells(player, [...justinSaved, ...wellDone], [{ npc: JUSTIN, key: 'justin' }]);
    } else if (npc.key === SCORPION && stage === Stage.sentToJail) {
        setStage(player, Stage.defeatedScorpion);
        void summonBouncer(player);
    } else if (npc.key === BOUNCER && stage === Stage.defeatedScorpion) {
        setStage(player, Stage.defeatedBouncer);
        void bouncerKilled(player);
    } else if (npc.key === GENERAL_KHAZARD && stage === Stage.freedServils && inArena(player.position)) {
        // 377's queue_defeat_general_khazard: only on the arena floor
        setStage(player, Stage.defeatedGeneral);
    }
};

// --- The arena's door from the prison: 377's [oploc1,fightarena_door2] ---

/** The arena door's open leaf (377's loc_1532). */
const ARENA_DOOR_LEAF = 1532;
/** The tiles either side of the diagonal door: the prison's and the arena's. */
const PRISON_SIDE = { x: 2607, y: 3151 };
const ARENA_SIDE = { x: 2605, y: 3153 };

/** Through the door, as 377's `open_arena_door` and its door's default have it: to its corner, the door swings, across. */
const throughArenaDoor = async (player: Player, door: LandscapeObject, from: { x: number; y: number }, to: { x: number; y: number }) => {
    player.playSound(soundIds.openDoor);
    await forceMove(player, from);
    void swingDoor(player.instance, door, ARENA_DOOR_LEAF);
    await forceMove(player, to);
};

const ATTACKED_STAGES: number[] = [Stage.freedServils, Stage.defeatedGeneral, Stage.complete, Stage.completeDefeatedGeneral];

/** 377's `[label,khazard_guard_killed_bouncer]`. */
export const guardAvengesBouncer = async (player: Player, guard: Npc, opening: DialogueTree = []): Promise<void> => {
    await dialogue([player, { npc: guard, key: 'guard' }], [...opening, guard => [Mood.angry, `You're the one who killed Bouncer.`]]);
    guard.overhead('Die traitor!');
    turnOn(guard, player);
};

export const openArenaDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const stage = stageOf(player);
    const fromThePrison = player.position.x > object.x || player.position.y < object.y;
    if (fromThePrison) {
        if (stage === Stage.enteredOgreFight || stage === Stage.defeatedOgre) {
            await throughArenaDoor(player, object, PRISON_SIDE, ARENA_SIDE);
            if (stage === Stage.defeatedOgre) {
                await sentToTheCells(player, wellDone);
            }
            return;
        }
        const guard = npcNear(player, TOWN_GUARD, 7);
        if (!guard) {
            player.sendMessage('This door appears to be locked.');
            return;
        }
        if (ATTACKED_STAGES.includes(stage)) {
            await guardAvengesBouncer(player, guard);
            return;
        }
        await dialogue(
            [player, { npc: guard, key: 'guard' }],
            [
                guard => [
                    Mood.angry,
                    `And where do you think you're going? Only General Khazard decides who fights in the arena. Get out of here.`,
                ],
            ],
        );
        return;
    }
    switch (stage) {
        case Stage.sentToJail:
        case Stage.defeatedScorpion: {
            const stopped = await dialogue(
                [player, { npc: GUARD, key: 'guard' }],
                [guard => [Mood.shifty, `It would be impolite to leave now. The General insists you stay a little longer.`]],
            );
            if (stopped) {
                const { x, y } = player.position;
                await forceMove(player, { x: x - 2, y: y + 2 });
                await nextFight(player);
            }
            return;
        }
        case Stage.defeatedOgre:
            await sentToTheCells(player, wellDone);
            return;
        case Stage.givenKhaliBrew:
        case Stage.enteredOgreFight: {
            const pleaded = await dialogue(
                [player, { npc: JEREMY, key: 'jeremy' }],
                [
                    jeremy => [Mood.sad, `Please don't go, you must help us. We'll never survive in here alone.`],
                    player => [Mood.quiz, `Where's your father Jeremy?`],
                    jeremy => [Mood.sad, `Quick, help him! That beast will kill him. He's too old to fight.`],
                ],
            );
            if (pleaded) {
                await ogreGoesForJustin(player);
            }
            return;
        }
        default:
            await throughArenaDoor(player, object, ARENA_SIDE, PRISON_SIDE);
    }
};
