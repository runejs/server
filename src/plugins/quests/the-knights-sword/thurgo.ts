import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { closeSkillcapeSale, isMaster } from '@plugins/items/capes/skillcape-sale';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import {
    BLURITE_ORE,
    BLURITE_SWORD,
    IRON_BAR,
    IRON_BARS_NEEDED,
    PORTRAIT,
    REDBERRY_PIE,
    Stage,
    carries,
    setStage,
    stageOf,
} from './stages';

/**
 * Thurgo, the Imcando dwarf on the cliffs south of Port Sarim: 2004scape's thurgo.rs2 and quest_squire.rs2. He talks
 * once Reldo has told of him, takes a redberry pie for his trust, studies the portrait, and makes the sword from a
 * blurite ore and two iron bars. To a master of Smithing he sells the Skillcape, from 18 October 2006.
 */

type Label = 'inquire' | 'whoWants' | 'prePie' | 'pie';

/** What the player brings Thurgo for the sword (@thurgo_check_blurite). */
export type Materials = 'all' | 'noBars' | 'noOre' | 'none';

export const materialsFor = (ores: number, bars: number): Materials => {
    const hasOre = ores >= 1;
    const hasBars = bars >= IRON_BARS_NEEDED;
    if (hasOre && hasBars) {
        return 'all';
    }
    if (hasOre) {
        return 'noBars';
    }
    return hasBars ? 'noOre' : 'none';
};

const pieParts = (player: Player): Parts<Label> => ({
    inquire: (goTo: GoTo<Label>): DialogueTree => [
        options => [`Hello. Are you an Imcando dwarf?`, [goTo('whoWants')], `Would you like some redberry pie?`, [goTo('pie')]],
    ],
    whoWants: (goTo: GoTo<Label>): DialogueTree => [
        // UNVERIFIED (CQ-96): "are" twice: a slip of Jagex's, which the choice has not (UzGY466KA84, 27 December 2007, 1:14; 0FDhKi2PoLk, 12 March 2013, 4:43)
        player => [Mood.quiz, `Hello. Are you are an Imcando dwarf?`],
        thurgo => [Mood.angry, `Maybe. Who wants to know?`],
        ...(carries(player, REDBERRY_PIE)
            ? [options => [`Would you like some redberry pie?`, [goTo('pie')], `Can you make me a special sword?`, [goTo('prePie')]]]
            : [goTo('prePie')]),
    ],
    prePie: (): DialogueTree => [
        player => [Mood.quiz, `Can you make me a special sword?`],
        thurgo => [Mood.angry, `No, I don't do that anymore. I'm getting old.`],
    ],
    pie: (): DialogueTree => [
        // UNVERIFIED (CQ-96): UzGY466KA84 (27 December 2007), 1:19, and 0FDhKi2PoLk (12 March 2013), 4:41 for the choices too; Lost City 377 has "a redberry pie"
        player => [Mood.quiz, `Would you like some redberry pie?`],
        text => `You see Thurgo's eyes light up.`,
        thurgo => [Mood.happy, `I'd never say no to a redberry pie! They're GREAT stuff!`],
        text => `You hand over the pie. Thurgo eats the pie. Thurgo pats his stomach.`,
        execute(() => {
            if (player.removeFirstItem(REDBERRY_PIE) !== -1) {
                setStage(player, Stage.givenPie);
            }
        }),
        thurgo => [Mood.happy, `By Guthix! THAT was good pie! Anyone who makes pie like THAT has got to be alright!`],
    ],
});

const postPie = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Can you make me a special sword?`],
    thurgo => [Mood.neutral, `Well, after bringing me my favorite food I guess I should give it a go. What sort of sword is it?`],
    player => [
        Mood.neutral,
        `I need you to make a sword for one of Falador's knights. He had one which was passed down through five generations, but his squire has lost it. So we need an identical one to replace it.`,
    ],
    thurgo => [Mood.neutral, `A Knight's sword eh? Well I'd need to know exactly how it looked before I could make a new one.`],
    thurgo => [
        Mood.neutral,
        `All the Faladian knights used to have swords with unique designs according to their position. Could you bring me a picture or something?`,
    ],
    player => [Mood.neutral, `I'll go and ask his squire and see if I can find one.`],
    execute(() => setStage(player, Stage.spokenThurgo)),
];

