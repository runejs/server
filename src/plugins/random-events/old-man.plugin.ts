import { gameId } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Item } from '@engine/world/items/item';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import * as data from '../../../data/config/random-events.json';
import { addRandomEvent } from './core/events';
import { Gesture, calls, gesture, losesAFriend, takesItsLeave, tells, tellsOfAnother } from './core/manners';
import { SMOKE_SOUND } from './core/smoke';
import { type Visit, bringCaller, talkTo, throwsAway, whileThere } from './core/visitors';

/**
 * The Mysterious Old Man and his gift. He comes and goes as the genie does.
 *
 * His words are on film (gIyV77WVxhQ, 21 August 2007; HpmsgVshwxg, 23 June 2007), as is what he says to anyone else (4Nz9Pt6KNaU,
 * 24 February 2007: "However" without the comma, and "ignoring", which Lost City 377 has as "ignorning"). His gestures and how he
 * leaves are Lost City's (macro_event_mysterious_old_man.rs2).
 */
const OLD_MAN = 'rs:mysterious_old_man';

/**
 * What he gives, by the OSRS wiki's odds of 150.
 *
 * UNVERIFIED (MR-41): the odds, and that no casket is among them. tip.it (31 October 2006) has "caskets (rarely)"; no source says
 * how rarely, and Lost City gives nothing but caskets in the place of the coins, gems, talismans and halves of a key that tip.it and
 * Zybez list. A film of 2005 to 2007 with a casket given, or a count of his gifts, would settle it.
 */
const { gifts, outOf } = data.oldMansGifts;

export const giftFor = (roll: number): Item => {
    let left = roll;
    for (const gift of gifts) {
        left -= gift.weight;
        if (left < 0) {
            const amount = gift.amounts ? gift.amounts[randomBetween(0, gift.amounts.length - 1)] : 1;
            return { itemId: gameId(gift.item), amount };
        }
    }
    throw new Error(`The old man's gifts add up to less than ${roll + 1}.`);
};

const givesAGift = (visit: Visit): Promise<void> => {
    const { npc, player } = visit;
    giveOrDrop(player, giftFor(randomBetween(0, outOf - 1)));
    whileThere(takesItsLeave(visit));
    return tells(
        player,
        npc,
        Mood.neutral,
        'Ah, so you are there. I hoped you would talk to me, I get so lonely. Here, have a present! I must be going now though.',
    );
};

addRandomEvent({
    key: 'old man',
    general: true,
    comesBack: true,
    begin: player =>
        bringCaller(player, {
            npc: OLD_MAN,
            smoke: true,
            greets: ({ npc }) => {
                player.playSound(SMOKE_SOUND.comes);
                gesture(npc, Gesture.bow);
                npc.say(`Greetings ${player.displayName}!`);
            },
            everyTicks: 20,
            reminders: [
                calls(who => `ehem... Hello ${who.displayName}!`, Gesture.wave),
                calls(who => `Hello, are you there ${who.displayName}!`, Gesture.think),
                calls(who => `It's really rude to ignore someone, ${who.displayName}!`, Gesture.angry),
            ],
            ignored: throwsAway('No-one ignores me!'),
            loses: losesAFriend,
        }),
});

export default {
    pluginId: 'rs:random_event_old_man',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: OLD_MAN,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                toItsOwn: givesAGift,
                again: ({ npc, player }) => tells(player, npc, Mood.neutral, 'Goodbye.'),
                toOthers: (player, npc, whose) => tellsOfAnother(player, npc, whose, 'However'),
            }),
        },
    ],
} satisfies ContentPlugin;
