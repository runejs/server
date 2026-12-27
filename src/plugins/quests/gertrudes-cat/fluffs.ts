import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction, npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { itemName } from '@engine/action/unhandled';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { setDropRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { FLUFFS_KITTEN, QUEST_ID, Stage, carries, isDone, owns, reach, stageOf } from './stages';

/**
 * Fluffs, upstairs in the lumber yard, who will not come home without her kitten, and the crate it is in: quest_fluffs.rs2; Old School's
 * transcript has the same cries and boxes. Outside the quest she scratches all the same.
 *
 * UNVERIFIED (MF-87): how much the scratch hurts is Lost City's, from two guides of 2005 it names; the ticks between the steps are its guesses.
 * A film of 2005 to 2007 would settle them.
 */
export const FLUFFS = 'rs:gertrude_s_cat';
export const MEWING_CRATE = 'rs:crate';
const LOST_KITTEN = 'rs:kitten';

const Seq = { REACHES_DOWN: 827, SCRATCHES: 315 };
const SCRATCH = 3;
/**
 * UNVERIFIED (GC-37): that her scratch is heard, and as this, a grown cat's attack by Jagex's name for it. Nobody recorded hers; a kitten's blow with the
 * same movement has the kittens' own, 48 times of 48 (OSRS 3213). A film with sound would settle it.
 */
const SCRATCHES = 'rs:sound/cat_attack';

const MILK = 'rs:bucket_of_milk';
const BUCKET = 'rs:bucket';
const SARDINE = 'rs:seasoned_sardine';
/** What she turns up her nose at, raw or cooked. */
const FISH = ['shrimp', 'anchovies', 'sardine', 'trout', 'salmon'].flatMap(fish => [`rs:${fish}`, `rs:raw_${fish}`]);

/** Where the kitten may be. Five of them are Lost City's and recorded alike; the sixth stands here as it does in OSRS's recordings. */
export const CRATES: readonly (readonly [number, number])[] = [
    [3305, 3500],
    [3310, 3499],
    [3307, 3507],
    [3303, 3506],
    [3298, 3514],
    [3315, 3515],
];
/** The head of the ladder, which they run for. */
const LADDER = { x: 3310, y: 3509 };

const box = (player: Player, line: string): Promise<boolean> => dialogue([player], [text => line]);
const returned = (player: Player): Promise<boolean> =>
    dialogue([player], [player => [Mood.neutral, "Oh, it looks like Fluffs has returned. I'd better leave her alone."]] as DialogueTree);
const isHome = (player: Player): boolean => isDone(player) || stageOf(player) === Stage.rescued;

/** She hisses and scratches whoever reaches for her. False if the player left meanwhile. */
const scratched = async ({ player, npc }: NpcInteractionAction): Promise<boolean> => {
    npc.face(player.position);
    player.playAnimation(Seq.REACHES_DOWN);
    try {
        await player.delayManager.scriptDelay(1);
        npc.say('Hisss!');
        npc.playAnimation(Seq.SCRATCHES);
        npc.playSound(SCRATCHES);
        await player.delayManager.scriptDelay(0);
        dealDamage(player, { damage: SCRATCH, atOnce: true });
        player.forceChat('Ouch!');
        await player.delayManager.scriptDelay(3);
    } catch {
        return false;
    }
    return true;
};

const WANTS: Record<number, string[]> = {
    [Stage.paidBoy]: ['Maybe the cat is thirsty?'],
    [Stage.gaveMilk]: ['Maybe the cat is hungry?'],
    [Stage.gaveSardine]: ['The cat seems afraid to leave.', 'In the distance you can hear kittens mewing...'],
};
export const pickUpFluffs: npcInteractionActionHandler = async action => {
    const { player } = action;
    if (isHome(player)) {
        await returned(player);
        return;
    }
    if (await scratched(action)) {
        for (const line of WANTS[stageOf(player)] ?? []) {
            if (!(await box(player, line))) {
                return;
            }
        }
    }
};
export const strokeFluffs: npcInteractionActionHandler = async action => {
    if (await scratched(action)) {
        await box(action.player, 'Perhaps the cat wants something?');
    }
};
/** She has nothing to say but this (Old School's transcript; Lost City has no talk of hers). */
export const talkToFluffs: npcInteractionActionHandler = ({ npc }) => npc.say('Miaoww');

const eats = async (player: Player, npc: Npc, food: string, next: number, leaves?: string): Promise<void> => {
    player.playAnimation(Seq.REACHES_DOWN);
    await player.delayManager.scriptDelay(0);
    if (player.removeFirstItem(gameId(food)) === -1) {
        return;
    }
    if (leaves) {
        player.giveItem(leaves);
    }
    npc.say('Mew!');
    reach(player, next);
    if (next === Stage.gaveSardine) {
        player.getQuest(QUEST_ID).metadata.crate = randomBetween(0, CRATES.length - 1);
    }
};

const RUNS_WITHIN = 16;
/** As near to it as can be got: a ladder stands on the one tile, and a crate on the other. */
const runsFor = (npc: Npc, { x, y }: { x: number; y: number }): void => {
    npc.interaction.cancel();
    npc.pathfinding.walkToReach(() => false, RUNS_WITHIN, { x, y, width: 1, length: 1 });
};

/** Her kitten beside her again, both purr, and run for the ladder. */
const goesHome = async (player: Player, fluffs: Npc): Promise<void> => {
    if (player.removeFirstItem(gameId(FLUFFS_KITTEN)) === -1) {
        return;
    }
    // Hers from here on: whoever leaves now has brought it back
    reach(player, Stage.rescued);
    player.playAnimation(Seq.REACHES_DOWN);
    fluffs.haltRandomMovement();
    const kitten = await activeWorld.spawnNpc(LOST_KITTEN, player.position.clone(), 'SOUTH', 0, player.instance, { respawn: false });
    await activeWorld.ticks(2);
    fluffs.say('Purr...');
    await activeWorld.ticks(1);
    kitten.say('Purr...');
    await activeWorld.ticks(2);
    runsFor(kitten, LADDER);
    await activeWorld.ticks(1);
    runsFor(fluffs, LADDER);
    await activeWorld.ticks(5);
    kitten.despawn();
    // Gone for a while, and here again for the next who looks for her
    fluffs.kill();
    if (!player.hasLeft) {
        await box(player, 'Fluffs has run off home with her offspring.');
    }
};

/** Whom she is being given her kitten by, one at a time. */
const reunited = new WeakSet<Npc>();

export const givenToFluffs: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    if (isHome(player)) {
        await returned(player);
        return;
    }
    const stage = stageOf(player);
    const key = findItem(item.itemId)?.key;
    if (key === MILK) {
        if (stage === Stage.paidBoy) {
            await eats(player, npc, MILK, Stage.gaveMilk, BUCKET);
        } else {
            player.sendMessage("The cat doesn't seem to be thirsty.");
        }
    } else if (key === SARDINE) {
        if (stage === Stage.gaveMilk) {
            await eats(player, npc, SARDINE, Stage.gaveSardine);
        } else {
            player.sendMessage("The cat doesn't seem to be hungry.");
        }
    } else if (key === FLUFFS_KITTEN && stage === Stage.gaveSardine && !reunited.has(npc)) {
        reunited.add(npc);
        try {
            await goesHome(player, npc);
        } finally {
            reunited.delete(npc);
        }
    } else if (key && FISH.includes(key)) {
        player.playAnimation(Seq.REACHES_DOWN);
        await player.delayManager.scriptDelay(0);
        npc.say('Hiss!');
        await player.delayManager.scriptDelay(3);
        await box(player, `The cat doesn't want that ${itemName(item.itemId).toLowerCase()}. It seems to be a very fussy cat!`);
    } else {
        player.sendMessage('Nothing interesting happens.');
    }
};

