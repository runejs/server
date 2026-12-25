import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { JOE_FIRST_BEERS, JOE_MORE_BEERS, enoughBeerForJoe } from './recipes';
import { BEER, Stage, setStage, stageOf } from './stages';

/**
 * Joe, Lady Keli's door guard, and the jail guards around her house: 2004scape's joe_guard.rs2 and jail_guard.rs2.
 * Joe can be got drunk once Leela has seen the escape kit: a beer, then two more at once.
 */

type Label = 'distract' | 'beer' | 'life' | 'boy' | 'chillOut' | 'wages' | 'money' | 'leave';

const leave: DialogueTree = [
    player => [Mood.neutral, `I had better leave, I don't want trouble.`],
    guard => [
        Mood.happy,
        `Thanks, I appreciate that. Talking on duty can be punishable by having your mouth stitched up. These are tough people, no mistake.`,
    ],
];

/** @joe_beer: the first beer, and two more if the player has them. */
const beer = (player: Player): DialogueTree => {
    const beers = player.inventory.amount(BEER);
    const offered: DialogueTree = [
        player => [Mood.happy, `I have some beer here, fancy one?`],
        guard => [Mood.happy, `Ah, that would be lovely, just one now,\njust to wet my throat.`],
        player => [Mood.neutral, `Of course, it must be tough being here without a drink.`],
    ];
    if (beers <= 0) {
        return [...offered, player => [Mood.sad, `Oh dear, seems like I don't have any beer.`]];
    }
    const first: DialogueTree = [
        ...offered,
        text => `You hand a beer to the guard, he drinks it in seconds.`,
        execute(() => takeItems(player, gameId(BEER), JOE_FIRST_BEERS)),
        guard => [Mood.happy, `That was perfect, I can't thank you enough.`],
        player => [Mood.happy, `How are you? Still ok? Not too drunk?`],
    ];
    if (!enoughBeerForJoe(beers)) {
        return [
            ...first,
            guard => [Mood.happy, `No, I don't get drunk with only one drink. You would need a few to do that. But thanks for the beer.`],
        ];
    }
    return [
        ...first,
        player => [Mood.happy, `Would you care for another, my friend?`],
        guard => [Mood.bored, `I better not, I don't want to be drunk on duty.`],
        player => [Mood.happy, `Here, just keep these for later,\nI hate to see a thirsty guard.`],
        execute(() => {
            if (takeItems(player, gameId(BEER), JOE_MORE_BEERS) === JOE_MORE_BEERS) {
                setStage(player, Stage.guardDrunk);
            }
        }),
        text => `You hand two more beers to the guard.\nHe takes a sip of one, and then he drinks them both.`,
        guard => [Mood.confused, `Franksh, that wash just what I need to shtay on guard. No more beersh, I don't want to get drunk.`],
        text => `The guard is drunk, and no longer a problem.`,
    ];
};

