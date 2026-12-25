import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { isPerforming, playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Cutscene, Tile } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import type { Direction } from '@engine/world/direction';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { inCombat } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { swingDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import {
    ARENA_ENTER,
    BOUNCER_CAGE,
    LEAD_GUARD_COMES,
    OGRE_CAGE,
    SCORPION_CAGE,
    TO_THE_CELLS,
    jeremySetFree,
    ogreAttacksJustin,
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
    LEAD_GUARD,
    OGRE,
    SCORPION,
    SKULL,
    Stage,
    TOWN_GUARD,
    inArena,
    npcNear,
    npcNearTile,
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
 * The fights are in the world everyone is in, with its own people: the ogre, the scorpion and Bouncer come out of their
 * cages, and the General who stands there fights. Another player may stand by, and be told that somebody else is fighting
 * (YouTube, Y6eWjQnV4Mo of 3 June 2007). One already taken gets a second beside it, for a while, as Lost City adds them: two
 * Bouncers and two Generals, one for each player, are on zZdJtsTwnWo of 2 January 2008 (0:39 and 3:09).
 */

/**
 * The cages, each three tiles by two from its place just inside the gate (377's inzone): a creature in it waits to be let out.
 */
const CAGES: Record<string, Tile> = { [OGRE]: OGRE_CAGE, [SCORPION]: SCORPION_CAGE, [BOUNCER]: BOUNCER_CAGE };
const inCage = (npc: Npc, { x, y }: Tile): boolean =>
    npc.position.x >= x && npc.position.x <= x + 2 && npc.position.y >= y && npc.position.y <= y + 1;

/** 377's npc_find distances: a creature from its cage, Justin, and the General. */
const CREATURE_NEAR = 14;
const JUSTIN_NEAR = 14;
const GENERAL_NEAR = 15;

/** Where a second General comes in: 377's npc_add(0_40_49_46_18, general_khazard, 500). */
const GENERAL_COMES_IN = { x: 2606, y: 3154 };
/** How long one added stays, if nobody kills it (377's npc_add, 500; the General's are Lost City's guess). */
const ADDED_FOR_TICKS = 500;

/**
 * The guard who takes the player to the cells stands before the cell when his box is long clicked away, and is gone 30 ticks after he
 * came: Oltfw1gvWjQ (17 March 2013) 7:31.1 to 7:48.8, Y6eWjQnV4Mo (3 June 2007) 2:21 to 2:39, and Lost City's npc_add.
 */
const LEAD_GUARD_STAYS_TICKS = 30;

/** 377's p_aprange(2): how near an approach-option NPC answers from, through cell bars. */
const APPROACH_RANGE = 2;

/**
 * How far they roam, those of the map and those added alike (Lost City 377's wanderrange). One left with nobody to fight cannot get
 * back into its shut cage, and without room to roam would stand before it, in the way of the next one let out.
 */
const CREATURE_ROAMS = 5;
const GENERAL_ROAMS = 1;

/** Adds somebody to the world for a while (377's npc_add): another of a kind when the one that belongs there is taken, or a guard. */
const addFor = async (
    player: Player,
    npcKey: string,
    at: Tile,
    face: Direction,
    { roams = 0, ticks = ADDED_FOR_TICKS }: { roams?: number; ticks?: number },
): Promise<Npc> => {
    const npc = await activeWorld.spawnNpc(npcKey, tile(at.x, at.y), face, roams, player.instance, { respawn: false });
    void activeWorld.ticks(ticks).then(() => {
        if (npc.exists) {
            npc.despawn();
        }
    });
    return npc;
};

/**
 * The creature a fight is with, as 377's releases find it: the one in its cage; one that is out and in no fight, which goes
 * for the player at once (null: there is nothing to let out); or, when it fights somebody else, another in its cage.
 *
 * UNVERIFIED (FAR-1): how the second one comes (here from the cage, with the scene) and that it goes after 500 ticks are Lost
 * City's, and that one busy in somebody else's scene counts as taken is ours. A film of the second one let out would settle it.
 */
const fromItsCage = async (player: Player, npcKey: string): Promise<Npc | null> => {
    const cage = CAGES[npcKey];
    const creature = npcNearTile(player, cage, npcKey, CREATURE_NEAR);
    if (creature && !isPerforming(creature)) {
        if (inCage(creature, cage)) {
            return creature;
        }
        if (!inCombat(creature)) {
            turnOn(creature, player);
            return null;
        }
    }
    return addFor(player, npcKey, cage, 'WEST', { roams: CREATURE_ROAMS });
};

/** Plays one of the quest's scenes where everybody sees it, the world's own people in their parts. */
export const playOut = async (player: Player, cutscene: Cutscene, cast: Record<string, Npc> = {}): Promise<boolean> =>
    (await playCutscene(player, cutscene, { openly: true, cast })) === 'finished';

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

/** Two spaces before what the voice says, in both: Oltfw1gvWjQ (March 2013), 8:27 and 9:33. */
const SCORPION_FIGHT = `From above you hear a voice.....  'Ladies and gentlemen! Let today's first fight between the outsider and everyone's favourite scorpion commence.'`;
const BOUNCER_FIGHT = `From above you hear a voice.....  'Ladies and gentlemen! Today's second round of battle is between the outsider and Bouncer.'`;

/** The announcer's call to the first fight, from above. */
export const announceScorpionFight = (player: Player): Promise<boolean> => announce(player, SCORPION_FIGHT);

// --- The fights ---

/**
 * 377's `[label,ogre_attack_justin]`: the ogre let out on Justin, over whom it then stands until somebody attacks it, unlike the
 * scorpion and Bouncer: both players of Y6eWjQnV4Mo wait some ten seconds beside it (0:22 and 1:24), and the one of
 * nptASzjG_Xk seven. One already out goes for the player.
 *
 * UNVERIFIED (FAR-7): that it stands there for as long as nobody fights it; no film waits longer.
 */
export const ogreGoesForJustin = async (player: Player): Promise<void> => {
    const ogre = await fromItsCage(player, OGRE);
    if (!ogre) {
        return;
    }
    const { x, y } = player.position;
    const justin = npcNearTile(player, { x, y: y + 8 }, JUSTIN, JUSTIN_NEAR);
    const cast: Record<string, Npc> = justin && !isPerforming(justin) ? { ogre, justin } : { ogre };
    const { x: ogreX, y: ogreY } = ogre.position;
    const scene = ogreAttacksJustin(standing(player), { x: ogreX, y: ogreY }, 'justin' in cast);
    if ((await playOut(player, scene, cast)) && !inCombat(ogre)) {
        ogre.haltRandomMovement();
        ogre.walkingQueue.clear();
    }
};

/** A creature let out of its cage at the player, who fights it if they are still at that fight. */
const letOut = async (
    player: Player,
    npcKey: string,
    scene: (player: Tile, creatureAt: Tile) => Cutscene,
    stage: number,
): Promise<void> => {
    const creature = await fromItsCage(player, npcKey);
    if (!creature) {
        return;
    }
    const { x, y } = creature.position;
    if ((await playOut(player, scene(standing(player), { x, y }), { creature })) && stageOf(player) === stage) {
        turnOn(creature, player);
    }
};

/** 377's `[label,arena_release_scorp]`. */
export const letOutScorpion = (player: Player): Promise<void> => letOut(player, SCORPION, releaseScorpion, Stage.sentToJail);

/** 377's `[label,arena_release_bouncer]`. */
export const letOutBouncer = (player: Player): Promise<void> => letOut(player, BOUNCER, releaseBouncer, Stage.defeatedScorpion);

/** The next fight for a player sent to the cells: the scorpion, or after it Bouncer. */
export const nextFight = (player: Player): Promise<void> =>
    stageOf(player) === Stage.sentToJail ? letOutScorpion(player) : letOutBouncer(player);

/** 377's `[label,arena_enter]`: through the door into the arena, and what waits there. */
export const enterArena = async (player: Player): Promise<void> => {
    if (!(await playOut(player, ARENA_ENTER))) {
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
export const freeJeremy = async (player: Player, jeremy: Npc): Promise<void> => {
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
    // 377 moves the stage on before the gate opens
    setStage(player, Stage.enteredOgreFight);
    const free = jeremy.exists && !isPerforming(jeremy);
    if (await playOut(player, jeremySetFree(standing(player), free), free ? { jeremy } : {})) {
        await enterArena(player);
    }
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
    general => [SKULL, `Well, I suppose we could find some arrangement for their freedom... hmmm?`],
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
    // As 377 has it, before the player is taken there
    setStage(player, Stage.sentToJail);
    const { at, face } = LEAD_GUARD_COMES;
    await playOut(player, TO_THE_CELLS, { guard: await addFor(player, LEAD_GUARD, at, face, { ticks: LEAD_GUARD_STAYS_TICKS }) });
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

/** The General who comes for the player: he who stands in the arena, or another when somebody else is fighting him. */
const angryGeneral = async (player: Player): Promise<Npc> => {
    const { x, y } = player.position;
    const general = npcNearTile(player, { x: x + 8, y }, GENERAL_KHAZARD, GENERAL_NEAR);
    return general && !inCombat(general) ? general : addFor(player, GENERAL_KHAZARD, GENERAL_COMES_IN, 'SOUTH', { roams: GENERAL_ROAMS });
};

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

/** The General talked to after he set on the player: he comes on. */
export const generalComesOn = (player: Player, general: Npc): void => {
    turnOn(general, player);
    general.overhead('You shall die for your insolence.');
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
