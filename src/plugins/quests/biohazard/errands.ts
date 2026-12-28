import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { Item, QUEST_ID, Stage, type Vial, gives, stageOf } from './stages';

/**
 * The chemist's three errand boys: each is given a vial in Rimmington, and has it still at the Dancing Donkey Inn in Varrock if it is the
 * one he has no use for. The bits Lost City keeps it by are after a piece of Jagex's own script (Runescript.png on RuneScape's wiki), Da
 * Vinci's.
 */
const ASKS = `You can't give him what you don't have.`;
const OFFERS: [Vial, string][] = [
    [Item.ethenea, 'ethenea'],
    [Item.honey, 'liquid honey'],
    [Item.broline, 'sulphuric broline'],
];

type Errand = 'chancy' | 'daVinci' | 'hops';
type Given = Partial<Record<Errand, Vial>>;
const givenBy = (player: Player): Given => (player.getQuest(QUEST_ID).metadata.given ?? {}) as Given;
const setGiven = (player: Player, who: Errand, vial: Vial | undefined): void => {
    const { [who]: _, ...others } = givenBy(player);
    player.getQuest(QUEST_ID).metadata.given = vial ? { ...others, [who]: vial } : others;
};

interface ErrandBoy {
    /** The one vial that arrives. */
    arrives: Vial;
    /** Before he is given anything, up to the choice; and what is said once he is. */
    takes: DialogueTree;
    thanks: DialogueTree;
    /** To one whose vial he has. */
    hasIt: DialogueTree;
    /** What he says to anybody else, in the chatbox. */
    toOthers: string;
}
const BOYS: Record<Errand, ErrandBoy> = {
    chancy: {
        arrives: Item.honey,
        takes: [
            player => [Mood.neutral, `Hello, I've got a vial for you to take to Varrock.`],
            boy => [Mood.shock, `Tssch... that chemist asks for a lot for the wages he pays.`],
            player => [Mood.neutral, `Maybe you should ask him for more money.`],
            boy => [Mood.shifty, `Nah... I just use my initiative here and there.`],
        ],
        thanks: [player => [Mood.neutral, `Right. I'll see you later in the Dancing Donkey Inn.`], boy => [Mood.happy, `Be lucky!`]],
        hasIt: [boy => [Mood.neutral, `Look, I've got your vial but I'm not taking two. I always like to play the percentages.`]],
        toOthers: `Chancy doesn't feel like talking.`,
    },
    daVinci: {
        arrives: Item.ethenea,
        takes: [
            player => [Mood.neutral, `Hello, I hear you're an errand boy for the chemist.`],
            boy => [Mood.quiz, `Well that's my job yes. But I don't necessarily define my identity in such black and white terms.`],
            player => [Mood.neutral, `Good for you. Now can you take a vial to Varrock for me?`],
            boy => [Mood.shifty, `Go on then.`],
        ],
        thanks: [
            player => [Mood.neutral, `Ok, we're meeting at the Dancing Donkey in Varrock right?`],
            boy => [Mood.happy, `That's right.`],
        ],
        hasIt: [boy => [Mood.neutral, `Oh, it's you again. Please don't distract me now, I'm contemplating the sublime.`]],
        toOthers: `Da Vinci does not feel sufficiently moved to talk.`,
    },
    hops: {
        arrives: Item.broline,
        takes: [
            player => [Mood.neutral, `Hi, I've got something for you to take to Varrock.`],
            boy => [Mood.bored, `Sounds like pretty thirsty work.`],
            player => [Mood.neutral, `Well, there's an Inn in Varrock if you're desperate.`],
            boy => [Mood.shifty, `Don't worry, I'm a pretty resourceful fellow you know.`],
        ],
        thanks: [
            player => [Mood.neutral, `Ok, I'll see you in Varrock.`],
            boy => [Mood.neutral, `Sure, I'm a regular at the Dancing Donkey Inn as it happens.`],
        ],
        hasIt: [boy => [Mood.neutral, `I suppose I'd better get going. I'll meet you at the Dancing Donkey Inn.`]],
        toOthers: `He isn't in a fit state to talk.`,
    },
};

const offered = (player: Player, who: Errand): DialogueTree => [
    options =>
        OFFERS.flatMap(([vial, name]) => [
            `You give him the vial of ${name}...`,
            player.inventory.has(vial)
                ? [
                      execute(() => {
                          if (!givenBy(player)[who] && takeOne(player, vial)) {
                              setGiven(player, who, vial);
                              player.sendMessage(`You give him the vial of ${name}.`);
                          }
                      }),
                      ...BOYS[who].thanks,
                  ]
                : [text => ASKS],
        ]),
];

const atRimmington =
    (who: Errand): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        const { takes, hasIt, toOthers } = BOYS[who];
        const speakers = [player, { npc, key: 'boy' }];
        if (givenBy(player)[who]) {
            await dialogue(speakers, hasIt);
        } else if (stageOf(player) === Stage.hasTouchPaper) {
            await dialogue(speakers, [...takes, ...offered(player, who)]);
        } else {
            player.sendMessage(toOthers);
        }
    };
export const talkToChancy = atRimmington('chancy');
export const talkToDaVinci = atRimmington('daVinci');
export const talkToHops = atRimmington('hops');

// ---- in Varrock

/** The vial comes back; whether it does is settled as he hands it over, or owns up, and not before. */
const handsOver = (player: Player, who: Errand, says: string): ReturnType<typeof execute> =>
    execute(() => {
        const vial = givenBy(player)[who];
        if (vial === BOYS[who].arrives) {
            setGiven(player, who, undefined);
            gives(player, vial);
            player.sendMessage(says);
        }
    });
const ownsUp = (player: Player, who: Errand): ReturnType<typeof execute> => execute(() => setGiven(player, who, undefined));

