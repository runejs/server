import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { WISE_OLD_MAN, hasMetHim, meetsHim } from './acquaintance';
import { WHAT_TO_SAY, comesBack, favourTalk } from './errands';
import { LETTER, favourOf } from './favours';
import { type Place, looksThrough } from './junk';
import { letterHooks, readsLetter } from './letters';
import { looksAt } from './looks-at';
import { SOME_OTHER_TIME, asksSomething, farewell } from './tales';

/**
 * The Wise Old Man of Draynor Village, in the game since 6 June 2005: how he is met, and what may be asked of him. Both games' transcripts; all that is
 * known of him in October 2006 is on one page, plans/server/review/place-wise-old-man.md. What he says of his quests (Swan Song, Garden of Tranquillity,
 * Recipe for Disaster) is theirs to add, and nobody can have done every quest, for his cape.
 */
const LOOK_AT_THIS = "I've got something I'd like you to look at.";

const introduction = (player: Player): DialogueTree => [
    player => [Mood.quiz, "So you're a wise old man, huh?"],
    man => [Mood.angry, "Less of the 'old' man, if you please!"],
    man => [Mood.neutral, 'But yes, I suppose you could say that. I prefer to think of myself as a sage.'],
    player => [Mood.quiz, "So what's a sage doing here?"],
    man => [
        Mood.neutral,
        "I've spent most of my life studying this world in which we live. I've strode through the depths of the deadliest dungeons, roamed the murky jungles of Karamja, meditated on the glories of Saradomin on Entrana, and read some dusty tomes in the Library of Varrock.",
    ],
    man => [Mood.neutral, "Now I'm not as young as I used to be, I'm settling here where it's peaceful."],
    ...(questProgressOf(player, 'rs:vampire_slayer') === 'complete'
        ? []
        : [man => [Mood.sad, "It's a pity about that vampire that keeps attacking the village. At least Saradomin protects me."]]),
    player => [Mood.happy, "That's quite an exciting life you've had."],
    man => [Mood.neutral, 'Exciting? Yes, I suppose so.'],
    man => [Mood.quiz, "Now I'm here, perhaps I could offer you the benefit of my experience and wisdom?"],
    player => [Mood.happy, 'Thanks! So you can help me?'],
    man => [
        Mood.neutral,
        "Well, I imagine you've gathered up quite a lot of stuff on your travels. Things you used for quests a long time ago that you don't need now.",
    ],
    // Where Jagex's own variable changes
    execute(() => meetsHim(player)),
    man => [Mood.neutral, "If you like, I can look through your bank and see if there's anything you can chuck away."],
    man => [
        Mood.neutral,
        "Alternatively, you can bring items here and show them to me. If I see that it's something you don't need, I'll let you know. I might even be willing to buy it.",
    ],
    player => [Mood.quiz, "So you'll help me clear junk out of my bank?"],
    man => [Mood.happy, "Yes, that's right. Or I'd be happy to chat with you about the wonders of this world!"],
];

const FREE_STUFF = 'Could I have some free stuff, please?';
const WANTS_TO_HELP = 'Is there anything I can do for you?';
const REMIND_ME = 'What did you ask me to do?';
const WHAT_THEN = 'Ok, what do you want me to do?';

const asksForWork = (player: Player): [string, DialogueTree] => {
    const words = favourOf(player) ? REMIND_ME : WANTS_TO_HELP;
    return [words, [player => [Mood.quiz, words], leadTo(favourTalk)]];
};

const wantsFreeStuff = (player: Player): DialogueTree => [
    player => [Mood.happy, FREE_STUFF],
    man => [Mood.sad, 'Deary deary me...'],
    man => [Mood.neutral, "I'm not giving out free money, but I'd be happy to reward you if you'll do a little job for me."],
    options => titled(WHAT_TO_SAY, [WHAT_THEN, [player => [Mood.quiz, WHAT_THEN], leadTo(favourTalk)], SOME_OTHER_TIME, farewell(player)]),
];

const FOR_JUNK = 'Could you check my things for junk, please?';
const clearsOut = (place: Place): [string, DialogueTree] => {
    const words = `Could you check my ${place} for junk, please?`;
    return [words, [player => [Mood.quiz, words], leadTo(player => looksThrough(player, place))]];
};
const checksForJunk: [string, DialogueTree] = [
    FOR_JUNK,
    [options => titled(WHAT_TO_SAY, [...clearsOut('bank'), ...clearsOut('inventory')])],
];

const choices = (player: Player): unknown[] => [
    ...asksForWork(player),
    ...checksForJunk,
    LOOK_AT_THIS,
    [player => [Mood.neutral, LOOK_AT_THIS], man => [Mood.happy, "Jolly good. Give it to me, and I'll tell you anything I know about it."]],
    ...asksSomething,
];
const choicesOfStranger = (player: Player): unknown[] => [
    FREE_STUFF,
    wantsFreeStuff(player),
    ...asksSomething,
    ...asksForWork(player),
    ...checksForJunk,
    SOME_OTHER_TIME,
    farewell(player),
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const speaks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'man' }], tree);
    if (!(await speaks([man => [Mood.happy, `Greetings, ${player.displayName}.`]]))) {
        return;
    }
    if (!hasMetHim(player)) {
        await speaks([...introduction(player), options => titled(WHAT_TO_SAY, choicesOfStranger(player))]);
        return;
    }
    if (!(await comesBack(player, npc))) {
        await speaks([options => titled(WHAT_TO_SAY, choices(player))]);
    }
};

export default {
    pluginId: 'rs:wise_old_man',
    hooks: [
        { type: 'npc_interaction', npcs: WISE_OLD_MAN, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talk },
        { type: 'item_on_npc', npcs: WISE_OLD_MAN, walkTo: true, handler: looksAt },
        ...letterHooks,
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: gameId(LETTER), options: 'read', handler: readsLetter },
    ],
} satisfies ContentPlugin;
