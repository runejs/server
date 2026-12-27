import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { becomes, followerOf, letFollow, partWith } from '../followers/followers';
import { type Kind, catOf } from './kinds';

/**
 * A cat's life, in turns of 150 ticks, for as long as it is out of the pack ("No cat ages in your inventory or in the bank": Jagex's Pet Guide,
 * article 2580, 2 November 2006). It meows with each turn; a kitten grows hungry and wants attention, and runs away for good when it gets
 * neither; it is grown after 120 turns, and overgrown after 200 more. Lost City 377's pet.rs2; the turn, the hunger and the growing up are
 * recorded to the tick (OSRS 3219: hungry at 2,401 ticks, 300 later and 300 later; 3216). The clock stands while a box or window is open, so
 * there too.
 *
 * UNVERIFIED (GC-14): how soon it is lonely. The OSRS wiki has 17 turns for a new kitten and Lost City 5 and 5 more, as here; recorded are 17
 * and 15, and then 3 and 3 (3219). A film or recording of a kitten left alone would settle it.
 */
const TURN = 150;
const HUNGER = { wants: 16, really: 18, leaves: 20 };
const LONELY = { wants: 40, really: 45, leaves: 50 };
/** Where the lonely clock stands for a new kitten, and is put to by a stroke, by another at once, and by a ball of wool. */
export const ATTENTION = { isNew: 23, stroked: 28, strokedAgain: 23, played: 6 };
const GROWN = 120;
const OVERGROWN = 320;

export interface Life {
    growth: number;
    hunger: number;
    lonely: number;
    /** Rats it has caught. */
    rats: number;
}
const LIFE = 'cat';
const born = (): Life => ({ growth: 0, hunger: 0, lonely: ATTENTION.isNew, rats: 0 });
/** One life for each player: they may have one kitten or one grown cat (2580), and what an overgrown one has behind it is told no more. */
export const lifeOf = (player: Player): Life => (player.savedMetadata[LIFE] ??= born()) as Life;
export const beginsAnew = (player: Player): void => {
    player.savedMetadata[LIFE] = born();
};

const PAW = 2663;

/** What the player says of it comes so long after its cry, recorded alike each time (OSRS 3219: twice of its hunger, three times of its being lonely). */
const SAID_AFTER = { hungry: 2, lonely: 3 };
const says = (npc: Npc, words: string, movement?: number): void => {
    npc.say(words);
    if (movement !== undefined) {
        npc.playAnimation(movement);
    }
};

const isBusy = (player: Player): boolean => player.lock.locked || player.interfaceState.hasModalOpen();

const thinks = async (player: Player, about: keyof typeof SAID_AFTER, mood: string, words: string): Promise<void> => {
    await activeWorld.ticks(SAID_AFTER[about]);
    if (!player.hasLeft && catOf(player) && !isBusy(player)) {
        await dialogue([player], [player => [mood, words]]);
    }
};

/** It is gone for good. */
export const isLost = (player: Player): void => {
    partWith(player);
    beginsAnew(player);
};
/** The hungry one cries, and is gone as the line comes. */
const runsOffForFood = async (player: Player, npc: Npc): Promise<void> => {
    npc.say('Meow!');
    await activeWorld.ticks(SAID_AFTER.hungry);
    if (!player.hasLeft && followerOf(player)) {
        player.sendMessage('Your kitten has run away to look for food.');
        isLost(player);
    }
};
/**
 * The lonely one goes without a cry, in the tick of the line (OSRS 3219, t21803). What the player says after it there, "Oh no, the kitten has run off!" and "It
 * must have been feeling lonely.", is left out: Lost City 377 has neither (GC-14).
 */
const runsOffLonely = (player: Player): void => {
    player.sendMessage('Your kitten got lonely and ran off.');
    isLost(player);
};

const growsUp = async (player: Player, npc: Npc, { next }: Kind, cry: string, line: string): Promise<void> => {
    becomes(player, next!);
    says(npc, cry, PAW);
    await activeWorld.ticks(1);
    if (!player.hasLeft && !isBusy(player)) {
        await dialogue([player], [text => line]);
    }
};

/** One turn of its life. */
export const turnPasses = async (player: Player, npc: Npc, kind: Kind): Promise<void> => {
    const life = lifeOf(player);
    if (kind.age === 'overgrown') {
        npc.say('Meow!');
        return;
    }
    life.growth++;
    if (kind.age === 'cat') {
        if (life.growth >= OVERGROWN) {
            // UNVERIFIED (GC-18): the cry, which is Lost City's. A recording of a cat growing overgrown would settle it
            await growsUp(
                player,
                npc,
                kind,
                'Meeeooowww!',
                'Your cat has grown into a mighty feline, but it will no longer be able to chase vermin.',
            );
            return;
        }
        npc.say('Meow!');
        return;
    }
    if (life.growth >= GROWN) {
        await growsUp(player, npc, kind, 'Meeeooow!', 'Your kitten has grown into a healthy cat that can hunt for itself.');
        return;
    }
    life.hunger++;
    life.lonely++;
    if (life.hunger >= HUNGER.leaves) {
        await runsOffForFood(player, npc);
    } else if (life.lonely >= LONELY.leaves) {
        runsOffLonely(player);
    } else if (life.hunger === HUNGER.really) {
        says(npc, 'Meeeoooow!', PAW);
        await thinks(player, 'hungry', Mood.sad, "I think it's really hungry!");
    } else if (life.hunger === HUNGER.wants) {
        says(npc, 'Miaow!');
        await thinks(player, 'hungry', Mood.sad, "I think it's hungry!");
    } else if (life.lonely === LONELY.really) {
        says(npc, 'Meeeeeeoow...', PAW);
        await thinks(player, 'lonely', Mood.neutral, "I think it's feeling lonely.");
    } else if (life.lonely === LONELY.wants) {
        says(npc, 'Purr...');
        await thinks(player, 'lonely', Mood.neutral, 'I think it wants some attention.');
    } else {
        npc.say('Meow!');
    }
};

const living = new WeakMap<Player, symbol>();
/** For as long as it is out with them. */
const lives = async (player: Player): Promise<void> => {
    const one = Symbol('cat');
    living.set(player, one);
    let left = TURN;
    for (;;) {
        await activeWorld.ticks(1);
        const npc = followerOf(player);
        const kind = catOf(player);
        if (living.get(player) !== one || player.hasLeft || !npc || !kind) {
            return;
        }
        if (!isBusy(player) && --left <= 0) {
            left = TURN;
            await turnPasses(player, npc, kind);
        }
    }
};

/** It is let out beside its player, or is there again as they come back into the world. */
export const comesOut = async (player: Player, npcKey: string, cry: string): Promise<Npc | undefined> => {
    const npc = await letFollow(player, npcKey);
    if (npc) {
        npc.say(cry);
        void lives(player);
    }
    return npc;
};