const SEARCH_TAKES = 4;
export const searchMewingCrate: npcInteractionActionHandler = async ({ player, npc }) => {
    player.sendMessage('You search the crate.');
    await player.delayManager.scriptDelay(SEARCH_TAKES);
    const { crate } = player.getQuest(QUEST_ID).metadata as { crate?: number };
    const [x, y] = CRATES[crate ?? -1] ?? [];
    const isHere = npc.position.x === x && npc.position.y === y;
    if (!isHere || stageOf(player) !== Stage.gaveSardine || owns(player, FLUFFS_KITTEN)) {
        player.sendMessage('You find nothing.');
        return;
    }
    if (!player.inventory.hasSpace()) {
        // UNVERIFIED (GC-6): Lost City asks for no room and says nothing of it. A film of a full pack would settle it
        await box(player, "You find a kitten, but you don't have enough inventory space to take it.");
        return;
    }
    player.giveItem(FLUFFS_KITTEN);
    await box(player, 'You find a kitten!');
};

/** The other crates and the barrels in the yard. */
export const searchEmpty =
    (what: 'crate' | 'barrel'): objectInteractionActionHandler =>
    async ({ player }) => {
        player.sendMessage(`You search the ${what}.`);
        await player.delayManager.scriptDelay(SEARCH_TAKES);
        player.sendMessage('You find nothing.');
        await player.delayManager.scriptDelay(SEARCH_TAKES);
        player.sendMessage('You can hear kittens mewing close by...');
    };

