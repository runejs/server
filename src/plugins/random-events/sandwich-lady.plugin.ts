import type { ButtonAction } from '@engine/action/pipe/button.action';
import { setDarkness } from '@engine/interface/fade';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent, eventOver } from './core/events';
import { calls, isWoman, tells, vanishesSoon } from './core/manners';
import { oneOf, single } from './core/rewards';
import { SMOKE_SOUND } from './core/smoke';
import { throwFar } from './core/thrown';
import { type Act, type Visit, bringCaller, hasItsAnswer, talkTo, visitorTicks, whileThere } from './core/visitors';

/**
 * The Sandwich Lady: "She'll tell you what kind of snack to take from her tray; make sure you don't take the wrong item, or she'll get
 * very angry indeed" (Jagex's article, 2 November 2006). One who takes the wrong one, or does not listen, has her baguette, and wakes up
 * far away (Zybez, 14 August 2006).
 *
 * The tray and its seven snacks are the cache's window. Its "Key" came on 28 November 2006, and is not in ours.
 *
 * That her lines come 12 ticks apart, the last three of them, and that the view goes dark before the player wakes elsewhere are on film
 * (AbhLjr7Rink, 17 January 2007). She reaches the player through a wall there.
 *
 * UNVERIFIED (MR-59): her other words after "Sandwiches, ...!", which are the OSRS wiki's from before 2014; and that the blow costs
 * nothing but the journey.
 */
const LADY = 'rs:sandwich_lady';
const TRAY = 297;
const EVERY_TICKS = 12;

/** What lies on the tray, by the window's part. */
export const SNACKS = new Map([
    [1, { item: 'rs:baguette', called: 'baguette' }],
    [2, { item: 'rs:triangle_sandwich', called: 'triangle sandwich' }],
    [3, { item: 'rs:square_sandwich', called: 'square sandwich' }],
    [4, { item: 'rs:roll', called: 'roll' }],
    [5, { item: 'rs:meat_pie:0', called: 'meat pie' }],
    [6, { item: 'rs:kebab', called: 'kebab' }],
    [7, { item: 'rs:chocolate_bar', called: 'chocolate bar' }],
]);

const Seq = { SWINGS: 3045, KNOCKED_OUT: 2304 };
const LIES_TICKS = 3;
/** All goes dark so soon after her last word. */
const DARK_AFTER = 2;

/** Her baguette, and the player out cold. */
const knocksOut: Act = visit => {
    const { npc, player } = visit;
    visit.over = true;
    visit.done = true;
    npc.interaction.cancel();
    whileThere(visitorTicks(npc, LIES_TICKS + 4).then(() => npc.despawn()));
    void throwFar(player, {
        begins: () => {
            npc.playAnimation(Seq.SWINGS);
            player.playAnimation(Seq.KNOCKED_OUT);
            whileThere(visitorTicks(npc, DARK_AFTER).then(() => setDarkness(player, 4)));
        },
        ticks: LIES_TICKS,
        smoke: false,
        lands: () => {
            player.stopAnimation();
            player.sendMessage('You wake up some time later in a strange place ...');
        },
    }).finally(() => {
        setDarkness(player, 0);
        eventOver(player);
    });
};

/** The snack she has told each player to take. */
const told = new WeakMap<Visit, number>();
const trays = new WeakMap<Player, Visit>();

const offers = async (visit: Visit): Promise<void> => {
    const { npc, player } = visit;
    if (visit.asking) {
        return;
    }
    visit.asking = true;
    // The same one, for one who has shut the tray
    const part = told.get(visit) ?? oneOf([...SNACKS.keys()]);
    told.set(visit, part);
    await tells(player, npc, Mood.happy, `You look hungry to me. I tell you what - have a ${SNACKS.get(part)!.called} on me.`);
    if (visit.over) {
        return;
    }
    trays.set(player, visit);
    player.interfaceState.openWidget(TRAY, { slot: 'screen' });
    await player.interfaceState.widgetClosed('screen');
    // Shut without a choice, she goes on asking
    visit.asking = false;
};

const takes = ({ player, buttonId }: ButtonAction): void => {
    const visit = trays.get(player);
    const snack = SNACKS.get(buttonId);
    if (!visit || visit.over || !snack || !player.interfaceState.widgetOpen('screen', TRAY)) {
        return;
    }
    trays.delete(player);
    const { npc } = visit;
    if (told.get(visit) !== buttonId) {
        visit.over = true;
        player.interfaceState.closeAllSlots();
        void tells(player, npc, Mood.angry, "Hey, I didn't say you could have that!!!");
        // She waits for no answer to that
        whileThere(
            visitorTicks(npc, 3).then(() => {
                player.interfaceState.closeAllSlots();
                knocksOut(visit);
            }),
        );
        return;
    }
    hasItsAnswer(visit);
    player.interfaceState.closeAllSlots();
    giveOrDrop(player, single(snack.item));
    whileThere(vanishesSoon(visit));
    void tells(player, npc, Mood.happy, 'Hope that fills you up!!');
};

addRandomEvent({
    key: 'sandwich lady',
    general: true,
    begin: player =>
        bringCaller(player, {
            npc: LADY,
            smoke: true,
            greets: ({ npc }) => {
                player.playSound(SMOKE_SOUND.comes);
                npc.say(`Sandwiches, ${player.displayName}!`);
            },
            everyTicks: EVERY_TICKS,
            reminders: [
                calls(who => `All types of sandwiches, ${who.displayName}.`),
                calls(who => `Did you hear me, ${who.displayName}?`),
                calls(who => `Come on ${who.displayName}, I made these specially!!`),
                calls(() => 'You think I made these just for fun?!!?'),
                calls(who => `You'd better start showing some manners, young ${isWoman(who) ? 'lady' : 'man'}!!`),
                calls(() => "Well, I've never been so insulted!!"),
            ],
            ignored: visit => {
                visit.npc.say("Let's see how you like this!");
                knocksOut(visit);
            },
            loses: vanishesSoon,
        }),
});

export default {
    pluginId: 'rs:random_event_sandwich_lady',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: LADY,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                asks: true,
                toItsOwn: offers,
                again: () => undefined,
                toOthers: player => {
                    player.sendMessage("The sandwich lady doesn't seem interested in selling you any refreshments.");
                },
            }),
        },
        { type: 'button', widgetId: TRAY, buttonIds: [...SNACKS.keys()], handler: takes },
        {
            type: 'widget_interaction',
            widgetIds: TRAY,
            childIds: [...SNACKS.keys()],
            handler: ({ player, childId }) => takes({ player, widgetId: TRAY, buttonId: childId }),
        },
    ],
} satisfies ContentPlugin;
