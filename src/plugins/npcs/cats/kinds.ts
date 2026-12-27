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

/** Of each colour in turn: the NPC and the item. */
const KITTEN: [npc: string, item: string][] = [
    ['rs:kitten:761', 'rs:pet_kitten'],
    ['rs:kitten:762', 'rs:pet_kitten:1556'],
    ['rs:kitten:763', 'rs:pet_kitten:1557'],
    ['rs:kitten:764', 'rs:pet_kitten:1558'],
    ['rs:kitten:765', 'rs:pet_kitten:1559'],
    ['rs:kitten:766', 'rs:pet_kitten:1560'],
];
const CAT: [npc: string, item: string][] = [
    ['rs:cat', 'rs:pet_cat'],
    ['rs:cat:769', 'rs:pet_cat:1562'],
    ['rs:cat:770', 'rs:pet_cat:1563'],
    ['rs:cat:771', 'rs:pet_cat:1564'],
    ['rs:cat:772', 'rs:pet_cat:1565'],
    ['rs:cat:773', 'rs:pet_cat:1566'],
];
const OVERGROWN: [npc: string, item: string][] = [
    ['rs:overgrown_cat', 'rs:pet_cat:1567'],
    ['rs:overgrown_cat:775', 'rs:pet_cat:1568'],
    ['rs:overgrown_cat:776', 'rs:pet_cat:1569'],
    ['rs:overgrown_cat:777', 'rs:pet_cat:1570'],
    ['rs:overgrown_cat:778', 'rs:pet_cat:1571'],
    ['rs:overgrown_cat:779', 'rs:pet_cat:1572'],
];

export const KINDS: readonly Kind[] = [
    ...KITTEN.map(([npc, item], colour): Kind => ({ age: 'kitten', npc, item, next: CAT[colour][0] })),
    ...CAT.map(([npc, item], colour): Kind => ({ age: 'cat', npc, item, next: OVERGROWN[colour][0] })),
    ...OVERGROWN.map(([npc, item]): Kind => ({ age: 'overgrown', npc, item })),
];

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
