import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { ASK_TO_MEND } from '@plugins/items/mend-worn-items';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import {
    ANOTHER_TALISMAN,
    ASKS_AFTER_GODRIC,
    IS_SERGEANT,
    givesTalisman,
    handsHeirloom,
    hasFreedGodric,
    hasWonTheirWar,
    isAfterGodric,
    mayHaveTalisman,
    thanksForGodric,
} from '@plugins/quests/troll-stronghold/burthorpe';
import {
    CERTIFICATE,
    CLIMBING_BOOTS,
    IN_BOX,
    IRON_BAR,
    LOW_IN_BOX,
    SPIKED_BOOTS,
    Stage,
    WayUp,
    carries,
    comesFrom,
    isDone,
    owns,
    stageOf,
    wayUpOf,
} from './stages';

/**
 * Dunstan, Burthorpe's smith: death_smithy.rs2. The talk about the spikes is recorded word for word (OSRS 3252 t1990). He mends armour as Bob does
 * (Jagex's manual, article 2364). What he says of Godric once he is
 * sought is Troll Stronghold's (troll-stronghold/burthorpe.ts).
 */
const ANVIL = `Is it OK if I use your anvil?`;
const SPIKES = `Can you put some spikes on my Climbing boots?`;
const SON = `How is your son getting on?`;
const GUARD = `I'm looking for the guard that was on last night.`;
const ANOTHER_WAY = `Do you know of another way up Death Plateau?`;
const REPAIR = `Can you repair my items for me?`;
const NOTHING = `Nothing, thanks.`;

const BOTH_GIVEN = 'You give Dunstan an Iron bar and the climbing boots.';
const BOOTS_MADE = 'Dunstan has given you the Spiked boots.';
const SPIKED: DialogueTree = [items => [IRON_BAR, CLIMBING_BOOTS, BOTH_GIVEN], item => [SPIKED_BOOTS, BOOTS_MADE, LOW_IN_BOX]];
const putsSpikesOn = (player: Player): void => {
    takeOne(player, IRON_BAR);
    takeOne(player, CLIMBING_BOOTS);
    giveOrDrop(player, { itemId: gameId(SPIKED_BOOTS), amount: 1 });
    player.sendMessage(BOTH_GIVEN);
    player.sendMessage(BOOTS_MADE);
};

const anvil: DialogueTree = [
    player => [Mood.neutral, ANVIL],
    dunstan => [Mood.neutral, `So you're a smithy are you?`],
    player => [Mood.neutral, `I dabble.`],
    dunstan => [Mood.neutral, `A fellow smith is welcome to use my anvil!`],
    player => [Mood.happy, `Thanks!`],
    leadTo(() => anythingElse),
];
const nothing: DialogueTree = [player => [Mood.neutral, NOTHING]];

const spikesForBoots = (): DialogueTree => [
    player => [Mood.neutral, SPIKES],
    dunstan => [Mood.neutral, `For you, no problem.`],
    dunstan => [
        Mood.neutral,
        `Do you realise that you can only use the Climbing boots right now? The Spiked boots can only be used in the Icelands but no ones been able to get there for years!`,
    ],
    options => [
        `Yes, but I still want them.`,
        [
            player => [Mood.neutral, `Yes, but I still want them.`],
            leadTo(player => {
                if (!carries(player, IRON_BAR)) {
                    return [dunstan => [Mood.neutral, `Sorry, I'll need an Iron bar to make the spikes.`], leadTo(() => anythingElse)];
                }
                if (!carries(player, CLIMBING_BOOTS)) {
                    return [player => [Mood.neutral, `I don't have them on me.`], leadTo(() => anythingElse)];
                }
                putsSpikesOn(player);
                return [...SPIKED, leadTo(() => anythingElse)];
            }),
        ],
        `Oh OK, I'll leave them thanks.`,
        [player => [Mood.neutral, `Oh OK, I'll leave them thanks.`], leadTo(() => anythingElse)],
    ],
];

