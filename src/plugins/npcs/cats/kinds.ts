import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { followerOf, savedFollower } from '../followers/followers';

/** Six colours of cat, each a kitten, a cat and an overgrown one, in the pack and on the ground; hellcats and the rest wait for their quests. */
export type Age = 'kitten' | 'cat' | 'overgrown';
export interface Kind {
    age: Age;
    npc: string;
    item: string;
    /** What it grows into. */
    next?: string;
}

const COLOURS = 6;
const keyed = (name: string, first: number, nth: number): string => (nth === 0 ? name : `${name}:${first + nth}`);
/** The kittens' NPCs begin a number later than their name: 760 is Fluffs' own. */
const kittenNpc = (nth: number): string => `rs:kitten:${761 + nth}`;
const catNpc = (nth: number): string => keyed('rs:cat', 768, nth);
const overgrownNpc = (nth: number): string => keyed('rs:overgrown_cat', 774, nth);

export const KINDS: readonly Kind[] = Array.from({ length: COLOURS }, (_, nth): Kind[] => [
    { age: 'kitten', npc: kittenNpc(nth), item: keyed('rs:pet_kitten', 1555, nth), next: catNpc(nth) },
    { age: 'cat', npc: catNpc(nth), item: keyed('rs:pet_cat', 1561, nth), next: overgrownNpc(nth) },
    { age: 'overgrown', npc: overgrownNpc(nth), item: `rs:pet_cat:${1567 + nth}` },
]).flat();

export const CAT_NPCS = KINDS.map(({ npc }) => npc);
export const KITTENS = KINDS.filter(({ age }) => age === 'kitten');
export const kindOfNpc = (key: string | undefined): Kind | undefined => KINDS.find(({ npc }) => npc === key);
export const kindOfItem = (itemId: number): Kind | undefined => KINDS.find(({ item }) => gameId(item) === itemId);

/** The cat at their heels. */
export const catOf = (player: Player): Kind | undefined => kindOfNpc(followerOf(player)?.key ?? savedFollower(player));

/** Whether they have one of these ages, at heel, carried or in the bank. */
export const ownsCat = (player: Player, ...ages: Age[]): boolean => {
    const following = catOf(player);
    return (
        (!!following && ages.includes(following.age)) ||
        KINDS.some(({ age, item }) => ages.includes(age) && (player.inventory.has(item) || player.bank.has(item)))
    );
};
