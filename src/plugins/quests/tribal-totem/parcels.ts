import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';

import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { LABEL, Stage, goesFrom, stageOf } from './stages';

/**
 * The depot of the RuneScape Parcel Delivery Team, whose crate for Lord Handelmort lends its label to the one with the teleport block in it:
 * quest_totem.rs2 and rdpt_employee.rs2. UNVERIFIED (CQ-116).
 */
export const HANDELMORTS_CRATE = 2707;
/** One in the depot, and one in the mansion, where it is delivered to. */
export const BLOCK_CRATE = 2708;

const boxed = (player: Player, ...lines: string[]): Promise<boolean> =>
    dialogue(
        [player],
        lines.map(line => text => line),
    );

export const investigatesHandelmortsCrate = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (stageOf(player) >= Stage.started) {
        if (player.inventory.has(LABEL)) {
            if (!(await boxed(player, `You can see the gluey outline from where you peeled the address label off.`))) {
                return;
            }
        } else {
            const label = `There is a label on this crate. It says; To Lord Handelmort, Handelmort Mansion, Ardougne.You carefully peel it off and take it.`;
            if (!(await boxed(player, label))) {
                return;
            }
            giveOrDrop(player, { itemId: gameId(LABEL), amount: 1 });
        }
    }
    player.sendMessage('This crate is securely fastened shut.');
};

export const investigatesBlockCrate = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await boxed(
        player,
        `There is a label on this crate. It says;`,
        stageOf(player) >= Stage.swappedLabel
            ? `To Lord Handelmort, Handelmort Mansion, Ardougne.`
            : `Senior Patents Clerk, Chamber of Invention, The Wizards' Tower, Misthalin. The crate is securely fastened shut and ready for delivery.`,
    );
};

export const labelsBlockCrate = async ({ player }: ItemOnObjectAction): Promise<void> => {
    if (stageOf(player) >= Stage.swappedLabel) {
        player.sendMessage('You have already replaced the delivery address label.');
        return;
    }
    // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has it without "address"
    const covers = `You carefully place the delivery address label over the existing label, covering it completely.`;
    if ((await boxed(player, covers)) && player.removeFirstItem(LABEL) !== -1) {
        goesFrom(player, Stage.started, Stage.swappedLabel);
        await dialogue([player], [player => [Mood.happy, `Now I just need someone to deliver it for me.`]]);
    }
};

/** What the employees are asked while the crate waits with Handelmort's name on it. */
export const asksForDelivery = (player: Player): DialogueTree => [
    options => [
        `So, when are you going to deliver this crate?`,
        [
            player => [Mood.quiz, `So, when are you going to deliver this crate?`],
            execute(() => goesFrom(player, Stage.swappedLabel, Stage.delivered)),
            employee => [Mood.neutral, `Well... I guess we could do it now...`],
        ],
        `Thank you, it's interesting in here.`,
        [
            player => [Mood.neutral, `Thank you, it's interesting in here.`],
            employee => [Mood.neutral, `We're the premier delivery service in ALL of RuneScape!`],
        ],
    ],
];

const DEPOT = new Position(2649, 3271, 0);
const MANSION = new Position(2638, 3321, 0);

/** Beside whichever block is the other one to Cromperty's; null once the quest is over, when he gets no signal. */
export const landsBesideBlock = (player: Player): Position | null => {
    const stage = stageOf(player);
    if (stage > Stage.insideMansion) {
        return null;
    }
    return (stage >= Stage.delivered ? MANSION : DEPOT).copy();
};
/** Says that they have landed there. */
export const hasLandedBesideBlock = (player: Player): void => goesFrom(player, Stage.delivered, Stage.insideMansion);

/** What the gardener lets slip to whoever has heard of the totem, then and ever after. */
export const horaciosGarden = (player: Player): DialogueTree =>
    stageOf(player) < Stage.started
        ? []
        : [
              options => [
                  `So... do you garden round the back too?`,
                  [
                      player => [Mood.quiz, `So... do you garden round the back too?`],
                      horacio => [Mood.happy, `That I do!`],
                      player => [Mood.quiz, `Doesn't all of the security around the house get in your way then?`],
                      horacio => [
                          Mood.neutral,
                          `Ah, I'm used to all that. I have\nmy keys, the guard dogs know me, and\nI know the combination to the door lock.\nIt's rather easy, it's his middle name.`,
                      ],
                      player => [Mood.quiz, `Whose middle name?`],
                      horacio => [Mood.confused, `Hum. I probably shouldn't have said that. Forget I mentioned it.`],
                  ],
                  `Do you need any help?`,
                  [
                      player => [Mood.quiz, `Do you need any help?`],
                      horacio => [Mood.happy, `Trying to muscle in on my job eh? I'm more than happy to do this all by myself!`],
                  ],
              ],
          ];