const ofHisSon = (player: Player): DialogueTree =>
    hasWonTheirWar(player)
        ? [player => [Mood.neutral, SON], ...IS_SERGEANT, leadTo(() => anythingElse)]
        : isDone(player)
          ? [
                player => [Mood.neutral, SON],
                dunstan => [
                    Mood.sad,
                    `He was captured by those cursed trolls! I don't know what to do. Even the imperial guard are too afraid to go rescue him.`,
                ],
                player => [Mood.sad, `What happened?`],
                dunstan => [Mood.sad, `Talk to Denulth, he can tell you all about it. Anything else before I get on with my work?`],
                leadTo(chooses),
            ]
          : [
                player => [Mood.neutral, SON],
                dunstan => [
                    Mood.happy,
                    `He is getting on fine! He has just started his basic training and has already been promoted to corporal! I'm really proud of him!`,
                ],
                player => [Mood.happy, `I'm happy for you!`],
                leadTo(() => anythingElse),
            ];

const chooses = (player: Player): DialogueTree => {
    if (isAfterGodric(player)) {
        return [options => [SPIKES, [leadTo(spikesForBoots)], ANVIL, anvil, NOTHING, nothing]];
    }
    if (isDone(player) || wayUpOf(player) >= WayUp.gaveSupplies) {
        return [
            options => [
                ...(mayHaveTalisman(player) ? [ANOTHER_TALISMAN, [leadTo(givesTalisman)]] : []),
                SPIKES,
                [leadTo(spikesForBoots)],
                SON,
                [leadTo(ofHisSon)],
                ANVIL,
                anvil,
                NOTHING,
                nothing,
            ],
        ];
    }
    if (stageOf(player) === Stage.notStarted) {
        return [options => [ANVIL, anvil, NOTHING, nothing]];
    }
    return [
        options => [
            GUARD,
            [
                player => [Mood.neutral, `I'm looking for the guard that was on duty last night.`],
                dunstan => [Mood.neutral, `I can't help you there I'm afraid, I don't know any of the guards.`],
                leadTo(() => anythingElse),
            ],
            ANOTHER_WAY,
            [player => [Mood.neutral, ANOTHER_WAY], dunstan => [Mood.laugh, `I've never left the village!`], leadTo(() => anythingElse)],
            ANVIL,
            anvil,
            REPAIR,
            ASK_TO_MEND,
            NOTHING,
            nothing,
        ],
    ];
};
const anythingElse: DialogueTree = [dunstan => [Mood.neutral, `Anything else before I get on with my work?`], leadTo(chooses)];

const strikesBargain = (player: Player): DialogueTree => [
    dunstan => [Mood.happy, `Hi! How can I help?`],
    player => [Mood.neutral, `Tenzing has asked me to bring you his climbing boots, he needs to have spikes put on them.`],
    dunstan => [Mood.angry, `He does, does he? Well I won't do it till he pays for the last set I made for him!`],
    player => [Mood.sad, `This is really important!`],
    dunstan => [Mood.neutral, `How so?`],
    player => [
        Mood.sad,
        `Well, I need the Sherpa to show me a secret way up Death Plateau so that the Imperial Guard can destroy the troll camp! He won't help me till I've got the spikes!`,
    ],
    dunstan => [Mood.neutral, `Hmm. That's different!`],
    dunstan => [Mood.neutral, `Tell you what, I'll make them for you on one condition.`],
    player => [Mood.neutral, `*sigh* What's the condition?`],
    execute(() => comesFrom(player, WayUp.metTenzing, WayUp.metDunstan)),
    dunstan => [
        Mood.neutral,
        `My son has just turned 16 and I'd very much like him to join the Imperial Guard. The Prince's elite forces are invite only so it's very unlikely he'll get in. If you can arrange that you have a deal!`,
    ],
    player => [Mood.happy, `That won't be a problem as I'm helping out the Imperial Guard!`],
    dunstan => [Mood.happy, `Excellent! You'll need to bring an Iron bar for the spikes!`],
];

