import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent, isFree } from './core/events';
import { Gesture, calls, gesture, isWoman, tells, vanishesSoon } from './core/manners';
import { aGift } from './core/rewards';
import { SMOKE_SOUND } from './core/smoke';
import { type Act, type Visit, bringCaller, cannotBeFought, setsUpon, talkTo, visitOf, visitorTicks, whileThere } from './core/visitors';

/**
 * Rick Turpentine, the highwayman, and Cap'n Hand, the lost pirate: each has something to give, and a crossbow for one who will not
 * listen (Jagex's article, 2 November 2006).
 *
 * Rick's four lines, the ten ticks between them, and that he shoots for 0 or 1 after the last are on film (g5k3XuXxyYQ, 5 July 2007).
 * His other words and all of Cap'n Hand's are the OSRS wiki's from before 2014; "My mistake, milord/milady, I was thinking yer to be"
 * is tip.it's (31 October 2006).
 *
 * UNVERIFIED (MR-56): how Rick takes the player's coins. That he does is Jagex's: he will "attack you whilst stealing your gold
 * pieces"; "if you have money in your inventory while you ignore him, he'll steal it all" is RuneHQ's (28 May 2006). Here his first
 * bolt that wounds takes all that is in the pack. And Cap'n Hand's ticks, which are Rick's, and what both can do, which is what the film
 * shows of Rick. A film of either would settle it.
 */
const RICK = 'rs:rick_turpentine';
const HAND = 'rs:cap_n_hand';
const EVERY_TICKS = 10;
/** How far they go after the player from where they lost their patience: as far as the dwarf. */
const LEASH = 52;

/** What one of them says when it has lost its player: who has got away, or left the world. */
const parts =
    (gotAway: string, left: string): Act =>
    ({ npc, player }) =>
        npc.say(player.hasLeft ? left : gotAway);

const loses =
    (words: Act) =>
    async (visit: Visit): Promise<void> => {
        words(visit);
        await visitorTicks(visit.npc, 3);
        visit.npc.despawn();
    };

const gives =
    (words: (player: Player) => string) =>
    (visit: Visit): Promise<void> => {
        const { npc, player } = visit;
        giveOrDrop(player, aGift());
        whileThere(vanishesSoon(visit));
        return tells(player, npc, Mood.happy, words(player));
    };

const greets =
    (words: (player: Player) => string): Act =>
    ({ npc, player }) => {
        player.playSound(SMOKE_SOUND.comes);
        gesture(npc, Gesture.bow);
        npc.say(words(player));
    };

const sir = (player: Player): string => (isWoman(player) ? 'milady' : 'milord');
const mister = (player: Player): string => `${isWoman(player) ? 'missus' : 'mister'} ${player.displayName}`;

cannotBeFought(RICK);
cannotBeFought(HAND);

const RICK_PARTS = parts('Curses! Foiled again!', 'What a dismal little spot this is!');

addRandomEvent({
    key: 'highwayman',
    general: true,
    begin: player =>
        bringCaller(player, {
            npc: RICK,
            smoke: true,
            greets: greets(who => `Good day to you, ${sir(who)} ${who.displayName}.`),
            everyTicks: EVERY_TICKS,
            reminders: [
                calls(who => `You there! ${who.displayName}! Stand and deliver!`),
                calls(who => `Your money or your life, ${who.displayName}!`),
                calls(who => `Hey ${who.displayName}! Pay up or taste my bow!`),
                calls(who => `Your rudeness is unforgivable ${who.displayName}!`),
            ],
            ignored: setsUpon({ leash: LEASH, everyTicks: EVERY_TICKS, leaves: RICK_PARTS }),
            loses: loses(RICK_PARTS),
        }),
});

const HAND_PARTS = parts('Back ta the oceans fer me, arrr!', 'Yarr! This be no place fer an honest pirate!');

addRandomEvent({
    key: 'lost pirate',
    general: true,
    begin: player =>
        bringCaller(player, {
            npc: HAND,
            smoke: true,
            greets: greets(who => `Ahoy there, ${who.displayName}!`),
            everyTicks: EVERY_TICKS,
            reminders: [
                calls(who => `Heave to, ${mister(who)}!`),
                calls(who => `That be an order, ${mister(who)}!`),
                calls(who => `Be this a mutiny, ${mister(who)}?`),
                calls(who => `I'll see yer swing from the yard arm fer this, ${mister(who)}!`),
            ],
            ignored: visit => {
                visit.npc.say('Yer lily-livered swab!');
                setsUpon({ leash: LEASH, everyTicks: EVERY_TICKS, leaves: HAND_PARTS })(visit);
            },
            loses: loses(HAND_PARTS),
        }),
});

/** The first bolt that wounds has all the coins they carry, but never those of a player who is held by a script or a window and can't act. */
const robs: combatHitActionHandler = ({ hit, source, target }) => {
    if (hit.damage <= 0 || source === null || visitOf(source as Npc)?.player !== target) {
        return;
    }
    const player = target as Player;
    if (!isFree(player)) {
        return;
    }
    const coins = player.inventory.findIndex(gameId('rs:coins'));
    if (coins !== -1) {
        player.inventory.remove(coins);
    }
};

export default {
    pluginId: 'rs:random_event_highwayman_and_pirate',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: RICK,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                toItsOwn: gives(
                    who =>
                        `Today is your lucky day, ${isWoman(who) ? 'madam' : 'sirrah'}! I am donating to the victims of crime to atone for my past actions!`,
                ),
                again: ({ npc, player }) =>
                    tells(player, npc, Mood.happy, `'Twas a pleasure to work with you ${isWoman(player) ? "ma'am" : 'sirrah'}!`),
                toOthers: (player, npc) =>
                    tells(player, npc, Mood.neutral, 'Ah-ah-ah! The pleasure of being robbed by me is not yours this day!'),
            }),
        },
        {
            type: 'npc_interaction',
            npcs: HAND,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                toItsOwn: gives(
                    who =>
                        `My mistake ${sir(who)}, I was thinking yer be some other ${isWoman(who) ? 'lass' : 'fella'}! Take this swag, and we'll be saying no more about it! Yarrr!`,
                ),
                again: ({ npc, player }) => tells(player, npc, Mood.happy, "Yarr! 'Tis a fine day to go a-pirating!"),
                toOthers: (player, npc) =>
                    tells(player, npc, Mood.angry, 'Avast, yer scurvy swab! Yer not the landlubber I be looking for, Arr!'),
            }),
        },
        { type: 'combat_hit', targets: 'player', sources: 'npc', npcs: RICK, handler: robs },
    ],
} satisfies ContentPlugin;
