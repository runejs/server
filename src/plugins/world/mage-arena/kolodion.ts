import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import type { World } from '@engine/world/world';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { ArenaStage, arenaStageOf, inMageArena, setArenaStage } from './state';

/**
 * Kolodion's duel, from 2004scape's `kolodion.rs2` and `kolodion_fight.rs2`, timed and drawn as a live OSRS recording
 * has it (research/MAGE-ARENA.md) where the 435 cache holds what it shows. He sends the player into the arena and
 * meets them there in five forms in turn: a man, an ogre, a giant spider, a ghost and a demon. Each form beaten
 * becomes the next; the player may leave and come back to the form they reached. Beating the demon sends the player
 * back to the cave, where Kolodion congratulates them.
 */

interface Form {
    key: string;
    // The form's name in the game's lines ("You must currently fight Kolodion in his ogre form.")
    name: string;
    // How it leaves when beaten (the killing hit +1)
    exit: number;
    // How it appears: its animation, and the graphic on it or, for `onTile`, on the tile it stands on
    appear?: { animation?: number; graphic: number; height: number; delay: number; onTile?: boolean };
    // Whether the next form takes its place as a new NPC, rather than this one changing into it
    replacedByNew?: boolean;
    // What it says as it starts to fight, after the first
    line: string;
}

/**
 * The forms by the stage at which they are fought. The recording's spider sequences (5322-5324) are a later model's;
 * the 435 spider takes 2004scape's (147-149).
 */
export const FORMS: Record<number, Form> = {
    [ArenaStage.Started]: { key: 'rs:kolodion_human', name: 'human', exit: 714, line: 'You must prove yourself... now!' },
    [ArenaStage.Ogre]: {
        key: 'rs:kolodion_ogre',
        name: 'ogre',
        exit: 133,
        appear: { animation: 134, graphic: 188, height: 124, delay: 34 },
        replacedByNew: true,
        line: "This is only the beginning; you can't beat me!",
    },
    [ArenaStage.Arachnid]: {
        key: 'rs:kolodion_spider',
        name: 'arachnid',
        exit: 148,
        appear: { animation: 149, graphic: 190, height: 16, delay: 35 },
        line: 'Foolish mortal; I am unstoppable.',
    },
    [ArenaStage.Ethereal]: {
        key: 'rs:kolodion_ethereal',
        name: 'ethereal',
        exit: 714,
        appear: { animation: 715, graphic: 188, height: 124, delay: 10, onTile: true },
        replacedByNew: true,
        line: 'Now you feel it... The dark energy.',
    },
    [ArenaStage.Demon]: {
        key: 'rs:kolodion_demon',
        name: 'demon',
        exit: 69,
        appear: { animation: 4681, graphic: 191, height: 16, delay: 0 },
        line: 'Aaaaaaaarrgghhhh! The power!',
    },
};

const RETURN_LINE = 'Let us continue with our battle';
export const ARENA_START = new Position(3105, 3934, 0);
// Where the duel's Kolodion appears: beside the player, as he stood beside them in the cave
const FORM_SPAWN = new Position(3106, 3934, 0);
// Back in the cave after the duel (2004scape's mage_arena_finish_coord)
export const CAVE_RETURN = new Position(2540, 4716, 0);

const TELEPORT_ANIMATION = 714;
const TELEPORT_GRAPHIC = 111;
const TELEPORT_SOUND = 200;
const SMOKE = 188;
const SMOKE_SOUND = 1930;

/** The stage a form is fought at, from its key; undefined for anything else. */
export const formStageOf = (npc: Npc): ArenaStage | undefined => {
    const entry = Object.entries(FORMS).find(([, form]) => form.key === npc.key);
    return entry ? (Number(entry[0]) as ArenaStage) : undefined;
};

/** Each player's Kolodion in the arena, while there is one. */
const duels = new Map<Player, Npc>();

const playerHeld = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.delayManager.applyDelay(ticks);
        return true;
    } catch {
        return false;
    }
};

const endDuel = (player: Player): void => {
    const npc = duels.get(player);
    duels.delete(player);
    if (npc && !isDying(npc)) {
        npc.despawn();
    }
};

const sendsWithTeleport = (player: Player, delay: number): void => {
    player.playAnimation({ id: TELEPORT_ANIMATION, delay });
    player.playGraphics({ id: TELEPORT_GRAPHIC, height: 92, delay });
    player.playSound(TELEPORT_SOUND);
};

const appear = (npc: Npc, form: Form): void => {
    if (!form.appear) {
        return;
    }
    if (form.appear.animation !== undefined) {
        npc.playAnimation(form.appear.animation);
    }
    if (form.appear.onTile) {
        npc.instance.playGraphic(npc.position, form.appear.graphic, form.appear.height, form.appear.delay);
    } else {
        npc.playGraphics({ id: form.appear.graphic, height: form.appear.height, delay: form.appear.delay });
    }
};

/** What he appears with is broken off two ticks on, and he speaks and strikes from the next (OSRS 3344, his four forms, t3837 to t3867). */
const IS_UP_AFTER = 2;
const STRIKES_AFTER = 1;

