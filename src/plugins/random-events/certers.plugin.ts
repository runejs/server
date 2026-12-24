import type { ButtonAction } from '@engine/action/pipe/button.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { toNote } from '@engine/world/items/item';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent, eventOver } from './core/events';
import { Gesture, calls, gesture, losesAFriend, takesItsLeave, tells, tellsOfAnother } from './core/manners';
import { aGift, oneOf } from './core/rewards';
import { SMOKE_SOUND } from './core/smoke';
import { throwFar } from './core/thrown';
import { type Visit, bringCaller, hasItsAnswer, talkTo, throwsAway, visitorTicks, whileThere } from './core/visitors';

/**
 * Niles, Miles and Giles, who once took ore for certificates: one of them asks what a turning thing is, of three. Who answers right has
 * a gift. Who answers wrong or not at all is thrown far away, and what they carry becomes banknotes ("they'll try to convert items from
 * your inventory into banknotes", Jagex's article, 2 November 2006; the throw since some time that year, by the OSRS wiki).
 *
 * The window and the ten things are the cache's; what they are called, the wave, that the window comes without a word before it, and
 * what is said after a right answer are recorded in OSRS (90, 1141, 1723, 1764 and 1858), as are the ten ticks to the first reminder.
 *
 * UNVERIFIED (MR-60): the other lines, which are the OSRS wiki's from before 2014; and which things become notes: here everything that
 * can. Nothing is lost by it but the use of them until a bank. A film of one who fails would settle it.
 */
const CERTERS = ['rs:niles', 'rs:miles', 'rs:giles'];
const WINDOW = 184;
const ANSWERS = [1, 2, 3];
const LETTERS = [8, 9, 10];
const PICTURE = 7;
/** How fast the thing turns about each axis: up to this, in whole steps. */
const TURNS = 5;
const EVERY_TICKS = 10;

/** The ten things, by their models (obj_macro_quiz_food1 and on). */
export const THINGS = [
    { model: 8829, called: 'A fish.' },
    { model: 8836, called: 'A sword.' },
    { model: 8828, called: 'An axe.' },
    { model: 8837, called: 'A spade.' },
    { model: 8835, called: 'A pair of shears.' },
    { model: 8834, called: 'A ring.' },
];

const answers = new WeakMap<Player, { visit: Visit; right: number }>();

const asks = async (visit: Visit): Promise<void> => {
    const { player } = visit;
    if (visit.asking) {
        return;
    }
    visit.asking = true;
    const three = [...THINGS]
        .map(thing => ({ thing, order: random() }))
        .sort((a, b) => a.order - b.order)
        .slice(0, ANSWERS.length)
        .map(({ thing }) => thing);
    const right = Math.floor(random() * three.length);
    player.interfaceState.openWidget(WINDOW, { slot: 'screen' });
    const { outgoingPackets: client } = player;
    three.forEach(({ called }, place) => client.updateWidgetString(WINDOW, ANSWERS[place], called));
    client.updateWidgetModel1(WINDOW, PICTURE, three[right].model);
    client.turnWidgetModel(WINDOW, PICTURE, Math.floor(random() * TURNS), 1 + Math.floor(random() * TURNS));
    answers.set(player, { visit, right });
    await player.interfaceState.widgetClosed('screen');
    // Shut without an answer, he goes on asking
    visit.asking = false;
};

/** Everything carried that can be is a banknote now. */
export const notesAll = (player: Player): void => {
    const carried = player.inventory.items.filter((item): item is Item => item !== null);
    player.inventory.clear(false);
    for (const item of carried) {
        const note = item.data ? -1 : toNote(item.itemId);
        // There is room: it takes no more slots than it did
        player.inventory.add(note === -1 ? item : { itemId: note, amount: item.amount }, false);
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
};

const FAILED = { ticks: 1, smoke: true, lands: notesAll };

const answered = ({ player, buttonId }: ButtonAction): void => {
    const question = answers.get(player);
    const answer = LETTERS.indexOf(buttonId);
    if (!question || question.visit.over || answer === -1 || !player.interfaceState.widgetOpen('screen', WINDOW)) {
        return;
    }
    answers.delete(player);
    const { visit, right } = question;
    const { npc } = visit;
    if (answer === right) {
        hasItsAnswer(visit);
        player.interfaceState.closeAllSlots();
        giveOrDrop(player, aGift());
        whileThere(takesItsLeave(visit));
        void tells(player, npc, Mood.happy, 'Thank you, I hope you like your present. I must be leaving now though.');
        return;
    }
    visit.over = true;
    visit.done = true;
    player.interfaceState.closeAllSlots();
    void tells(player, npc, Mood.sad, "Sorry, that's just not the right answer!");
    whileThere(
        visitorTicks(npc, 3).then(() => {
            player.interfaceState.closeAllSlots();
            throwsAway(undefined, FAILED)(visit);
        }),
    );
};

addRandomEvent({
    key: 'certers',
    general: true,
    begin: player =>
        bringCaller(player, {
            npc: oneOf(CERTERS),
            smoke: true,
            greets: ({ npc }) => {
                player.playSound(SMOKE_SOUND.comes);
                gesture(npc, Gesture.wave);
                npc.say(`Greetings ${player.displayName}, I need your help.`);
            },
            everyTicks: EVERY_TICKS,
            reminders: [
                calls(who => `ehem... Hello ${who.displayName}, please talk to me!`, Gesture.wave),
                calls(who => `Hello, are you there ${who.displayName}?`, Gesture.think),
                calls(who => `It's really rude to ignore someone, ${who.displayName}!`, Gesture.angry),
            ],
            ignored: throwsAway('No-one ignores me!', FAILED),
            loses: losesAFriend,
        }),
});

export default {
    pluginId: 'rs:random_event_certers',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: CERTERS,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo({
                asks: true,
                toItsOwn: asks,
                again: ({ npc, player }) => tells(player, npc, Mood.happy, 'I must be leaving now.'),
                toOthers: (player, npc, whose) => tellsOfAnother(player, npc, whose, 'However,'),
            }),
        },
        { type: 'button', widgetId: WINDOW, buttonIds: LETTERS, handler: answered },
        {
            type: 'widget_interaction',
            widgetIds: WINDOW,
            childIds: LETTERS,
            handler: ({ player, childId }) => answered({ player, widgetId: WINDOW, buttonId: childId }),
        },
    ],
} satisfies ContentPlugin;
