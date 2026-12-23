import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { hasPaid, setPaid } from '@plugins/objects/dungeon-entrances/brimhaven-dungeon/pass';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * Saniboch, who takes 875 coins for each trip into Brimhaven Dungeon. His talk and Pay are Lost City 289's
 * karam_dungeon.rs2, which the OSRS wiki's Transcript:Saniboch matches apart from what came later: the million coins for
 * good, and the question before Pay takes the money.
 */
const PRICE = 875;

/** Pays him: the money changes hands before the box that shows it, as in the script. */
const paying = ({ player }: NpcInteractionAction): DialogueTree => [
    player => [Mood.neutral, `Ok, here's 875 coins.`],
    execute(() => {
        payCoins(player, PRICE);
        setPaid(player, true);
        player.sendMessage('You pay Saniboch 875 coins.');
    }),
    item => ['rs:coins:stack_250', `You give Saniboch 875 coins.`],
    saniboch => [Mood.happy, `Many thanks. You may now pass the door. May your death be a glorious one!`],
];

const throughTheDoor = (details: NpcInteractionAction): DialogueTree => {
    const { player } = details;
    const asks: DialogueTree = [player => [Mood.quiz, `Can I go through that door please?`]];
    if (hasPaid(player)) {
        return [...asks, saniboch => [Mood.happy, `Most certainly, you have already given me lots of nice coins.`]];
    }
    asks.push(saniboch => [Mood.neutral, `Most certainly, but I must charge you the sum of 875 coins first.`]);
    if (coinsHeld(player) < PRICE) {
        return [
            ...asks,
            player => [Mood.sad, `I don't have the money on me at the moment.`],
            saniboch => [
                Mood.angry,
                `I'll want 875 coins to let you enter; this is a dungeon for the more wealthy discerning adventurer. Begone with you, riff raff.`,
            ],
            player => [Mood.confused, `But you don't even have clothes, how can you seriously call anyone riff raff.`],
            saniboch => [Mood.angry, `Hummph.`],
        ];
    }
    return [
        ...asks,
        options => [
            `Ok, here's 875 coins.`,
            paying(details),
            `Never mind.`,
            [player => [Mood.neutral, `Never mind.`]],
            `Why is it worth the entry cost?`,
            [
                player => [Mood.neutral, `Why is it worth the entry cost?`],
                saniboch => [
                    Mood.happy,
                    `It leads to a huge fearsome dungeon, populated by giants and strange dogs. Adventurers come from all around to explore its depths.`,
                ],
                saniboch => [
                    Mood.sad,
                    `I know not what lies deeper in myself, for my skills in agility and woodcutting are inadequate, but I hear tell of even greater dangers deeper in.`,
                ],
            ],
        ],
    ];
};

const talk = async (details: NpcInteractionAction): Promise<void> => {
    const { player, npc } = details;
    await dialogue(
        [player, { npc, key: 'saniboch' }],
        [
            saniboch => [Mood.neutral, `Good day to you bwana.`],
            options => [
                `Can I go through that door please?`,
                throughTheDoor(details),
                `Where does this strange entrance lead?`,
                [
                    player => [Mood.quiz, `Where does this strange entrance lead?`],
                    saniboch => [
                        Mood.happy,
                        `To a huge fearsome dungeon, populated by giants and strange dogs. Adventurers come from all around to explore its depths.`,
                    ],
                    saniboch => [
                        Mood.sad,
                        `I know not what lies deeper in myself, for my skills in agility and woodcutting are inadequate.`,
                    ],
                ],
                `Good day to you too.`,
                [player => [Mood.neutral, `Good day to you too.`]],
                `I'm impressed, that tree is growing on that shed.`,
                [
                    player => [Mood.neutral, `I'm impressed, that tree is growing on that shed.`],
                    saniboch => [Mood.happy, `My employer tells me it is an uncommon sort of tree called the Fyburglars tree.`],
                ],
            ],
        ],
    );
};

const pay = async (details: NpcInteractionAction): Promise<void> => {
    const { player, npc } = details;
    let says = paying(details);
    if (hasPaid(player)) {
        says = [saniboch => [Mood.happy, `You have already given me lots of nice coins, you may go in.`]];
    } else if (coinsHeld(player) < PRICE) {
        says = [player => [Mood.sad, `I don't have the money on me at the moment.`]];
    }
    await dialogue([player, { npc, key: 'saniboch' }], says);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:saniboch',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:saniboch', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
        { type: 'npc_interaction', npcs: 'rs:saniboch', options: 'pay', walkTo: true, handler: pay },
    ],
};

export default plugin;
