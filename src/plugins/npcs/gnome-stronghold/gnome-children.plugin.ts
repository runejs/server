import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Gnome Stronghold's children: green with a hat (159), blue (160) and green (161). Each says hello and gets one of
 * thirteen conversations at random, from the OSRS wiki's Transcript:Gnome child (rev 15082429), which Lost City 377's
 * gnomes.rs2 (289's) matches but in these: the hatted child's "Nice weather" talk, which the script lists but its
 * random pick (1-12 of 13) never reaches; and the praying blue child, who says no "Maybe." after. The blue child's worm: the
 * item box shows the worm (943, never obtainable) and the player gets a king worm, as gnomes.rs2 and 2009scape have
 * it and the OSRS wiki's Worm page says (research NS-41). The moods, and the boxes the transcript only describes, are
 * the script's.
 */
type MoodId = (typeof Mood)[keyof typeof Mood];
const npc = (mood: MoodId, text: string) => child => [mood, text];
const me = (mood: MoodId, text: string) => player => [mood, text];
const box = (said: string) => text => said;

const WITH_HAT: DialogueTree[] = [
    [
        npc(Mood.neutral, `I have a riddle for you.`),
        me(Mood.neutral, `OK.`),
        npc(
            Mood.neutral,
            `A tree which is planted on Monday and doubles in size each day is fully grown on the following Sunday. On what day is it half grown?`,
        ),
        me(Mood.neutral, `Erm... I'm not sure.`),
        npc(Mood.neutral, `Saturday. You big folk really aren't the quickest!`),
    ],
    [
        npc(Mood.neutral, `To be or not to be.`),
        me(Mood.neutral, `Hey I know that. Where's it from?`),
        npc(Mood.neutral, `Existentialism for insects.`),
    ],
    [npc(Mood.happy, `My mum says: A friendly look, a kindly smile one good act, and life's worthwhile!`), me(Mood.happy, `Sweet.`)],
    [npc(Mood.neutral, `I wrote a few children's books.`), me(Mood.bored, `Really.`), npc(Mood.neutral, `Yep... but not on purpose!`)],
    [npc(Mood.neutral, `The human mind is a tremendous thing.`)],
    [npc(Mood.angry, `Bla bla bla!`), me(Mood.neutral, `What?`), npc(Mood.angry, `Bla bla bla!`), box(`Rude little gnome!`)],
    [
        npc(Mood.neutral, `Real generosity is doing something nice for someone who will never find it out.`),
        me(Mood.happy, `Thanks for the quote.`),
    ],
    [npc(Mood.neutral, `Nice weather we're having today.`), npc(Mood.neutral, `But then it doesn't tend to rain much around here.`)],
    [
        npc(Mood.laugh, `Hardy, ha ha! Hee, hee hee!`),
        me(Mood.confused, `Are you OK?`),
        npc(Mood.happy, `I'm a little tree gnome. That is me!`),
        me(Mood.bored, `I've heard better.`),
    ],
    [
        npc(Mood.neutral, `I have a riddle for you.`),
        me(Mood.neutral, `OK.`),
        npc(
            Mood.neutral,
            `I am the beginning of eternity and the end of time and space. I am the beginning of every end and the end of every place. What am I?`,
        ),
        me(Mood.confused, `Err...?`),
        me(Mood.angry, `Erm...not sure...annoying.`),
        npc(Mood.laugh, `I'm 'e'! Hee hee! Do you get it?`),
    ],
    [npc(Mood.neutral, `I worship Guthix, the god of balance.`), npc(Mood.neutral, `He really does have exceptional co-ordination.`)],
    [
        me(Mood.neutral, `Hello, are you alright?`),
        npc(Mood.sad, `Not really, I just saw a man with a wooden leg.`),
        me(Mood.neutral, `So?!`),
        npc(Mood.shock, `He had a real foot!`),
    ],
    [
        me(Mood.neutral, `What are you doing?`),
        npc(Mood.neutral, `I'm making wine out of raisins.`),
        me(Mood.neutral, `Why?`),
        npc(Mood.neutral, `So I don't have to wait for it to age.`),
        npc(Mood.laugh, `Hee hee!`),
    ],
];

const BLUE = (player: Player): DialogueTree[] => [
    [npc(Mood.happy, `She loves me!`), me(Mood.bored, `Really.`), npc(Mood.happy, `She does I tell you. She really loves me!`)],
    [
        npc(Mood.sad, `Hello.`),
        me(Mood.neutral, `Are you alright?`),
        npc(Mood.sad, `I just want something to happen!`),
        me(Mood.neutral, `Like what?`),
        npc(Mood.sad, `Something, anything, I don't know what!`),
    ],
    [npc(Mood.neutral, `A little inaccuracy sometimes saves tons of explanation!`), me(Mood.neutral, `True.`)],
    [
        npc(Mood.neutral, `Hello. Why are you so tall?`),
        me(Mood.neutral, `Um... I've always been this height.`),
        npc(Mood.neutral, `Maybe you should eat more worms.`),
    ],
    [
        npc(Mood.neutral, `Low.`),
        me(Mood.confused, `What?`),
        npc(Mood.neutral, `When?`),
        me(Mood.angry, `Cheeky!`),
        npc(Mood.laugh, `Hee hee!`),
    ],
    [
        box(`The gnome is praying.`),
        npc(Mood.neutral, `Guthix's angels fly so high as to be beyond our sight but they are always looking down upon us.`),
    ],
    [
        npc(Mood.happy, `Hello, would you like a worm?`),
        me(Mood.confused, `Erm... OK.`),
        item => ['rs:worm', `The gnome gives you a worm`],
        execute(() => giveOrDrop(player, { itemId: gameId('rs:king_worm'), amount: 1 })),
        me(Mood.happy, `Thanks.`),
        npc(Mood.neutral, `In the gnome village those who are needy receive what they need, and those who are able give what they can.`),
    ],
    [
        npc(Mood.neutral, `Dimensionality is a function of consciousness.`),
        me(Mood.laugh, `What?`),
        npc(Mood.neutral, `That's all you need to know.`),
    ],
    [
        npc(Mood.neutral, `I've been thinking.`),
        me(Mood.neutral, `OK.`),
        npc(Mood.neutral, `Surely, if you're scared to die...`),
        npc(Mood.neutral, `...you're not living, right?`),
        me(Mood.neutral, `Maybe!`),
    ],
    [
        me(Mood.neutral, `How are you?`),
        npc(Mood.shifty, `A warning traveller! The new world will rise from the underground!`),
        me(Mood.confused, `What do you mean, underground?`),
        npc(Mood.shifty, `Just a warning!`),
    ],
    [
        npc(
            Mood.neutral,
            `Some advice traveller. We can walk, run, row or fly but never lose sight of the reason for the journey or miss the chance to see a rainbow on the way.`,
        ),
        me(Mood.happy, `I like that.`),
    ],
    [
        me(Mood.happy, `You look happy.`),
        npc(Mood.happy, `I'm always at peace with myself.`),
        me(Mood.neutral, `How do you manage that?`),
        npc(Mood.neutral, `I know, therefore I am.`),
    ],
    [
        box(`The gnome appears to be singing.`),
        npc(Mood.happy, `Oh baby, oh my sweet.`),
        me(Mood.neutral, `Are you talking to me?`),
        npc(Mood.neutral, `No, I'm just singing.`),
        npc(Mood.happy, `I'm gonna sweep you off your feet.`),
    ],
];

const GREEN = (player: Player): DialogueTree[] => [
    [
        npc(Mood.angry, `Hey big ${player.appearance.gender === 0 ? 'man' : 'woman'}, watch where you're standing.`),
        npc(Mood.laugh, `I wouldn't want to make a mess of your shoes.`),
    ],
    [npc(Mood.neutral, `Have you seen our big tree?`), me(Mood.happy, `Yes I have!`), npc(Mood.happy, `It's not small!`)],
    [
        npc(Mood.neutral, `Have you seen our big tree?`),
        me(Mood.happy, `Yes I have!`),
        npc(Mood.neutral, `It's very grand.`),
        npc(Mood.laugh, `Hee hee!`),
    ],
    [
        npc(Mood.neutral, `You are the contained centre of an O.`),
        me(Mood.confused, `Pardon?`),
        npc(Mood.neutral, `While me, I'm much more. I am the pyramidic containment of an A.`),
        me(Mood.confused, `You're strange.`),
    ],
    [
        npc(Mood.neutral, `I'm trying to make a comeback!`),
        me(Mood.bored, `Really?`),
        npc(Mood.sad, `It's hard when you haven't been anywhere.`),
    ],
    [npc(Mood.scared, `Aaaaarrggghh... humans! Run for your lives!`), box(`The gnome backs away`)],
    [
        npc(Mood.neutral, `Hello brave adventurer. A warrior like you should go a long way.`),
        me(Mood.happy, `Thanks.`),
        npc(Mood.laugh, `The further, the better! Hee hee!`),
    ],
    [
        npc(Mood.neutral, `Es ataris eto meriz ip prit es gutus!`),
        me(Mood.confused, `Pardon?`),
        npc(Mood.neutral, `Es ataris eto meriz ip prit es gutus!`),
    ],
    [
        npc(Mood.neutral, `Oh hello.`),
        me(Mood.neutral, `How are you?`),
        npc(Mood.sad, `Not great, it's just... well... people just don't seem to take me seriously!`),
    ],
    [npc(Mood.neutral, `How are you?`), me(Mood.neutral, `I'm fine thanks.`)],
    [
        npc(Mood.neutral, `Why don't you make like a tree...`),
        npc(Mood.neutral, `...and leave!`),
        me(Mood.laugh, `Funny!`),
        npc(Mood.laugh, `Hee hee!`),
    ],
    [npc(Mood.neutral, `Top of the morning to you.`), me(Mood.neutral, `Thanks.`), npc(Mood.laugh, `And bottom of the afternoon.`)],
    [npc(Mood.neutral, `The only thing that is constant...`), npc(Mood.neutral, `...is change!`)],
];

const talk =
    (hello: string, conversations: (player: Player) => DialogueTree[]): npcInteractionActionHandler =>
    async ({ player, npc: child }) => {
        const all = conversations(player);
        await dialogue([player, { npc: child, key: 'child' }], [me(Mood.neutral, hello), ...all[randomBetween(0, all.length - 1)]]);
    };

const hook = (npcs: string, handler: npcInteractionActionHandler) => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    priority: -20,
    mayPass: true,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:gnome_children',
    hooks: [
        hook(
            'rs:gnome_child',
            talk('Hello.', () => WITH_HAT),
        ),
        hook('rs:gnome_child:160', talk('Hi.', BLUE)),
        hook('rs:gnome_child:161', talk('Hi there.', GREEN)),
    ],
};
