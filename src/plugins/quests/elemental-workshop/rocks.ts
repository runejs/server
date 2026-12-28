import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { standDown, turnOn } from '@plugins/combat/core/turn-on';
import { bestPickaxe } from '@plugins/skills/mining/pickaxes';

/**
 * The elemental rocks in the western cave, who get up when they are mined, and fall with their ore: elemental_earth.rs2, whose rock is a thing
 * and whose elemental comes out of the air. That a rock is somebody, and what it is called as it stands, is our cache's (4911, 4910).
 *
 * UNVERIFIED (MF-197): the ticks it takes to get up, 2009scape's, and that it goes back to its place and lies down once nobody fights it.
 */
export const ROCK = 'rs:elemental_rock';
export const ELEMENTAL = 'rs:earth_elemental:4910';
const MINING_NEEDED = 20;
/** elemental_earth_rework_...: up out of the ground. */
const RISES = 4865;
const TILL_IT_CALLS = 1;
const TILL_IT_STRIKES = 2;

/** Who is up, or on the way, and whom each player has woken last. */
const isUp = new WeakSet<Npc>();
const wokenBy = new WeakMap<Player, Npc>();

const isAlive = (npc: Npc): boolean => npc.exists && !isDying(npc);

const getsUp = async (rock: Npc, player: Player): Promise<void> => {
    rock.playAnimation(RISES);
    await activeWorld.ticks(TILL_IT_CALLS);
    if (!rock.exists) {
        return;
    }
    rock.say(`Grr... Ge'roff us!`);
    rock.changeType(ELEMENTAL);
    await activeWorld.ticks(TILL_IT_STRIKES);
    if (!isAlive(rock)) {
        return;
    }
    if (player.inWorld && !isDying(player)) {
        turnOn(rock, player);
    }
    do {
        await activeWorld.ticks(1);
    } while (isAlive(rock) && combatStateOf(rock).target);
    if (isAlive(rock)) {
        // Whoever is killed comes back as a rock; whoever is left alone is one again, where it lay
        standDown(rock, player, { as: ROCK });
        rock.teleport(rock.initialPosition.copy());
    }
};

export const minesRock = async ({ player, npc: rock }: NpcInteractionAction): Promise<void> => {
    if (player.skills.getLevel('mining') < MINING_NEEDED) {
        player.sendMessage('You need a Mining level of at least 20 to mine elemental ore.');
        return;
    }
    if (!bestPickaxe(player)) {
        await dialogue([player], [text => `You do not have a pickaxe which you have the Mining level to use.`]);
        return;
    }
    const last = wokenBy.get(player);
    // One at a time each, as in the script: a second click wakes nobody
    if (isUp.has(rock) || (last && isUp.has(last))) {
        return;
    }
    isUp.add(rock);
    wokenBy.set(player, rock);
    // The player does not wait for the end of it
    void getsUp(rock, player).finally(() => isUp.delete(rock));
};
