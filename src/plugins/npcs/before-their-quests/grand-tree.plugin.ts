import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import type { DialogueTree, Emote } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Glough in his tree house and the men of the shipyard on Karamja, to somebody who has not begun The Grand Tree: Lost City 377's glough.rs2, foreman.rs2 and
 * shipyardworker.rs2, where a worker says one of fifteen things. OSRS's Transcript:Glough matches.
 */
const me =
    (mood: Emote, line: string): DialogueTree[number] =>
    player => [mood, line];
const him =
    (mood: Emote, line: string): DialogueTree[number] =>
    npc => [mood, line];

const WORKERS: DialogueTree[] = [
    [me(Mood.neutral, `You look busy!`), him(Mood.sad, `We need double the men to get this order out on time!`)],
    [
        him(Mood.neutral, `What do you want?`),
        me(Mood.angry, `Is that any way to talk to your new superior?`),
        him(Mood.shock, `Oh, I'm sorry, I didn't realise!`),
    ],
    [
        me(Mood.neutral, `Quite an impressive set up!`),
        him(Mood.neutral, `It needs to be. There's no other way to build a fleet of this size!`),
    ],
    [
        him(Mood.angry, `Ouch!`),
        me(Mood.confused, `What's wrong?!`),
        him(Mood.sad, `I cut my finger!`),
        him(Mood.sad, `Do you have a bandage?`),
        me(Mood.sad, `I'm afraid not.`),
        him(Mood.neutral, `That's ok, I'll use my shirt.`),
    ],
    [
        him(Mood.neutral, `Hello there. I haven't seen you before?`),
        me(Mood.happy, `I'm new!`),
        him(Mood.neutral, `Well it's hard work, but the pay is good.`),
    ],
    [me(Mood.neutral, `Looks like hard work?`), him(Mood.neutral, `I like to keep busy.`)],
    [me(Mood.happy, `Quite a few ships you're building!`), him(Mood.happy, `This is just the start! The completed fleet will be awesome!`)],
    [
        him(Mood.happy, `Hello matey!`),
        me(Mood.neutral, `How are you?`),
        him(Mood.sad, `Tired!`),
        me(Mood.neutral, `You shouldn't work so hard!`),
    ],
    [
        me(Mood.neutral, `What are you building?`),
        him(Mood.laugh, `Are you serious?`),
        me(Mood.laugh, `Of course not! You're obviously building a boat.`),
    ],
    [me(Mood.neutral, `How are you?`), him(Mood.angry, `Too busy to waste time gossiping!`), me(Mood.shock, `Touchy!`)],
    [
        him(Mood.angry, `I've had enough of this!`),
        me(Mood.shock, `What?`),
        him(Mood.angry, `Breaking my back for pennies! It's just not on!`),
    ],
    [
        him(Mood.neutral, `Hello there, are you too lazy to work as well?`),
        me(Mood.confused, `Something like that.`),
        him(Mood.happy, `I'm just sun bathing!`),
    ],
    [him(Mood.neutral, `No time to talk we've a fleet to build!`)],
    [him(Mood.neutral, `Can I help you?`), me(Mood.neutral, `I'm just looking around.`)],
    [
        me(Mood.neutral, `So where are you sailing?`),
        him(Mood.neutral, `What do you mean?`),
        me(Mood.laugh, `Don't worry, just kidding!`),
        him(Mood.neutral, `Well there's plenty of work to be done, so if you don't mind...`),
        me(Mood.neutral, `Of course. Sorry to have disturbed you.`),
    ],
];

export default {
    pluginId: 'rs:before_the_grand_tree',
    hooks: [
        plainTalk('rs:glough', [
            player => [Mood.happy, `Hello there!`],
            npc => [Mood.angry, `You shouldn't be here human!`],
            player => [Mood.sad, `What do you mean?`],
            npc => [Mood.angry, `The Gnome Stronghold is for gnomes alone!`],
            player => [Mood.angry, `Surely not!`],
            npc => [Mood.angry, `We don't need your sort round here!`],
            text => `He doesn't seem very nice!`,
        ]),
        plainTalk('rs:foreman', [text => `The foreman is too busy to talk.`]),
        plainTalk(['rs:shipyard_worker', 'rs:shipyard_worker:39', 'rs:shipyard_worker:675'], () => [
            me(Mood.neutral, `Hello.`),
            ...WORKERS[Math.floor(random() * WORKERS.length)],
        ]),
    ],
} satisfies ContentPlugin;
