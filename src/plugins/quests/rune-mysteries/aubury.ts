import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { shopFor } from '@plugins/items/capes/skillcape-shops';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { teleportToEssenceMine } from '@plugins/skills/runecrafting/essence-mine.plugin';
import { QUEST_ID, Stage, ownsAnywhere, stageOf } from './stages';

/**
 * Aubury, who runs Varrock's rune shop: 2004scape's aubury.rs2. His shop is 2004scape's `runeshop` (varrock.inv), and has the
 * Skillcape of Runecrafting for a master (skillcape-shops.ts).
 */
const PACKAGE = 'rs:research_package';
const NOTES = 'rs:notes';
export const RUNE_SHOP = 'rs:auburys_rune_shop';

const openShop = (player: Player): void => {
    shopFor(player, RUNE_SHOP)?.open(player);
};

const noThanks: DialogueTree = [
    player => [Mood.happy, `Oh, it's a rune shop. No thank you, then.`],
    aubury => [Mood.happy, `Well, if you find someone who does want runes, please send them my way.`],
];

/** The package handed over, or found missing (2004scape's aubury_package). */
const thePackage = (player: Player): DialogueTree => {
    const offered: DialogueTree = [
        player => [Mood.neutral, `I have been sent here with a package for you. It's from the head wizard at the Wizards' Tower.`],
        aubury => [
            Mood.shock,
            `Really? But... surely he can't have..? Please, let me have it, it must be extremely important for him to have sent a stranger.`,
        ],
    ];
    if (!player.inventory.has(PACKAGE)) {
        return [
            ...offered,
            player => [Mood.confused, `Uh... yeah... about that... I kind of don't have it with me...`],
            aubury => [Mood.confused, `What kind of person tells me they have a delivery for me, but not with them? Honestly.`],
            aubury => [Mood.neutral, `Come back when you do.`],
        ];
    }
    return [
        ...offered,
        text => `You hand Aubury the research package.`,
        execute(() => {
            if (player.removeFirstItem(PACKAGE) !== -1) {
                player.setQuestProgress(QUEST_ID, Stage.givenPackage);
            }
        }),
        aubury => [
            Mood.neutral,
            // UNVERIFIED (CW-115): "this" twice, on film (khWXGF8spNs, 21 July 2007, 2:31); Lost City 377 has it once. A film of 2006 would settle it.
            `This... this is incredible. Please, give me a few moments to quickly look over this, and then talk to me again.`,
        ],
    ];
};

export const talkToAubury: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    let shop = false;
    let teleport = false;
    const wantsShop = execute(() => (shop = true));
    let tree: DialogueTree;

    if (stage === Stage.givenPackage) {
        tree = [
            aubury => [
                Mood.neutral,
                `My gratitude to you adventurer for bringing me these research notes. I notice that you brought the head wizard a special talisman that was the key to our finally unlocking the puzzle.`,
            ],
            aubury => [
                Mood.neutral,
                // UNVERIFIED (CW-115): "already" once, on film (khWXGF8spNs, 21 July 2007, 2:45); Lost City 377 has it twice. A film of 2006 would settle it.
                `Combined with the information I had already collated regarding the Rune Essence, I think we have finally unlocked the power to`,
            ],
            aubury => [
                Mood.neutral,
                `...no. I am getting ahead of myself. Please take this summary of my research back to the head wizard at the Wizards' Tower. I trust his judgement on whether to let you in on our little secret or not.`,
            ],
            execute(() => {
                giveOrDrop(player, { itemId: gameId(NOTES), amount: 1 });
                player.setQuestProgress(QUEST_ID, Stage.receivedNotes);
            }),
            text => `Aubury gives you his research notes.`,
        ];
    } else if (stage === Stage.receivedNotes) {
        const suggest: DialogueTree = [
            aubury => [Mood.neutral, `I suggest you take those research notes of mine back to the head wizard at the Wizards' Tower.`],
        ];
        tree = ownsAnywhere(player, NOTES)
            ? [
                  ...suggest,
                  player => [Mood.neutral, `Ok then, I will do that.`],
                  aubury => [Mood.neutral, `Unless you were talking to me because you wished to buy some runes?`],
                  options => [`Yes please!`, [wantsShop], `Oh, it's a rune shop. No thank you, then.`, noThanks],
              ]
            : [
                  ...suggest,
                  player => [Mood.neutral, `I can't... I lost them...`],
                  aubury => [
                      Mood.neutral,
                      `Well, luckily I have duplicates. It's a good thing they are written in code, I would not want the wrong kind of person to get access to the information contained within.`,
                  ],
                  execute(() => giveOrDrop(player, { itemId: gameId(NOTES), amount: 1 })),
              ];
    } else {
        const choices: (string | DialogueTree)[] = [`Yes please!`, [wantsShop], `Oh, it's a rune shop. No thank you, then.`, noThanks];
        if (stage === 'complete') {
            choices.push(`Can you teleport me to the Rune Essence?`, [
                player => [Mood.quiz, `Can you teleport me to the Rune Essence?`],
                execute(() => (teleport = true)),
            ]);
        } else if (stage === Stage.receivedPackage && player.inventory.has(PACKAGE)) {
            choices.push(`I have been sent here with a package for you.`, thePackage(player));
        }
        tree = [aubury => [Mood.happy, `Do you want to buy some runes?`], options => choices];
    }

    await dialogue([player, { npc, key: 'aubury' }], tree);

    if (shop) {
        openShop(player);
    }
    if (teleport) {
        await teleportToEssenceMine(player, npc, 'aubury');
    }
};

export const tradeWithAubury: npcInteractionActionHandler = ({ player }) => openShop(player);

/** The research package used on Aubury at the stage he wants it hands it over, as the dialogue does. */
export const packageOnAubury = async (player: Player, npc: Npc): Promise<void> => {
    if (stageOf(player) !== Stage.receivedPackage) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    await dialogue([player, { npc, key: 'aubury' }], thePackage(player));
};
