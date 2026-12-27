import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { arriveDelayFor } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { CATTLEPROD, FEED, FLOCKS, type Flock, Sheep, Stage, isDone, setSheep, stageOf, stateOfSheep, wearsSuit } from './stages';

/** The sick-looking sheep, prodded home and poisoned: Lost City 377's diseased_sheep.rs2. */
const flockOf = (npc: Npc): Flock | undefined => FLOCKS.find(({ sheep }) => sheep === npc.key);

interface Area {
    from: readonly [number, number];
    to: readonly [number, number];
}
const isIn = ({ position: { x, y } }: Npc, { from, to }: Area): boolean => x >= from[0] && x <= to[0] && y >= from[1] && y <= to[1];
/** Inside the fence, and before its gate: sheepherder_area.dbrow. */
const PEN: Area = { from: [2595, 3351], to: [2609, 3364] };
const BEFORE_GATE: Area = { from: [2592, 3360], to: [2594, 3363] };

const PRODS = 799;
/** UNVERIFIED (MF-194): Lost City has the prod silent. It is the cache's own by its name, for nothing else there is. */
const PROD_SOUND = 'rs:sound/cattleprod';
/** sheep_death. UNVERIFIED (MF-194): the cache's own by its name; Lost City names none for these sheep. */
const FALLS = 253;

/** Those a script has: in the air over the gate, or eating their last. */
const taken = new WeakSet<Npc>();

/**
 * Evenly between them, and heard about its tile with the word: 345 waits and 377 cries of 379, of all four kinds, with the quest or without it (OSRS 358,
 * 3131 and seven more). Lost City has 10 to 29, in silence.
 */
const CRIES_AFTER = [20, 39] as const;
/** 765, not what a farm's sheep are heard with. */
const CRY = 'rs:sound/sheepcall1';
/** Cries now and then for as long as it is in the world, and goes its own way again after a prod: its timer in Lost City. */
export const cries = async ({ npc }: { npc: Npc }): Promise<void> => {
    while (npc.exists) {
        try {
            await npc.tickQueue.requestTicks({ ticks: randomBetween(...CRIES_AFTER), pausable: true });
        } catch {
            return;
        }
        if (!taken.has(npc)) {
            npc.say('Baa');
            npc.playSound(CRY);
            npc.resumeWandering();
        }
    }
};

/** ^lootdrop_duration / 2. */
const BONES_LIE = standsFor(100);
const PEN_STAYS = 150;
const LEAPS_TO = new Position(2595, 3361, 0);
/** p_delay(2), of the leap and of the fall. */
const LEAP = 2;
const LIES = 2;

/** Its place in the pen, or one beside it while another's sheep has that: of two on one tile the client draws only the first. */
const placeInPen = (instance: WorldInstance, { pen: [x, y] }: Flock): Position =>
    [0, 1, 2, 3].map(aside => new Position(x + aside, y, 0)).find(at => instance.occupancy.flags(at.x, at.y, at.level) === 0) ??
    new Position(x, y, 0);

/** Puts one of its kind into the pen, to stand there for a while: npc_add(…, 150). */
const standsInPen = async (instance: WorldInstance, flock: Flock): Promise<void> => {
    const npc = await activeWorld.spawnNpc(flock.sheep, placeInPen(instance, flock), 'SOUTH', 0, instance, { respawn: false });
    await activeWorld.ticks(PEN_STAYS);
    // One that is eating is taken by whoever feeds it
    if (npc.exists && !taken.has(npc)) {
        npc.despawn();
    }
};

const leapsIn = async (player: Player, npc: Npc, flock: Flock): Promise<void> => {
    const { instance } = player;
    taken.add(npc);
    npc.teleport(LEAPS_TO.copy());
    const [x, y] = flock.pen;
    npc.pathfinding.walkTo(new Position(x, y, 0), {});
    // Over it goes, whether they stay to see it or not; the flock has it back as it has any that is gone
    void activeWorld.ticks(LEAP + 1).then(() => {
        npc.kill();
        return standsInPen(instance, flock);
    });
    if (await waitsThere(player, LEAP)) {
        setSheep(player, flock, Sheep.penned);
        player.sendMessage('The sheep obligingly jumps over the gate and into the enclosure.');
    }
};

/** One tile straight away from the player: ~coord_direction. */
const awayFrom = (player: Player, { position: { x, y, level } }: Npc): Position => {
    const [dx, dy] = [x - player.position.x, y - player.position.y];
    return Math.abs(dy) > Math.abs(dx) ? new Position(x, y + (dy > 0 ? 1 : -1), level) : new Position(x + (dx > 0 ? 1 : -1), y, level);
};
const shies = (npc: Npc, to: Position): void => {
    npc.haltRandomMovement();
    npc.walkingQueue.clear();
    const step = npc.pathfinding.naiveStep(npc.position, to);
    if (step) {
        npc.walkingQueue.valid = true;
        npc.walkingQueue.add(step.x, step.y);
    }
};