type Speakers = Parameters<typeof dialogue>[0];

const chancyDelivers = async (player: Player, speakers: Speakers): Promise<void> => {
    const isTold = await dialogue(speakers, [
        player => [Mood.happy, `Hi, thanks for doing that.`],
        boy => [Mood.happy, `No problem.`],
        handsOver(player, 'chancy', 'He gives you the vial of liquid honey.'),
    ]);
    if (isTold && (await waitsThere(player, 2))) {
        await dialogue(speakers, [
            boy => [Mood.sad, `Next time give me something more valuable... I couldn't get anything for this on the blackmarket.`],
            player => [Mood.neutral, `That was the idea.`],
        ]);
    }
};
const FURTHER = `No! Nothing could be further from the truth!`;
const NO_IDEA = `You have no idea what you have just done!`;
const chancyOwnsUp = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hi, thanks for doing that.`],
    boy => [Mood.happy, `No problem. I've got some money for you actually.`],
    player => [Mood.confused, `What do you mean?`],
    boy => [Mood.shifty, `Well, it turns out that potion you gave me, was quite valuable...`],
    player => [Mood.shock, `What?`],
    ownsUp(player, 'chancy'),
    boy => [
        Mood.shifty,
        `I know that I probably shouldn't have sold it... but some friends and I were having a little wager, the odds were just too good!`,
    ],
    player => [Mood.angry, `You sold my vial and gambled with the money?!`],
    boy => [Mood.shifty, `Actually yes... but praise be to Saradoming because I won! So all's well that ends well right?`],
    options => [
        FURTHER,
        [player => [Mood.angry, FURTHER], boy => [Mood.neutral, `Well, there's no pleasing some people.`]],
        NO_IDEA,
        [player => [Mood.angry, NO_IDEA], boy => [Mood.neutral, `Ignorance is bliss I'm afraid.`]],
    ],
];

const daVinciDelivers = (player: Player): DialogueTree => [
    boy => [Mood.happy, `Hello again. I hope your journey was as pleasant as mine.`],
    player => [Mood.happy, `Well, as they say, it's always sunny in RuneScape.`],
    boy => [Mood.happy, `Ok, here it is.`],
    handsOver(player, 'daVinci', 'He gives you the vial of ethenea.'),
    player => [Mood.happy, `Thanks, you've been a big help.`],
];
const BAD_FEELING = `I'm getting a bad feeling about this.`;
const GIVE_ME = `Just give me the stuff now please.`;
const daVinciOwnsUp = (player: Player): DialogueTree => [
    boy => [Mood.happy, `Hello again. I hope your journey was as pleasant as mine.`],
    player => [Mood.happy, `Yep. Anyway, I'll take the package off you now.`],
    boy => [Mood.quiz, `Package? That's a funny way to describe a liquid of such exquisite beauty!`],
    ownsUp(player, 'daVinci'),
    options => [BAD_FEELING, [player => [Mood.sad, BAD_FEELING]], GIVE_ME, [player => [Mood.neutral, GIVE_ME]]],
    player => [Mood.quiz, `You do still have it don't you?`],
    boy => [Mood.happy, `Absolutely. It's just not stored in a vial anymore.`],
    player => [Mood.confused, `What?`],
    boy => [Mood.happy, `Instead it has been liberated. It now gleams from the canvas of my latest epic: The Majesty of Varrock!`],
    player => [Mood.sad, `That's great. Thanks to you I'll have to walk back to East Ardougne to get another vial.`],
    boy => [Mood.happy, `Well you can't put a price on art.`],
];

const HOPS_JOURNEY: DialogueTree = [
    player => [Mood.happy, `Hello, how was your journey?`],
    boy => [Mood.neutral, `Pretty thirst-inducing actually...`],
    player => [Mood.confused, `Please tell me that you haven't drunk the contents...`],
];
const hopsDelivers = async (player: Player, speakers: Speakers): Promise<void> => {
    const isTold = await dialogue(speakers, [
        ...HOPS_JOURNEY,
        boy => [Mood.shock, `Oh the gods no! What do you take me for? Here's your vial anyway.`],
        handsOver(player, 'hops', 'He gives you the vial of sulphuric broline.'),
    ]);
    if (isTold && (await waitsThere(player, 2))) {
        await dialogue(speakers, [player => [Mood.neutral, `Thanks, I'll let you get your drink now.`]]);
    }
};
const hopsOwnsUp = (player: Player): DialogueTree => [
    ...HOPS_JOURNEY,
    ownsUp(player, 'hops'),
    boy => [Mood.shifty, `Of course I can tell you that I haven't drunk the contents...`],
    boy => [Mood.shifty, `But I'd be lying. Sorry about that me old mucker, can I get you a drink?`],
    player => [Mood.angry, `No, I think you've done enough for now.`],
];

const inVarrock =
    (
        who: Errand,
        delivers: (player: Player, speakers: Speakers) => Promise<unknown>,
        owns: (player: Player) => DialogueTree,
    ): npcInteractionActionHandler =>
    async ({ player, npc }: { player: Player; npc: Npc }) => {
        const vial = givenBy(player)[who];
        const speakers = [player, { npc, key: 'boy' }];
        if (!vial) {
            player.sendMessage(BOYS[who].toOthers);
        } else if (vial === BOYS[who].arrives) {
            await delivers(player, speakers);
        } else {
            await dialogue(speakers, owns(player));
        }
    };
export const meetsChancy = inVarrock('chancy', chancyDelivers, chancyOwnsUp);
export const meetsDaVinci = inVarrock('daVinci', (player, speakers) => dialogue(speakers, daVinciDelivers(player)), daVinciOwnsUp);
export const meetsHops = inVarrock('hops', hopsDelivers, hopsOwnsUp);