/** It has to be ended, and in a tick of its own: the client leaves it for no cast, which counts for less, and would show none until it is over. */
const standsUp = async (npc: Npc): Promise<void> => {
    await schedule(IS_UP_AFTER);
    npc.stopAnimation();
    await schedule(STRIKES_AFTER);
};

const fight = (npc: Npc, player: Player): void => {
    npc.face(player, false, false, false);
    turnOn(npc, player, { leash: 20 });
};

/**
 * Kolodion in the cave sends the player into the arena, where the form their stage has reached meets them.
 */
export const startDuel = async (player: Player, kolodion: Npc): Promise<void> => {
    player.interfaceState.closeAllSlots();
    kolodion.face(player, false);
    kolodion.playAnimation({ id: 811, delay: 30 });
    sendsWithTeleport(player, 60);
    if (!(await playerHeld(player, 4))) {
        return;
    }
    endDuel(player);
    player.teleport(ARENA_START);
    player.stopAnimation();

    const stage = arenaStageOf(player);
    const form = FORMS[stage];
    if (!form) {
        return;
    }
    await schedule(3);
    player.instance.playGraphic(FORM_SPAWN, SMOKE, 124, 40);
    player.playSound(SMOKE_SOUND);
    await schedule(2);
    const npc = await activeWorld.spawnNpc(form.key, FORM_SPAWN.clone(), 'WEST', 0, player.instance, { respawn: false });
    duels.set(player, npc);
    if (stage === ArenaStage.Started) {
        await schedule(2);
    } else {
        appear(npc, form);
        await standsUp(npc);
    }
    if (duels.get(player) !== npc) {
        return;
    }
    npc.say(stage === ArenaStage.Started ? form.line : RETURN_LINE);
    fight(npc, player);
};

/**
 * A form beaten by the player whose duel it is: it leaves, and the next takes its place, or, the demon beaten, the
 * player is sent back to the cave.
 */
export const formBeaten = async (npc: Npc, player: Player): Promise<void> => {
    const stage = formStageOf(npc)!;
    const form = FORMS[stage];
    for (const actor of [npc, player]) {
        const state = combatStateOf(actor);
        if (state.target === npc || state.target === player) {
            state.target = null;
        }
    }
    npc.walkingQueue.clear();

    if (stage === ArenaStage.Demon) {
        await duelWon(npc, player);
        return;
    }

    setArenaStage(player, stage + 1);
    await schedule(1);
    npc.playAnimation({ id: form.exit, delay: 30 });
    await schedule(3);

    const next = FORMS[stage + 1];
    let current = npc;
    if (form.replacedByNew) {
        const at = npc.position.clone();
        npc.despawn();
        current = await activeWorld.spawnNpc(next.key, at, 'WEST', 0, player.instance, { respawn: false });
    } else {
        npc.changeType(next.key);
        combatStateOf(npc).maxHitpoints = npc.skills.hitpoints.level;
    }
    duels.set(player, current);
    appear(current, next);
    await standsUp(current);
    if (duels.get(player) !== current) {
        return;
    }
    current.say(next.line);
    fight(current, player);
};

/**
 * The demon falls: Kolodion leaves in a puff of smoke and the player is sent back to the cave a worthy battle mage.
 */
const duelWon = async (npc: Npc, player: Player): Promise<void> => {
    // The duel is won as the player reaches the cave, not as the demon falls (2004scape's moment), so the battle
    // mages, who set upon those who have beaten Kolodion, do not catch the player in the ticks before they go
    await schedule(1);
    npc.playAnimation({ id: FORMS[ArenaStage.Demon].exit, delay: 30 });
    npc.instance.playGraphic(npc.position, SMOKE, 124, 90);
    await schedule(1);
    sendsWithTeleport(player, 0);
    await schedule(2);
    duels.delete(player);
    npc.despawn();
    await schedule(2);
    player.teleport(CAVE_RETURN);
    player.stopAnimation();
    setArenaStage(player, ArenaStage.Complete);
    await welcomeBack(player);
};

let welcomeBack: (player: Player) => Promise<void> = async () => undefined;

/** What the cave's Kolodion says to a player back from beating him: the dialogue plugin's. */
export const onDuelWon = (handler: (player: Player) => Promise<void>): void => {
    welcomeBack = handler;
};

/** The player's Kolodion in the arena, if there is one. */
export const duelOf = (player: Player): Npc | undefined => duels.get(player);

const followed = new WeakSet<World>();

/**
 * Ends a duel whose player has gone: logged out, dead, or out of the arena. Their Kolodion goes, and comes back as
 * the same form when they next ask for the duel.
 */
export const followDuels = (world: World): void => {
    if (followed.has(world)) {
        return;
    }
    followed.add(world);
    world.tickComplete.subscribe(() => {
        for (const [player, npc] of duels) {
            const online = world.findPlayer(player.username) === player;
            if (!online || isDying(player) || !inMageArena(player.position) || (!isDying(npc) && npc.instance !== player.instance)) {
                endDuel(player);
            }
        }
    });
};
