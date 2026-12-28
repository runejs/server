import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { speaker } from './speakers';
import { BRAVEK, Item, Stage, comesTo, stageOf } from './stages';

/** The Civic Office of West Ardougne: the clerk, and Bravek the city warder behind his door. */

const BRAVEKS_LEAF = 2529;

export const opensBraveks: objectInteractionActionHandler = async ({ player, object }) => {
    // It hangs on his side: whoever stands on its tile is in there with him, and gets out
    const isWithHim = onDoorAxis(player, object);
    if (isWithHim || stageOf(player) >= Stage.spokeToClerk) {
        await walkThroughDoor(player, object, BRAVEKS_LEAF, isWithHim);
        return;
    }
    player.sendMessage(`The door won't open`);
    await dialogue([player, speaker(player, BRAVEK, 'bravek')], [bravek => [Mood.angry, `Go away, I'm busy! I'm... Umm... In a meeting!`]]);
};

// ---- the clerk

const URGENT = `This is urgent though!`;
const LEAVE_ALONE = `Ok, I'll leave him alone.`;
const WHEN_FREE = `Do you know when he will be available?`;
const TRY_THEM = `I'll try asking them then.`;
const EVERYTHING = `Surely you don't let them run everything for you?`;
const BRAVEK_ANYWAY = `Can I speak to Bravek anyway?`;

/** The lady is Lost City's; RuneScape's transcript was written down by a man. */
const isUrgent = (player: Player): DialogueTree => [
    player => [Mood.angry, `This is urgent though! Someone's been kidnapped and is being held in a plague house!`],
    clerk => [Mood.neutral, `I'll see what I can do I suppose.`],
    clerk => [
        Mood.neutral,
        `Mr Bravek, there's a ${player.appearance.gender === 0 ? 'man' : 'lady'} here who really needs to speak to you.`,
    ],
    execute(() => comesTo(player, Stage.spokeToClerk)),
    bravek => [Mood.confused, `I suppose they can come in then. If they keep it short.`],
];
const notDisturbed = (player: Player): DialogueTree => [
    clerk => [Mood.neutral, `He has asked not to be disturbed.`],
    options => [
        ...(stageOf(player) === Stage.wasTurnedAway ? [URGENT, [leadTo(isUrgent)]] : []),
        LEAVE_ALONE,
        [player => [Mood.neutral, LEAVE_ALONE]],
        WHEN_FREE,
        [player => [Mood.quiz, WHEN_FREE], clerk => [Mood.neutral, `Oh I don't know, an hour or so maybe.`]],
    ],
];
const needsPermission = (): DialogueTree => [
    player => [Mood.neutral, `I need permission to enter a plague house.`],
    clerk => [
        Mood.neutral,
        `Rather you than me! The mourners normally deal with that stuff, you should speak to them. Their headquarters are right near the city gate.`,
    ],
    options => [
        TRY_THEM,
        [player => [Mood.neutral, TRY_THEM]],
        EVERYTHING,
        [
            player => [Mood.quiz, EVERYTHING],
            clerk => [
                Mood.neutral,
                `Well, they do know what they're doing here. If they did start doing something badly Bravek, the city warder, would have the power to override them. I can't see that happening though.`,
            ],
            options => [
                TRY_THEM,
                [player => [Mood.neutral, TRY_THEM]],
                BRAVEK_ANYWAY,
                [player => [Mood.quiz, BRAVEK_ANYWAY], leadTo(notDisturbed)],
            ],
        ],
        URGENT,
        [leadTo(isUrgent)],
    ],
];
const whoIsThere = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Who is through that door?`],
    clerk => [Mood.neutral, `The city warder Bravek is in there.`],
    player => [Mood.quiz, `Can I go in?`],
    // Lost City's, once Bravek has had them in
    ...(stageOf(player) > Stage.spokeToClerk ? [clerk => [Mood.neutral, `I suppose so.`]] : [leadTo(notDisturbed)]),
];

const clerkSays = (player: Player): DialogueTree =>
    stageOf(player) === Stage.spokeToClerk
        ? [
              clerk => [Mood.neutral, `Bravek will see you now but keep it short!`],
              player => [Mood.happy, `Thanks, I won't take much of his time.`],
          ]
        : [
              clerk => [Mood.neutral, `Hello, welcome to the Civic Office of West Ardougne. How can I help you?`],
              options => [
                  ...(stageOf(player) === Stage.wasTurnedAway
                      ? [`I need permission to enter a plague house.`, [leadTo(needsPermission)]]
                      : []),
                  `Who is through that door?`,
                  [leadTo(whoIsThere)],
                  `I'm just looking thanks.`,
                  [player => [Mood.neutral, `I'm just looking thanks.`]],
              ],
          ];

