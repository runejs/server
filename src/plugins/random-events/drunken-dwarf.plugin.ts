import { gameId } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { calls, tells } from './core/manners';
import { type Act, type Visit, bringCaller, cannotBeFought, setsUpon, talkTo, visitorTicks, whileThere } from './core/visitors';

/**
 * The drunken dwarf: he shares his kebab and his beer with one who talks to him, and throws stones at one who does not. He cannot be
 * fought (tip.it, 31 October 2006; Zybez, 14 August 2006), and is given up on only by going away from him.
 *
 * His words, the ten ticks between them and a stone every four, of 0 or 1, are on film (Ww-PkAr4vt4, 7 September 2007; 1FQM8YZwoWw,
 * 26 July 2006; 8wJZmDwcBKs, 13 June 2007). His levels, his gestures and how he gives up are Lost City 377's
 * (macro_event_drunken_dwarf.rs2).
 *
 * UNVERIFIED (MF-178): that he whistles as he calls, for the player he came for alone, and waves at each call. So in all 39 calls to the recorder in 562 OSRS
 * recordings (1554, 1437), and the cache has the sound by his name; Lost City has the whistle in a note, as something that changed, and asks itself which gestures
 * are right. "I hates yoo" is in no recording: its gesture is Lost City's. A film of 2006-07 with its sound would settle them.
 *
 * UNVERIFIED (MR-44): what he says to anyone else and to one he has already fed, which are the OSRS transcript's; and that his two
 * things lie on the ground when the pack is full, as the genie's lamp does on film. RuneHQ (28 May 2006) has him give nothing then.
 * A film of either would settle it.
 */
const DWARF = 'rs:drunken_dwarf';
const Gesture = { angry: 103, wave: 105 };
/** How far he goes after the player from where he lost his patience. */
const LEASH = 52;
const EVERY_TICKS = 10;
const WHISTLE = 'rs:sound/dwarf_whistle';

const whistles =
    (words: (player: Player) => string, animation: number = Gesture.wave): Act =>
    visit => {
        calls(words, animation)(visit);
        visit.player.playSound(WHISTLE);
    };

const isAlone = calls(() => 'Aww, me is all alone.');

const sharesHisMeal = ({ npc, player }: Visit): Promise<void> => {
    giveOrDrop(player, { itemId: gameId('rs:kebab'), amount: 1 });
    giveOrDrop(player, { itemId: gameId('rs:beer'), amount: 1 });
    whileThere(visitorTicks(npc, 1).then(() => npc.despawn()));
    return tells(player, npc, Mood.drunk, "I 'new it were you matey! 'Ere, have some ob the good stuff!");
};

cannotBeFought(DWARF);

addRandomEvent({
    key: 'drunken dwarf',
    general: true,
    begin: player =>
        bringCaller(player, {
            npc: DWARF,
            smoke: false,
            greets: whistles(who => `'Ello der ${who.displayName}! *hic*`),
            everyTicks: EVERY_TICKS,
            reminders: [
                whistles(who => `Aww comeon, talk to ikle me ${who.displayName}!`),
                whistles(who => `Oi, are you der ${who.displayName}!`),
                whistles(who => `Dunt ignore your mate, ${who.displayName}!`),
                whistles(who => `I hates yoo ${who.displayName}!`, Gesture.angry),
            ],
            ignored: setsUpon({ leash: LEASH, everyTicks: EVERY_TICKS, leaves: isAlone }),
            loses: async visit => {
                isAlone(visit);
                await visitorTicks(visit.npc, 3);
                visit.npc.despawn();
            },
        }),
});

export default {
    pluginId: 'rs:random_event_drunken_dwarf',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: DWARF,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                toItsOwn: sharesHisMeal,
                again: ({ npc, player }) => tells(player, npc, Mood.drunk, "'Ave a good 'un buddy!"),
                toOthers: (player, npc) => tells(player, npc, Mood.drunk, "You're not my matey!"),
            }),
        },
    ],
} satisfies ContentPlugin;
