import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { turnOn } from '@plugins/combat/core/turn-on';
import { addRandomEvent, eventOver } from './core/events';
import { guardianFor } from './core/guardians';
import { oneOf } from './core/rewards';
import { SMOKE_SOUND, puffOfSmoke } from './core/smoke';
import { type Visit, bringAttacker, isLostBy, visitorTicks } from './core/visitors';

/**
 * The Evil Chicken, "this uniquely malignant fowl" (Jagex's article, 2 November 2006), who trash-talks its player and casts at them
 * from where it stands: "a magical water attack" (Zybez, 14 August 2006). One who runs is rid of it. It comes as strong as its player,
 * by its six forms in the cache, and only that player may fight it.
 *
 * UNVERIFIED (MR-58): the six levels each form has here, its hitpoints and what it hits for are the OSRS wiki's; that it waits ten ticks
 * is too. How accurate it is, how far it casts, how often it talks, and what its spell looks like (Water Strike's) are not known from
 * anywhere; nor is that it gives as little experience as the guardians do. A film of a fight with it (JYWqeIeUlqs, 6 July 2006) would
 * settle most.
 */
const CHICKENS = [
    'rs:evil_chicken',
    'rs:evil_chicken:2464',
    'rs:evil_chicken:2465',
    'rs:evil_chicken:2466',
    'rs:evil_chicken:2467',
    'rs:evil_chicken:2468',
];
const WAITS_TICKS = 10;
const LOOKS_UP_EVERY = 5;
const TALKS_EVERY = 4;
/** It is gone after ten minutes, as every visitor. */
const STAYS_TICKS = 1000;

const LINES: ((player: Player) => string)[] = [
    who => `Begone, ${who.displayName}!`,
    who => `Flee from me, ${who.displayName}!`,
    () => 'MUAHAHAHAHAAA!',
    () => 'Bwuk',
    () => 'Bwuk bwuk bwuk',
    () => 'Bwaaaaaauk bwuk bwuk',
];

const fights = async (visit: Visit): Promise<void> => {
    const { npc, player } = visit;
    visit.over = true;
    eventOver(player);
    puffOfSmoke(npc.instance, npc.position);
    player.playSound(SMOKE_SOUND.comes);
    // It never leaves its tile
    npc.freeze(STAYS_TICKS);
    npc.face(player, false, false);
    npc.say(LINES[0](player));
    await visitorTicks(npc, WAITS_TICKS);
    turnOn(npc, player, { leash: 0 });
    for (let looked = 1; looked * LOOKS_UP_EVERY < STAYS_TICKS && !isLostBy(visit); looked++) {
        if (looked % TALKS_EVERY === 0) {
            npc.say(oneOf(LINES)(player));
        }
        await visitorTicks(npc, LOOKS_UP_EVERY);
    }
    npc.despawn();
};

addRandomEvent({
    key: 'evil chicken',
    general: true,
    begin: player => bringAttacker(player, guardianFor(player.skills.getCombatLevel(), CHICKENS), fights),
});

export default { pluginId: 'rs:random_event_evil_chicken', hooks: [] } satisfies ContentPlugin;
