import { gameId } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent, eventOver } from './core/events';
import { calls, tells } from './core/manners';
import { type Visit, bringCaller, cannotBeFought, talkTo, untilItLosesThem, visitorTicks, whileThere } from './core/visitors';

/**
 * The drunken dwarf: he shares his kebab and his beer with one who talks to him, and throws stones at one who does not. He cannot be
 * fought (tip.it, 31 October 2006; Zybez, 14 August 2006), and is given up on only by going away from him.
 *
 * His words, the ten ticks between them and a stone every four, of 0 or 1, are on film (Ww-PkAr4vt4, 7 September 2007; 1FQM8YZwoWw,
 * 26 July 2006; 8wJZmDwcBKs, 13 June 2007). His levels, his gestures and how he gives up are Lost City 377's
 * (macro_event_drunken_dwarf.rs2). Lost City has him whistle as he speaks only in a note, as something that changed: he is silent.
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

const isAlone = async ({ npc }: Visit): Promise<void> => {
    npc.say('Aww, me is all alone.');
    await visitorTicks(npc, 3);
    npc.despawn();
};

const throwsStones = (visit: Visit): void => {
    const { npc, player } = visit;
    visit.over = true;
    eventOver(player);
    npc.interaction.cancel();
    turnOn(npc, player, { leash: LEASH });
    whileThere(
        untilItLosesThem(visit, EVERY_TICKS).then(async () => {
            visit.done = true;
            await isAlone(visit);
        }),
    );
};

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
            greets: calls(who => `'Ello der ${who.displayName}! *hic*`, Gesture.wave),
            everyTicks: EVERY_TICKS,
            reminders: [
                calls(who => `Aww comeon, talk to ikle me ${who.displayName}!`, Gesture.angry),
                calls(who => `Oi, are you der ${who.displayName}!`, Gesture.wave),
                calls(who => `Dunt ignore your mate, ${who.displayName}!`),
                calls(who => `I hates yoo ${who.displayName}!`, Gesture.angry),
            ],
            ignored: throwsStones,
            loses: isAlone,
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