const NEEDS_TOOL: DialogueTree = [player => [Mood.neutral, `I'll need to wield an appropriate tool.`]];
/** What they say to themselves who are not fit to prod a sheep, or nothing. */
const unfit = (player: Player): DialogueTree | undefined => {
    if (!wearsSuit(player)) {
        return [player => [Mood.neutral, `The sheep looks extremely unwell. I don't want to touch it without a full protective suit.`]];
    }
    if (player.isItemEquipped(CATTLEPROD)) {
        return undefined;
    }
    return player.getEquippedItem('main_hand')
        ? [player => [Mood.neutral, `I don't want to attack the sheep. I need to make it move!`], ...NEEDS_TOOL]
        : [player => [Mood.angry, `I'm not prodding a sickly-looking sheep with my hands!`], ...NEEDS_TOOL];
};
/** Why there is no more to prod about this one, or nothing. */
const needless = (player: Player, npc: Npc, flock: Flock): string | undefined => {
    if (isIn(npc, PEN)) {
        return `The sheep is already in the enclosure.\nYou don't need to prod it.`;
    }
    if (player.inventory.has(flock.bones)) {
        return `You've already got bones from a sheep like this.\nYou don't need to fetch another one now.`;
    }
    if (stateOfSheep(player, flock) === Sheep.burnt) {
        return `You have already disposed of this sheep;\nthere's no need to prod it again.`;
    }
    return undefined;
};

export const prods = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const flock = flockOf(npc);
    await arriveDelayFor(player)();
    if (!flock || !npc.exists || taken.has(npc)) {
        return;
    }
    if (stageOf(player) === Stage.notStarted) {
        player.sendMessage("The sheep looks extremely ill and you haven't any reason to interfere with it.");
        return;
    }
    if (isDone(player)) {
        await dialogue([player], [text => `There's no need for you to do that.\nYou've already completed the Sheep Herder quest.`]);
        return;
    }
    const unready = unfit(player);
    if (unready) {
        await dialogue([player], unready);
        return;
    }
    const reason = needless(player, npc, flock);
    if (reason) {
        await dialogue([player], [text => reason]);
        return;
    }
    player.playAnimation(PRODS);
    player.playSound(PROD_SOUND);
    npc.say('BAAAAA!');
    if (isIn(npc, BEFORE_GATE)) {
        await leapsIn(player, npc, flock);
    } else {
        // UNVERIFIED (MF-194): one tile, Lost City's after a guide of 27 August 2005; Old School has four
        shies(npc, awayFrom(player, npc));
    }
};

const eats = async (player: Player, npc: Npc, flock: Flock): Promise<void> => {
    if (stateOfSheep(player, flock) === Sheep.burnt || player.inventory.has(flock.bones)) {
        // UNVERIFIED (MF-194): Lost City made this line up, by its own word, after RuneScape Classic
        await dialogue([player], [player => [Mood.neutral, `I've already disposed of this sheep like this. I should find another.`]]);
        return;
    }
    setSheep(player, flock, Sheep.fed);
    const read = await dialogue(
        [player],
        [
            text =>
                `You feed some poisoned sheep-food to the sheep.\nIt happily eats it.\nYou watch as the sheep collapses dead onto the floor.`,
        ],
    );
    // Somebody else's by now, or gone out of the pen again
    if (!read || !npc.exists || taken.has(npc)) {
        return;
    }
    taken.add(npc);
    npc.walkingQueue.clear();
    npc.haltRandomMovement();
    const stillThere = await waitsThere(player, 0);
    npc.playAnimation(FALLS);
    if (stillThere) {
        void waitsThere(player, LIES);
    }
    // It falls and leaves its bones, whether they stay to see it or not
    await activeWorld.ticks(LIES + 1);
    const { instance, position } = npc;
    npc.despawn();
    instance.spawnWorldItem({ itemId: gameId(flock.bones), amount: 1 }, position.copy(), {
        owner: stillThere ? player : undefined,
        expires: BONES_LIE,
    });
};
export const usesOnSheep = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    const flock = flockOf(npc);
    const key = findItem(item.itemId)?.key;
    if (key === CATTLEPROD) {
        await dialogue([player], [player => [Mood.neutral, `I think I'd do better to equip the cattleprod before I prod the sheep.`]]);
    } else if (key === FEED && flock) {
        if (isIn(npc, PEN)) {
            await eats(player, npc, flock);
        } else {
            await dialogue(
                [player],
                [
                    player => [
                        Mood.neutral,
                        `I don't think I should kill the sheep outside the enclosure. The councillor was worried that it might spread the disease.`,
                    ],
                ],
            );
        }
    }
};