const MEW = { every: [25, 49], sound: 'rs:sound/kittens_mew', radius: 10 } as const;
/**
 * The crates mew, each by itself, once every 25 to 49 ticks and the first time no sooner, whether anybody has anything to look for there or not:
 * 738 of them in 38 recordings (OSRS 3225 has 468 gaps, none shorter), each seen and heard in the same tick.
 */
export const mews = async (crate: Npc): Promise<void> => {
    try {
        while (crate.exists) {
            await crate.tickQueue.requestTicks({ ticks: randomBetween(...MEW.every), pausable: true });
            crate.say('Mew!');
            activeWorld.playLocationSound(crate.position, crate.instance.instanceId, MEW.sound, 1, MEW.radius, MEW.radius);
        }
    } catch {
        // The crate left the world
    }
};

/** Set down, her kitten runs back to its crate. */
const runsBack = async (player: Player): Promise<void> => {
    const kitten = await activeWorld.spawnNpc(LOST_KITTEN, player.position.clone(), 'SOUTH', 0, player.instance, { respawn: false });
    await activeWorld.ticks(1);
    player.sendMessage('You place the kitten on the floor.');
    await activeWorld.ticks(1);
    kitten.say('Mew!');
    await activeWorld.ticks(1);
    const [x, y] = CRATES[(player.getQuest(QUEST_ID).metadata as { crate?: number }).crate ?? 0];
    runsFor(kitten, { x, y });
    await activeWorld.ticks(5);
    kitten.despawn();
    if (!player.hasLeft) {
        await box(player, 'The kitten has run off!');
    }
};
setDropRule('fluffs-kitten', (player, item, slot) => {
    if (item.itemId !== gameId(FLUFFS_KITTEN)) {
        return false;
    }
    player.inventory.remove(slot);
    void runsBack(player);
    return true;
});

export const seasons = (player: Player): void => {
    if (!carries(player, 'rs:doogle_leaves') || !carries(player, 'rs:raw_sardine')) {
        return;
    }
    player.removeFirstItem(gameId('rs:doogle_leaves'));
    player.removeFirstItem(gameId('rs:raw_sardine'));
    player.giveItem(SARDINE);
    void box(player, 'You rub the doogle leaves over the sardine.');
};