export const talkToClerk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'clerk' }, speaker(player, BRAVEK, 'bravek')], clerkSays(player));
};

// ---- Bravek

const GOODBYE = `Ok, goodbye.`;
const SAYS_GOODBYE: DialogueTree = [player => [Mood.neutral, GOODBYE]];
const THE_CURE = `Do you know what's in the cure?`;
const NO_SOLUTION = `I don't think drink is the solution.`;
const HEAD_HURTS: DialogueTree = [
    bravek => [Mood.sad, `Uurgh! My head still hurts too much to think straight.\nOh for one of Trudi's hangover cures!`],
];

const tellsOfCure = (player: Player): DialogueTree => [
    player => [Mood.quiz, THE_CURE],
    bravek => [Mood.confused, `Hmmm let me think... Ouch! Thinking isn't clever. Ah here, she did scribble it down for me.`],
    execute(() => {
        comesTo(player, Stage.hasNote);
        giveOrDrop(player, { itemId: gameId(Item.note), amount: 1 });
    }),
    item => [Item.note, `Bravek hands you a tatty piece of paper.`],
];
const isHungOver = (): DialogueTree => [
    bravek => [Mood.confused, `My head hurts! I'll speak to you another day...`],
    options => [
        `This is really important though!`,
        [
            player => [Mood.angry, `This is really important though!`],
            bravek => [
                Mood.confused,
                `I can't possibly speak to you with my head spinning like this... I went a bit heavy on the drink again last night. Curse my herbalist, she made the best hang over cures. Darn inconvenient of her catching the plague.`,
            ],
            options => [
                GOODBYE,
                SAYS_GOODBYE,
                `You shouldn't drink so much then!`,
                [
                    player => [Mood.angry, `You shouldn't drink so much then!`],
                    bravek => [
                        Mood.sad,
                        `Well positions of responsibility are hard, I need something to take my mind off things... Especially with the problems this place has.`,
                    ],
                    options => [
                        GOODBYE,
                        SAYS_GOODBYE,
                        THE_CURE,
                        [leadTo(tellsOfCure)],
                        NO_SOLUTION,
                        [player => [Mood.confused, NO_SOLUTION], ...HEAD_HURTS],
                    ],
                ],
                THE_CURE,
                [leadTo(tellsOfCure)],
            ],
        ],
        GOODBYE,
        SAYS_GOODBYE,
    ],
];

const TAKE_INTEREST = `Don't you want to take an interest in it at all?`;
const WONT_LISTEN = `They won't listen to me!`;
const WEAK_LEADER = `I see why people say you're a weak leader.`;
const TALK_TO_THEM = `Ok, I'll talk to the mourners.`;
const ALL_THEY_SAY = `Is that all anyone says around here?`;
const SPEAK_TO_THEM = `Ok, I'll go speak to them.`;
const givesWarrant = (player: Player): DialogueTree => [
    player => [
        Mood.angry,
        `They won't listen to me! They say I'm not properly equipped to go in the house, though I do have a very effective gasmask.`,
    ],
    bravek => [
        Mood.confused,
        `Hmmm, well I guess they're not taking the issue of a kidnapping seriously enough. They do go a bit far sometimes.`,
    ],
    bravek => [Mood.neutral, `I've heard of Elena, she has helped us a lot... Ok, I'll give you this warrant to enter the house.`],
    execute(() => {
        if (!player.inventory.has(Item.warrant)) {
            giveOrDrop(player, { itemId: gameId(Item.warrant), amount: 1 });
        }
    }),
    item => [Item.warrant, `Bravek hands you a warrant.`],
];
const WHAT_WAS_IT = `Ah now, what was it you wanted me to do for you?`;
const asksHisFavour: DialogueTree = [
    bravek => [Mood.quiz, WHAT_WAS_IT],
    player => [
        Mood.shock,
        `I need to rescue a kidnap victim called Elena. She's being held in a plague house, I need permission to enter.`,
    ],
    bravek => [Mood.neutral, `Well the mourners deal with that sort of thing...`],
    options => [
        SPEAK_TO_THEM,
        [player => [Mood.neutral, SPEAK_TO_THEM]],
        ALL_THEY_SAY,
        [
            player => [Mood.angry, ALL_THEY_SAY],
            bravek => [Mood.neutral, `Well, they know best about plague issues.`],
            options => [
                TAKE_INTEREST,
                [
                    player => [Mood.quiz, TAKE_INTEREST],
                    bravek => [Mood.shock, `Nope, I don't wish to take a deep interest in plagues. That stuff is too scary for me!`],
                    options => [
                        WEAK_LEADER,
                        [
                            player => [Mood.shifty, WEAK_LEADER],
                            bravek => [
                                Mood.neutral,
                                `Bah, people always criticise their leaders but delegating is the only way to lead. I delegate all plague issues to the mourners.`,
                            ],
                            player => [Mood.angry, `This whole city is a plague issue!`],
                        ],
                        TALK_TO_THEM,
                        [player => [Mood.neutral, TALK_TO_THEM]],
                        WONT_LISTEN,
                        [leadTo(givesWarrant)],
                    ],
                ],
                WONT_LISTEN,
                [leadTo(givesWarrant)],
            ],
        ],
        WONT_LISTEN,
        [leadTo(givesWarrant)],
    ],
];