const keepsBargain = (player: Player): DialogueTree => {
    if (owns(player, SPIKED_BOOTS)) {
        return [
            dunstan => [Mood.neutral, `I see you've got the spiked boots. Are you going to take them to the Sherpa?`],
            player => [Mood.neutral, `I will do shortly.`],
        ];
    }
    const [bar, boots] = [carries(player, IRON_BAR), carries(player, CLIMBING_BOOTS)];
    const lacks = bar && boots ? null : bar ? 'the climbing boots' : boots ? 'the iron bar' : 'the iron bar or the climbing boots';
    return [
        dunstan => [Mood.neutral, `Now to keep my end of the bargain. Give me the boots and an iron bar and I'll put on the spikes.`],
        ...(lacks
            ? [player => [Mood.neutral, `I don't have ${lacks}.`]]
            : [
                  leadTo(player => {
                      if (!carries(player, IRON_BAR) || !carries(player, CLIMBING_BOOTS)) {
                          return [];
                      }
                      putsSpikesOn(player);
                      return [...SPIKED, player => [Mood.happy, `Thank you!`], dunstan => [Mood.happy, `No problem.`]];
                  }),
              ]),
    ];
};

const asksForHisSon = (player: Player): DialogueTree => [
    dunstan => [Mood.neutral, `Have you managed to get my son signed up for the Imperial Guard?`],
    ...(wayUpOf(player) === WayUp.metDunstan
        ? [player => [Mood.neutral, `Not yet! I just need to speak to Denulth!`]]
        : [
              leadTo(player => {
                  if (!takeOne(player, CERTIFICATE)) {
                      return [
                          player => [Mood.neutral, `I have but I don't have the entrance certificate on me.`],
                          dunstan => [Mood.neutral, `Good but I need to have the certificate.`],
                      ];
                  }
                  comesFrom(player, WayUp.hasCertificate, WayUp.gaveCertificate);
                  player.sendMessage('You give Dunstan the certificate.');
                  return [
                      item => [CERTIFICATE, `You give Dunstan the certificate.`, IN_BOX],
                      dunstan => [Mood.happy, `Thank you!`],
                      leadTo(keepsBargain),
                  ];
              }),
          ]),
];

const says = (player: Player): DialogueTree => {
    if (hasFreedGodric(player)) {
        return thanksForGodric(player);
    }
    if (isAfterGodric(player)) {
        return [...ASKS_AFTER_GODRIC, leadTo(chooses)];
    }
    if (isDone(player)) {
        return [player => [Mood.happy, `Hi!`], dunstan => [Mood.happy, `Hi! Did you want something?`], leadTo(chooses)];
    }
    switch (wayUpOf(player)) {
        case WayUp.metTenzing:
            return strikesBargain(player);
        case WayUp.metDunstan:
        case WayUp.hasCertificate:
            return [player => [Mood.happy, `Hi!`], leadTo(asksForHisSon)];
        case WayUp.gaveCertificate:
            return [player => [Mood.happy, `Hi!`], dunstan => [Mood.happy, `Hi!`], leadTo(keepsBargain)];
        default:
            return [player => [Mood.happy, `Hi!`], dunstan => [Mood.happy, `Hi! Did you want something?`], leadTo(chooses)];
    }
};

export const talkToDunstan: npcInteractionActionHandler = async ({ player, npc }) => {
    const thanked = hasFreedGodric(player);
    // He is the mender too, of whom the talk about repairs speaks
    await dialogue([player, { npc, key: 'dunstan' }, { npc, key: 'mender' }], says(player));
    // As with Denulth's: whoever walks off from his thanks has them all the same, once they have begun
    if (thanked) {
        handsHeirloom(player);
    }
};