/** @thurgo_check_blurite: the sword made from what the player brought, or what is still missing. */
const checkMaterials = (player: Player): DialogueTree => {
    const materials = materialsFor(player.inventory.amount(BLURITE_ORE), player.inventory.amount(IRON_BAR));
    const askLine: DialogueTree = [thurgo => [Mood.quiz, `How are you doing finding those sword materials?`]];
    if (materials === 'all') {
        return [
            ...askLine,
            player => [Mood.neutral, `I have them right here.`],
            text => `You give the blurite ore and two iron bars to Thurgo. Thurgo starts to make the sword. Thurgo hands you a sword.`,
            execute(() => {
                // Still all there once the box is closed: the dialogue waited on the player
                if (materialsFor(player.inventory.amount(BLURITE_ORE), player.inventory.amount(IRON_BAR)) !== 'all') {
                    return;
                }
                player.removeFirstItem(BLURITE_ORE);
                for (let bar = 0; bar < IRON_BARS_NEEDED; bar++) {
                    player.removeFirstItem(IRON_BAR);
                }
                // Three items out make room for the one in
                player.giveItem(BLURITE_SWORD);
            }),
            player => [Mood.happy, `Thank you very much!`],
            thurgo => [Mood.happy, `Just remember to call in with more pie some time!`],
        ];
    }
    if (materials === 'none') {
        return [
            ...askLine,
            player => [Mood.sad, `I don't have any of them yet...`],
            thurgo => [Mood.neutral, `Well, come back when you do. Remember: I need a blurite ore and two iron bars.`],
        ];
    }
    return [
        ...askLine,
        materials === 'noBars'
            ? player => [Mood.sad, `I don't have enough iron bars...`]
            : player => [Mood.sad, `I don't have any blurite ore yet...`],
        thurgo => [Mood.neutral, `Better go get some then, huh?`],
    ];
};

/** @thurgo_about_sword: from the picture asked for on. */
const aboutSword = (player: Player, stage: number | 'complete'): DialogueTree => {
    const opening: DialogueTree = [player => [Mood.neutral, `About that sword...`]];
    if (stage === 'complete' || carries(player, BLURITE_SWORD)) {
        return [
            ...opening,
            player => [Mood.neutral, `Thanks for all your help in getting it for me!`],
            thurgo => [Mood.happy, `No worries mate.`],
        ];
    }
    if (stage === Stage.lookingPortrait && carries(player, PORTRAIT)) {
        return [
            ...opening,
            player => [Mood.neutral, `I have found a picture of the sword I would like you to make.`],
            text => `You give the portrait to Thurgo. Thurgo studies the portrait.`,
            thurgo => [Mood.neutral, `Ok. You'll need to get me some stuff in order for me to make this.`],
            // UNVERIFIED (CQ-31): "except crossbows" is in videos of 21 June and 22 December 2007 (8dheLKtf_5o, 1:26, and
            // Y5Gicoto9ss, 2:14), not in Lost City 377; the 435 cache has the blurite crossbow. One of 2006 would settle it.
            thurgo => [
                Mood.neutral,
                `I'll need two iron bars to make the sword to start with. I'll also need an ore called blurite. It's useless for making actual weapons for fighting with except crossbows, but I'll need some as decoration for the hilt.`,
            ],
            thurgo => [
                Mood.neutral,
                `It is a fairly rare sort of ore... The only place I know where to get it is under this cliff here...`,
            ],
            thurgo => [Mood.sad, `But it is guarded by a very powerful ice giant.`],
            thurgo => [
                Mood.neutral,
                `Most of the rocks in that cliff are pretty useless, and don't contain much of anything, but there's DEFINITELY some blurite in there.`,
            ],
            thurgo => [Mood.neutral, `You'll need a little bit of mining experience to be able to find it.`],
            player => [Mood.neutral, `Ok. I'll go and find them then.`],
            execute(() => {
                if (player.removeFirstItem(PORTRAIT) !== -1) {
                    setStage(player, Stage.lookingBlurite);
                }
            }),
        ];
    }
    if (stage === Stage.lookingBlurite) {
        return [...opening, ...checkMaterials(player)];
    }
    return [
        ...opening,
        thurgo => [Mood.quiz, `Have you got a picture of the sword for me yet?`],
        player => [Mood.sad, `Sorry, not yet.`],
        thurgo => [Mood.neutral, `Well, come back when you do.`],
    ];
};

