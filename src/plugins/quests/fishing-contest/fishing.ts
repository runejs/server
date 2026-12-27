import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { callsToPay, takesPlace, timeIsUp } from './bonzo';
import { CARP, CATCHES_IN_ALL, SARDINE, SHRIMPS, Stage, competes, stageOf, stateOf, update } from './stages';
import { refusesHisSpot, smellsGarlic } from './stranger';

/** The four spots of the contest, and the pipe that the best of them lies by. */
export const Spot = {
    willow: 'rs:fishing_spot',
    pipes: 'rs:fishing_spot:234',
    bigDave: 'rs:fishing_spot:235',
    joshua: 'rs:fishing_spot:236',
} as const;
export const DAVE = 'rs:big_dave';
export const JOSHUA = 'rs:joshua';
const WORM = 'rs:red_vine_worm';
const BAIT = 'rs:fishing_bait';
const ROD = 'rs:fishing_rod';
export const GARLIC = 'rs:garlic';
const LEVEL = 10;

const CASTS = 622;
const CAST_SOUND = 'rs:sound/fishing_cast';
/**
 * The rod out the tick after one is there, and the catch three ticks later. UNVERIFIED (MF-195): recorded at this very spot by the pipes, but of a
 * later quest's fish (OSRS 1694 t1485 to t1489). A film of the contest would settle it.
 */
const [BEFORE_CAST, UNTIL_CATCH] = [0, 2];

/** What bites: a carp for a worm by the pipes alone; and Lost City 377's for the rest. */
const CATCHES: Record<'worm' | 'bait', Record<'pipes' | 'willow', { fish: string; line: string }>> = {
    worm: { pipes: { fish: CARP, line: 'You catch a giant carp.' }, willow: { fish: SARDINE, line: 'You catch a sardine.' } },
    bait: { pipes: { fish: SARDINE, line: 'You catch a sardine.' }, willow: { fish: SHRIMPS, line: 'You catch some shrimps.' } },
};

/** What they lack to fish here, or nothing. */
const lacks = (player: Player, bait: string): string | undefined => {
    const [hasRod, hasBait] = [player.inventory.has(ROD), player.inventory.has(bait)];
    if (hasRod && hasBait) {
        return undefined;
    }
    const wanted = !hasRod && !hasBait ? 'a fishing rod and some bait' : hasRod ? 'some bait' : 'a fishing rod';
    return `You need ${wanted} to catch these fish.`;
};

const fishes = async (player: Player, where: 'pipes' | 'willow'): Promise<void> => {
    if (player.skills.getLevel('fishing') < LEVEL) {
        await dialogue([player], [text => `You need at least 10 Fishing to lure these fish.`]);
        return;
    }
    const bait = player.inventory.has(WORM) ? WORM : BAIT;
    const missing = lacks(player, bait);
    if (missing) {
        player.sendMessage(missing);
        return;
    }
    // The last of the bait leaves its slot to the fish
    if (!player.inventory.hasSpace() && player.inventory.amount(gameId(bait)) > 1) {
        await dialogue([player], [text => `You can't carry any more fish.`]);
        return;
    }
    if (!(await waitsThere(player, BEFORE_CAST))) {
        return;
    }
    player.playAnimation(CASTS);
    player.playSound(CAST_SOUND);
    if (!(await waitsThere(player, UNTIL_CATCH)) || !player.inventory.has(bait)) {
        return;
    }
    const slot = player.inventory.findIndex(gameId(bait));
    const left = player.inventory.amountInStack(slot) - 1;
    player.inventory.set(slot, left > 0 ? { itemId: gameId(bait), amount: left } : null);
    const { fish, line } = CATCHES[bait === WORM ? 'worm' : 'bait'][where];
    player.giveItem({ itemId: gameId(fish), amount: 1 });
    player.sendMessage(line);
    player.stopAnimation();
    const caught = [...stateOf(player).caught, fish];
    update(player, { caught });
    if (caught.length >= CATCHES_IN_ALL) {
        await timeIsUp(player);
    }
};

const daves: DialogueTree = [
    fisher => [Mood.angry, `Sorry mate, this is my spot.`],
    player => [Mood.confused, `I don't like my spot. Please can I have yours?`],
    fisher => [Mood.angry, `Sorry mate. Big Dave don't like to lose!`],
];
const joshuas: DialogueTree = [
    fisher => [Mood.angry, `Hey dude! This is my spot!`],
    player => [Mood.confused, `Um... can I fish here then please?`],
    fisher => [Mood.angry, `No way man. I got a good feeling about this spot!`],
];

export const baitsSpot = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage > Stage.fishesByPipes) {
        await dialogue([player], [text => `You have already won the fishing competition!\nYou don't need to catch any more fish here.`]);
    } else if (!competes(player)) {
        await (stage === Stage.hasPass && stateOf(player).paid ? takesPlace(player) : callsToPay(player));
    } else if (npc.key === Spot.bigDave) {
        await dialogue([player, { npc: DAVE, key: 'fisher' }], daves);
    } else if (npc.key === Spot.joshua) {
        await dialogue([player, { npc: JOSHUA, key: 'fisher' }], joshuas);
    } else if (stateOf(player).caught.length >= CATCHES_IN_ALL) {
        await timeIsUp(player);
    } else {
        const where = npc.key === Spot.pipes ? 'pipes' : 'willow';
        const isTheirs = (where === 'pipes') === (stage === Stage.fishesByPipes);
        if (isTheirs) {
            await fishes(player, where);
        } else if (stage === Stage.fishesByWillow && stateOf(player).garlicInPipe) {
            // Gone before he had smelled it
            await smellsGarlic(player);
        } else {
            await refusesHisSpot(player);
        }
    }
};

const thinks = (player: Player, line: string, mood = Mood.neutral): Promise<boolean> => dialogue([player], [player => [mood, line]]);

export const searchesPipe = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await (stateOf(player).garlicInPipe
        ? thinks(player, `I shoved some garlic up here.`)
        : thinks(player, `Ewww - it's a smelly sewage pipe.`, Mood.sad));
};
export const usesOnPipe = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    if (item.itemId !== gameId(GARLIC)) {
        await thinks(player, `I really don't see the point in stuffing this up a dirty pipe!`);
        return;
    }
    if (stateOf(player).garlicInPipe) {
        await thinks(player, `I shoved some garlic up here.`);
        return;
    }
    if (player.removeFirstItem(GARLIC) === -1) {
        return;
    }
    update(player, { garlicInPipe: true });
    const seen = await dialogue([player], [item => [GARLIC, `You stash the garlic in the pipe.`]]);
    if (seen && stageOf(player) === Stage.fishesByWillow) {
        await smellsGarlic(player);
    }
};