/**
 * He drinks (3212 is Bravek with the cup at his mouth, in hangover_drink; 3186, 135 cycles), and is himself again.
 *
 * UNVERIFIED (CB-120): how long he drinks: once through. A film would settle it.
 */
const BRAVEK_DRINKING = 'rs:bravek:3212';
const DRINKS_TICKS = 5;
const drinks = async (npc: Npc): Promise<void> => {
    if (npc.key !== BRAVEK || !npc.exists) {
        return;
    }
    npc.transformInto(BRAVEK_DRINKING);
    npc.overhead('Grruurgh!');
    await schedule(DRINKS_TICKS);
    if (npc.exists) {
        npc.transformInto(BRAVEK);
    }
};
const triesCure = (player: Player, npc: Npc): DialogueTree => [
    ...HEAD_HURTS,
    ...(player.inventory.has(Item.cure)
        ? [
              player => [Mood.happy, `Try this.`],
              execute(() => {
                  if (takeOne(player, Item.cure)) {
                      comesTo(player, Stage.curedBravek);
                      void drinks(npc);
                  }
              }),
              item => [Item.cure, `You give Bravek the hangover cure.\nBravek gulps down the foul-looking liquid.`],
              bravek => [Mood.happy, `Ooh that's much better! Thanks, that's the clearest my head has felt in a month.`],
              ...asksHisFavour,
          ]
        : []),
];

const bravekSays = (player: Player, npc: Npc): DialogueTree => {
    const stage = stageOf(player);
    if (stage < Stage.spokeToClerk) {
        return [bravek => [Mood.angry, `Go away, I'm busy! I'm... Umm... In a meeting!`]];
    }
    if (stage === Stage.spokeToClerk) {
        return isHungOver();
    }
    if (stage === Stage.hasNote) {
        return triesCure(player, npc);
    }
    return [
        bravek => [Mood.happy, `Thanks again for the hangover cure.`],
        ...(stage === Stage.curedBravek && !player.inventory.has(Item.warrant)
            ? asksHisFavour
            : [
                  player => [Mood.happy, `Not a problem, happy to help out.`],
                  bravek => [Mood.happy, `I'm just having a little drop of whisky, then I'll feel really good.`],
              ]),
    ];
};
export const talkToBravek: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'bravek' }], bravekSays(player, npc));
};

/** The recipe in his herbalist's hand, on the 435's handwritten scroll; the words Lost City's. */
const SCROLL = 222;
const RECIPE = [
    '',
    '',
    'Got a bncket of nnilk',
    'Tlen qrind sorne lcoculate',
    'vnith a pestal and rnortar',
    'ald the grourd dlocolate to tho milt',
    'fnales add 5cme snape gras5',
    '',
];
export const readsNote: itemInteractionActionHandler = ({ player }) => {
    RECIPE.forEach((text, line) => player.modifyWidget(SCROLL, { childId: line + 1, text }));
    player.interfaceState.openWidget(SCROLL, { slot: 'screen', multi: false });
};