/**
 * The Skillcape of Smithing: word for word on film, 18 August 2007 (vQixsBb7wPQ, 3:10), with the faces recorded (OSRS cap3131).
 * UNVERIFIED (MR-36): his answer to "too much money" is OSRS's, recorded; that he sells it whatever the player's quest has come to is
 * ours, as the film's player had done it. A film of either would settle it.
 */
const sellCape = async (player: Player, npc: Npc): Promise<void> => {
    let pays = false;
    await dialogue(
        [player, { npc, key: 'thurgo' }],
        [
            player => [Mood.quiz, `Now that I am so skilled at Smithing, can I buy a Skillcape of Smithing from you?`],
            thurgo => [Mood.neutral, `I reckon so; us master smiths must stick together, so I'll give it to you for just 99000 coins.`],
            options => [
                `Sorry, that's too much money.`,
                [
                    player => [Mood.sad, `Sorry, that's too much money.`],
                    thurgo => [Mood.quiz, `Too much money? A smith of your calibre should be able to make that amount in an hour!`],
                ],
                `Of course I'll pay you.`,
                [player => [Mood.happy, `Of course I'll pay you.`], execute(() => (pays = true))],
            ],
        ],
    );
    if (pays) {
        await closeSkillcapeSale(player, npc, {
            skill: 'smithing',
            hood: 'rs:smithing_hood',
            farewell: `Excellent! Wear that cape with pride my friend.`,
            noRoom: `All Skillcapes come with a free hood. It's part of a deal: buy one get one free, you know. So you'll need to free up some inventory space before I can sell you one.`,
        });
    }
};

export const talkToThurgo: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'thurgo' }];
    if (isMaster(player, 'smithing')) {
        let about: 'cape' | 'else' | null = null;
        await dialogue(participants, [
            options =>
                titled(`What would you like to ask about?`, [
                    `Skillcape of Smithing.`,
                    [execute(() => (about = 'cape'))],
                    `Something else.`,
                    [execute(() => (about = 'else'))],
                ]),
        ]);
        if (about === 'cape') {
            await sellCape(player, npc);
        }
        if (about !== 'else') {
            return;
        }
    }
    const stage = stageOf(player);
    if (stage === Stage.spokenReldo) {
        // Asked whether he would like a pie only by a player who has one
        await converse(participants, pieParts(player), carries(player, REDBERRY_PIE) ? 'inquire' : 'whoWants');
        return;
    }
    if (stage === Stage.givenPie) {
        await dialogue(participants, postPie(player));
        return;
    }
    if (stage === 'complete' || stage >= Stage.spokenThurgo) {
        await dialogue(participants, aboutSword(player, stage));
        return;
    }
    if (stage === Stage.started) {
        // UNVERIFIED (ST-10): Old School's words, to one who has the quest and has not been to Reldo; RuneScape has "No. I don't do that anymore. I'm
        // getting old.", and neither has Lost City 377's line below.
        await dialogue(participants, [
            player => [Mood.quiz, `Are you an Imcando dwarf? I need a special sword.`],
            thurgo => [Mood.neutral, `I don't talk about that sort of thing anymore. I'm getting old.`],
            player => [Mood.neutral, `I'll come back another time.`],
        ]);
        return;
    }
    await dialogue(participants, [text => `Thurgo doesn't appear to be interested in talking.`]);
};
