import { gameId } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { Gesture, calls, losesAFriend, masterOrMistress, takesItsLeave, tells, tellsOfAnother } from './core/manners';
import { type Visit, bringCaller, talkTo, throwsAway, visitorTicks, whileThere } from './core/visitors';

/**
 * The genie: he comes in a puff of smoke with a lamp for the one he calls his master, and throws away one who will not speak to him.
 *
 * His words, the 20 ticks between them and the throw are on film (g5k3XuXxyYQ, 5 July 2007; 2RG6CUDPpr0, 24 September 2006), and so
 * is the lamp that lies on the ground when the pack is full (EN4c2hV65Qk, 9 November 2006). His gestures, how he leaves, and what
 * he says to one he has served are Lost City 377's (macro_event_genie.rs2).
 */
const GENIE = 'rs:genie';
const LAMP = 'rs:lamp';
const APPEARS = 'rs:sound/genie_appear';

const named = (player: Player): string => `${masterOrMistress(player)} ${player.displayName}`;

const givesTheLamp = (visit: Visit): Promise<void> => {
    const { npc, player } = visit;
    giveOrDrop(player, { itemId: gameId(LAMP), amount: 1 });
    whileThere(takesItsLeave(visit));
    return tells(
        player,
        npc,
        Mood.neutral,
        `Ah, so you are there ${masterOrMistress(player)}. I'm so glad you summoned me. Please take this lamp, and make your wish!`,
    );
};

addRandomEvent({
    key: 'genie',
    general: true,
    comesBack: true,
    begin: player =>
        bringCaller(player, {
            npc: GENIE,
            smoke: true,
            greets: ({ npc }) => {
                player.playSound(APPEARS);
                npc.say(`Greetings ${named(player)}!`);
            },
            everyTicks: 20,
            reminders: [
                calls(who => `Ehem... ${named(who)}?`, Gesture.wave),
                calls(who => `Are you there, ${named(who)}?`, Gesture.think),
                calls(who => `You shouldn't ignore a Genie ${named(who)}?`, Gesture.angry),
            ],
            ignored: throwsAway('No one ignores me!'),
            loses: async visit => {
                await visitorTicks(visit.npc, 3);
                await losesAFriend(visit);
            },
        }),
});

export default {
    pluginId: 'rs:random_event_genie',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: GENIE,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                toItsOwn: givesTheLamp,
                again: ({ npc, player }) => tells(player, npc, Mood.neutral, `Have a nice day, ${masterOrMistress(player)}.`),
                toOthers: (player, npc, whose) => tellsOfAnother(player, npc, whose, 'However,'),
            }),
        },
    ],
} satisfies ContentPlugin;
