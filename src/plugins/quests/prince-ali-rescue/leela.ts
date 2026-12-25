import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { NEW_KEY_PRICE, hasDisguise, hasEscapeKit, lostTheKey } from './recipes';
import {
    BLONDE_WIG,
    BRONZE_KEY,
    KeyStatus,
    PASTE,
    PINK_SKIRT,
    ROPE,
    Stage,
    carries,
    keyStatusOf,
    ownsKey,
    setKeyStatus,
    setStage,
    stageOf,
} from './stages';

/**
 * Leela, Osman's daughter and top spy, lurking near Draynor Village: 2004scape's leela.rs2. She hands over the key
 * Osman had made, checks the escape kit, and advises on the door guard. Her lines for the guard plans and for a player
 * who has tied Keli up are RuneScape Classic's (2004scape's notes say so), their moods guessed. With the guard drunk she
 * has the OSRS wiki's lines from before the quest was rewritten in 2022 (Transcript:Prince Ali Rescue/Historical).
 */

type Label = 'handKey' | 'help' | 'disguise' | 'needKey' | 'guards' | 'restEscape';

const foolish = (player: Player): string => `Foolish ${player.appearance.gender === 0 ? 'man' : 'woman'}! A new key will cost 15 coins.`;

/** @leela_help once the key, if any, is handed over. */
const help = (player: Player, npc: Npc, goTo: GoTo<Label>): DialogueTree => {
    const stage = stageOf(player);
    if (lostTheKey(keyStatusOf(player), ownsKey(player))) {
        const lost: DialogueTree = [
            player => [Mood.sad, `I'm afraid I lost that key you gave me.`],
            leela => [Mood.angry, foolish(player)],
        ];
        if (coinsHeld(player) < NEW_KEY_PRICE) {
            return [
                ...lost,
                player => [Mood.sad, `I haven't got 15 coins with me.`],
                leela => [Mood.neutral, `Then come back to me when you do.`],
            ];
        }
        return [
            ...lost,
            player => [Mood.neutral, `Here, I have 15 coins.`],
            execute(() => {
                payCoins(player, NEW_KEY_PRICE);
                giveOrDrop(player, { itemId: gameId(BRONZE_KEY), amount: 1 });
            }),
            text => `Leela gives you another key.`,
        ];
    }
    if (stage === Stage.guardDrunk) {
        // UNVERIFIED (ST-4): the OSRS transcript's, from before its rework of the quest; Lost City 377 has her say in one line that the guard is harmless
        // now and Keli is to be tied up. A film would settle it.
        return [
            leela => [Mood.quiz, `You're back. How are things going with that guard?`],
            player => [Mood.happy, `He's been dealt with.`],
            leela => [
                Mood.neutral,
                `Great! I think that means we're ready. Go in and use some rope to tie Keli up. Once she's dealt with, use the key to free the Prince. Don't forget to give him his disguise so the guards outside don't spot him.`,
            ],
        ];
    }
    if (stage === Stage.tiedKeli) {
        return [leela => [Mood.neutral, `You should carry on, get in and rescue the prince. Keli is sharp, she won't stay tied up long.`]];
    }
    if (stage === Stage.spokenOsman && hasEscapeKit(player.inventory)) {
        return [
            execute(() => setStage(player, Stage.prepFinished)),
            leela => [
                Mood.shifty,
                `Good, you have all the basic equipment. Next to deal with the guard on the door. He is talkative, try to find a weakness in him.`,
            ],
        ];
    }
    if (stage === Stage.prepFinished) {
        return guardPlans;
    }
    return [
        player => [Mood.neutral, `I am here to help you free the prince.`],
        leela => [Mood.neutral, `Your employment is known to me. Now, do you know all that we need to make the break?`],
        options => [
            `I must make a disguise. What do you suggest?`,
            [goTo('disguise')],
            `I need to get the key made.`,
            [goTo('needKey')],
            `What can I do with the guards?`,
            [goTo('guards')],
            `I will go and get the rest of the escape equipment.`,
            [goTo('restEscape')],
        ],
    ];
};

const goodLuck: DialogueTree = [leela => [Mood.neutral, `Good luck with the guard. When the guard is out you can tie up Keli.`]];

const guardPlans: DialogueTree = [
    leela => [Mood.neutral, `Ok now, you have all the basic equipment. What are your plans to stop the guard interfering?`],
    options => [
        `I haven't spoken to him yet.`,
        [
            player => [Mood.neutral, `I haven't spoken to him yet.`],
            leela => [
                Mood.neutral,
                `Well, speaking to him may find a weakness he has. See if there's something that could stop him bothering us.`,
            ],
            ...goodLuck,
        ],
        `I was going to attack him.`,
        [
            player => [Mood.neutral, `I was going to attack him.`],
            leela => [
                Mood.bored,
                `I don't think you should. If you do the rest of the gang and Keli would attack you. The door guard should be removed first, to make it easy.`,
            ],
            ...goodLuck,
        ],
        `I hoped to get him drunk.`,
        [
            player => [Mood.neutral, `I hoped to get him drunk.`],
            leela => [
                Mood.neutral,
                `Well, that's possible. These guards do like a drink. I would think it will take at least 3 beers to do it well. You would probably have to do it all at the same time too. The effects of the local beer wear off quickly.`,
            ],
            ...goodLuck,
        ],
        `Maybe I could bribe him to leave.`,
        [
            player => [Mood.neutral, `Maybe I could bribe him to leave.`],
            leela => [
                Mood.shifty,
                `You could try. I don't think the emir will pay anything towards it. And we did bribe one of their guards once.`,
            ],
            leela => [Mood.shifty, `Keli killed him in front of the other guards, as a deterrent. It would probably take a lot of gold.`],
            ...goodLuck,
        ],
    ],
];