const parts = (player: Player) => ({
    distract: (goTo: GoTo<Label>): DialogueTree => [
        options => [
            `I have some beer here, fancy one?`,
            [goTo('beer')],
            `Tell me about the life of a guard.`,
            [goTo('life')],
            `What did you want to be when you were a boy?`,
            [goTo('boy')],
            `I had better leave, I don't want trouble.`,
            [goTo('leave')],
        ],
    ],
    beer: (): DialogueTree => beer(player),
    life: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `Tell me about the life of a guard.`],
        guard => [Mood.happy, `Well, the hours are good.....`],
        guard => [
            Mood.sad,
            `.... But most of those hours are a drag. If only I had spent more time in Knight school when I was a young boy. Maybe I wouldn't be here now, scared of Keli.`,
        ],
        options => [
            `Hey, chill out, I won't cause you trouble.`,
            [goTo('chillOut')],
            `What did you want to be when you were a boy?`,
            [goTo('boy')],
            `I had better leave, I don't want trouble.`,
            [goTo('leave')],
        ],
    ],
    boy: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `What did you want to be when you were a boy?`],
        guard => [Mood.bored, `Well, I loved to sit by the lake, with my toes in the water and shoot the fish with my bow and arrow.`],
        player => [Mood.confused, `That was a strange hobby for a little boy.`],
        guard => [Mood.happy, `It kept us from goblin hunting, which was what most boys did. What are you here for?`],
        options => [
            `Hey, chill out, I won't cause you trouble.`,
            [goTo('chillOut')],
            `Tell me about the life of a guard.`,
            [goTo('life')],
            `I had better leave, I don't want trouble.`,
            [goTo('leave')],
        ],
    ],
    chillOut: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.happy, `Hey, chill out, I won't cause you trouble. I was just wondering what you do to relax.`],
        guard => [
            Mood.neutral,
            `You never relax with these people, but it's a good career for a young man and some of the shouting I rather like.`,
        ],
        guard => [Mood.angry, `RESISTANCE IS USELESS!`],
        options => [
            `So what do you buy with these great wages?`,
            [goTo('wages')],
            `Tell me about the life of a guard.`,
            [goTo('life')],
            `Would you be interested in making a little more money?`,
            [goTo('money')],
            `I had better leave, I don't want trouble.`,
            [goTo('leave')],
        ],
    ],
    wages: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.happy, `So what do you buy with these great wages?`],
        guard => [
            Mood.bored,
            `Really, after working here, there's only time for a drink or three. All us guards go to the same bar and drink ourselves stupid.`,
        ],
        guard => [
            Mood.happy,
            `It's what I enjoy these days, that fade into unconciousness. I can't resist the sight of a really cold beer.`,
        ],
        options => [
            `Tell me about the life of a guard.`,
            [goTo('life')],
            `What did you want to be when you were a boy?`,
            [goTo('boy')],
            `I had better leave, I don't want trouble.`,
            [goTo('leave')],
        ],
    ],
    money: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.happy, `Would you be interested in making a little more money?`],
        guard => [
            Mood.angry,
            `WHAT?! Are you trying to bribe me? I may not be a great guard, but I am loyal. How DARE you try to bribe me!`,
        ],
        player => [Mood.shock, `No, no, you've got the wrong idea, totally. I just wondered if you wanted some part-time bodyguard work.`],
        guard => [Mood.neutral, `Oh... sorry. No, I don't need money. As long as you were not offering me a bribe.`],
        options => [
            `Tell me about the life of a guard.`,
            [goTo('life')],
            `What did you want to be when you were a boy?`,
            [goTo('boy')],
            `I had better leave, I don't want trouble.`,
            [goTo('leave')],
        ],
    ],
    leave: (): DialogueTree => leave,
});

const joeTalk = (player: Player, npc: Npc, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'guard' }], tree);

export const talkToJoe: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage === Stage.prepFinished) {
        await converse([player, { npc, key: 'guard' }], parts(player), 'distract');
    } else if (stage === Stage.guardDrunk || stage === Stage.tiedKeli) {
        await joeTalk(player, npc, [
            guard => [Mood.confused, `Halt! Who goes there?`],
            player => [Mood.quiz, `Hello friend, I am just rescuing the prince, is that ok?`],
            guard => [Mood.confused, `Thatsh a funny joke. You are lucky I am shober. Go in peace, friend.`],
        ]);
    } else if (stage === Stage.saved || stage === 'complete') {
        await joeTalk(player, npc, [
            guard => [Mood.angry, `Halt! Who goes there? Friend or foe?`],
            player => [Mood.neutral, `Hi friend, I am just checking out things here.`],
            guard => [Mood.shifty, `The Prince got away, I am in trouble. I better not talk to you, they are not sure I was drunk.`],
            player => [Mood.neutral, `I won't say anything, your secret is safe with me.`],
        ]);
    } else {
        await joeTalk(player, npc, [
            guard => [Mood.neutral, `Hi, I'm Joe, door guard for Lady Keli.`],
            player => [Mood.quiz, `Hi, who are you guarding here?`],
            guard => [Mood.shifty, `Can't say, all very secret. You should get out of here. I am not supposed to talk while I guard.`],
        ]);
    }
};

/** A beer handed to Joe is offered him once Leela has seen the kit; before that the player keeps it. */
export const beerOnJoe: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (stageOf(player) === Stage.prepFinished) {
        await converse([player, { npc, key: 'guard' }], parts(player), 'beer');
        return;
    }
    await joeTalk(player, npc, [player => [Mood.neutral, `I don't see any need to give the guard my beer. I'll keep it for myself.`]]);
};

export const talkToJailGuard: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'guard' }],
        [
            player => [Mood.quiz, `Hi, who are you guarding here?`],
            guard => [Mood.shifty, `Can't say, all very secret. You should get out of here. I am not supposed to talk while I guard.`],
            options => [
                `Hey, chill out, I won't cause you trouble.`,
                [
                    player => [Mood.happy, `Hey, chill out, I won't cause you trouble. I was just wondering what you do to relax.`],
                    guard => [Mood.neutral, `You never relax with these people, but it's a good career for a young man.`],
                ],
                `I had better leave, I don't want trouble.`,
                leave,
            ],
        ],
    );
};
