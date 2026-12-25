import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { calls, heOrShe, tells, vanishesSoon } from './core/manners';
import { owns } from './core/rewards';
import { SMOKE_SOUND } from './core/smoke';
import { type Act, type Visit, bringCaller, setsUpon, talkTo, visitorTicks, whileThere } from './core/visitors';

/**
 * The Security Guard, "looking for players whose recovery questions haven't been set" (Jagex's article, 2 November 2006; since 4 July
 * that year). There are none on this server, which its welcome screen says of everybody, so nobody has them set: he gives his book and
 * his advice, and to one who has the book only the advice. The gift for those who have them set waits for a way to set them.
 *
 * One who ignores him for a minute he strikes, for no more than 2; he can be fought, with 250 hitpoints, and leaves nothing: "don't
 * bother, he's hard to kill" (tip.it, 31 October 2006).
 *
 * That his lines come 20 ticks apart, the last two of them, that he only talks to one who hits him until then and strikes some four ticks
 * after the last, and that he leaves nothing but bones: films of 26 October and 18 November 2006 (wCq7DCsgDE8, 1xp_UXvo1BE).
 *
 * UNVERIFIED (MR-57): his second and third line, his talk and his numbers, which are the OSRS wiki's; how he strikes, which is with his
 * fists.
 */
const GUARD = 'rs:security_guard';
const BOOK = 'rs:security_book';
const EVERY_TICKS = 20;
/** From his last word to his first blow. */
const STRIKES_AFTER = 4;
const LEASH = 52;

const parts: Act = ({ npc, player }) => {
    const they = heOrShe(player);
    npc.say(player.hasLeft ? 'Drat!' : `${they.charAt(0).toUpperCase()}${they.slice(1)} got away!`);
};

const advises = (visit: Visit): Promise<void> => {
    const { npc, player } = visit;
    const needsBook = !owns(player, BOOK);
    if (needsBook) {
        giveOrDrop(player, { itemId: gameId(BOOK), amount: 1 });
    }
    whileThere(vanishesSoon(visit));
    return tells(
        player,
        npc,
        Mood.neutral,
        `My records show you don't have your recovery questions set! ${
            needsBook ? 'Here, take this book and explore' : 'Explore'
        } the Stronghold of Security. Maybe you'll learn a few things and possibly get rewarded if you learn!`,
    );
};

addRandomEvent({
    key: 'security guard',
    general: true,
    begin: player =>
        bringCaller(player, {
            npc: GUARD,
            smoke: true,
            greets: ({ npc }) => {
                player.playSound(SMOKE_SOUND.comes);
                npc.say(`Stop right there ${player.displayName}!`);
            },
            everyTicks: EVERY_TICKS,
            reminders: [
                calls(who => `${who.displayName}, I'm talking to you!`),
                calls(who => `Are you there ${who.displayName}?!`),
                calls(who => `Don't ignore me, ${who.displayName}!`),
            ],
            ignored: visit => {
                visit.npc.say(`Right, that does it ${visit.player.displayName}!`);
                whileThere(
                    visitorTicks(visit.npc, STRIKES_AFTER).then(() => {
                        // Not one who has talked to him after all
                        if (!visit.done) {
                            setsUpon({ leash: LEASH, everyTicks: 10, leaves: parts })(visit);
                        }
                    }),
                );
            },
            loses: async visit => {
                parts(visit);
                await visitorTicks(visit.npc, 3);
                visit.npc.despawn();
            },
        }),
});

export default {
    pluginId: 'rs:random_event_security_guard',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: GUARD,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                toItsOwn: advises,
                again: ({ npc, player }) => tells(player, npc, Mood.neutral, 'Explore the Stronghold of Security.'),
                toOthers: (player, npc) => tells(player, npc, Mood.angry, "I'm not talking to you!"),
            }),
        },
    ],
} satisfies ContentPlugin;