const disguise = (player: Player, goTo: GoTo<Label>): DialogueTree => [
    player => [Mood.quiz, `I must make a disguise. What do you suggest?`],
    leela => [
        Mood.bored,
        `Only the lady Keli, can wander about outside the jail. The guards will shoot to kill if they see the prince out so we need a disguise good enough to fool them at a distance.`,
    ],
    carries(player, BLONDE_WIG)
        ? leela => [Mood.neutral, `The wig you have got, well done.`]
        : leela => [
              Mood.neutral,
              `You need a wig, maybe made from wool. If you find someone who can work with wool ask them about it. There's a witch nearby may be able to help you dye it.`,
          ],
    carries(player, PINK_SKIRT)
        ? leela => [Mood.neutral, `You have got the skirt, good.`]
        : leela => [Mood.neutral, `You will need to get a pink skirt, same as Keli's.`],
    carries(player, PASTE)
        ? leela => [Mood.neutral, `You have the skin paint, well done. I thought you would struggle to make that.`]
        : leela => [
              Mood.neutral,
              `We still need something to colour the Prince's skin\nlighter. There's a witch close to here. She knows about\nmany things. She may know some way to make the\nskin lighter.`,
          ],
    ...(hasDisguise(player.inventory) ? [leela => [Mood.neutral, `You do have everything for the disguise.`]] : []),
    carries(player, ROPE)
        ? // UNVERIFIED (CQ-101): gfWdQJH2Pmc (15 January 2008), 4:38; Lost City 377 has "the rope"
          leela => [Mood.shifty, `You have rope I see, to tie up Keli. That will be the most dangerous part of the plan.`]
        : leela => [
              Mood.shifty,
              `You will still need some rope to tie up Keli, of course. I heard that there was a good rope maker around here...`,
          ],
    options => [
        `I need to get the key made.`,
        [goTo('needKey')],
        `What can I do with the guards?`,
        [goTo('guards')],
        `I will go and get the rest of the escape equipment.`,
        [goTo('restEscape')],
    ],
];

const parts = (player: Player, npc: Npc) => ({
    handKey: (goTo: GoTo<Label>): DialogueTree => [
        leela => [Mood.neutral, `My father sent this key for you. Be careful not to lose it.`],
        text => `Leela gives you a copy of the key to the prince's door.`,
        execute(() => {
            giveOrDrop(player, { itemId: gameId(BRONZE_KEY), amount: 1 });
            setKeyStatus(player, KeyStatus.claimed);
        }),
        goTo('help'),
    ],
    help: (goTo: GoTo<Label>): DialogueTree => help(player, npc, goTo),
    disguise: (goTo: GoTo<Label>): DialogueTree => disguise(player, goTo),
    needKey: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `I need to get the key made.`],
        leela => [
            Mood.neutral,
            `Yes, that is most important. There is no way you can get the real key. It is on a chain around Keli's neck. Almost impossible to steal.`,
        ],
        leela => [
            Mood.shifty,
            `Get some soft clay and get her to show you the key somehow. Then take the print, with bronze, to my father.`,
        ],
        options => [
            `I must make a disguise. What do you suggest?`,
            [goTo('disguise')],
            `What can I do with the guards?`,
            [goTo('guards')],
            `I will go and get the rest of the escape equipment.`,
            [goTo('restEscape')],
        ],
    ],
    guards: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `What can I do with the guards?`],
        leela => [
            Mood.bored,
            `Most of the guards will be easy. The disguise will get past them. The only guard who will be a problem will be the one at the door.`,
        ],
        leela => [Mood.bored, `We can discuss this more when you have the rest of the escape kit.`],
        options => [
            `I must make a disguise. What do you suggest?`,
            [goTo('disguise')],
            `I need to get the key made.`,
            [goTo('needKey')],
            `I will go and get the rest of the escape equipment.`,
            [goTo('restEscape')],
        ],
    ],
    restEscape: (): DialogueTree => [
        player => [Mood.neutral, `I will go and get the rest of the escape equipment.`],
        leela => [Mood.shifty, `Good, I shall await your return with everything.`],
    ],
});

export const talkToLeela: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const participants = [player, { npc, key: 'leela' }];
    if (stage === Stage.notStarted || stage === Stage.started) {
        await dialogue(participants, [
            player => [Mood.happy, `What are you waiting here for?`],
            leela => [Mood.neutral, `That is no concern of yours, adventurer.`],
        ]);
    } else if (stage === Stage.saved || stage === 'complete') {
        await dialogue(participants, [
            leela => [
                Mood.happy,
                `Thank you, Al-Kharid will forever owe you for your help. I think that if there is ever anything that needs to be done, you will be someone they can rely on.`,
            ],
        ]);
    } else {
        await converse(participants, parts(player, npc), keyStatusOf(player) === KeyStatus.made ? 'handKey' : 'help');
    }
};
