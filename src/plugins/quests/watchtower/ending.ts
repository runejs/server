import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { QUEST_ID, Stage, stageOf, update } from './stages';
import { SPELL_SCROLL, gives, givesUpCrystals, holdsAllCrystals } from './things';
import { WIZARD } from './wizard';

/** The lever at the tower's top, and the wizard's scroll: quest_itwatchtower.rs2. */
const PULLS_DOWN = 834;
/** The tower as the quest leaves it, by the same lever. */
const SHIELDED = new Position(2928, 4715, 2);

const isPaid = (player: Player): void => {
    player.skills.addExp('magic', 15250);
    gives(player, 'rs:coins', 5000);
    gives(player, SPELL_SCROLL);
};
/** From here on the quest is done, whether or not they stay to hear it: paid before the wizard speaks, its scroll shown when he has. */
const activates = async (player: Player): Promise<void> => {
    player.sendMessage('The magic forcefield activates.');
    givesUpCrystals(player);
    const pays = evenIfTheyLeave(player, () => isPaid(player));
    const completes = evenIfTheyLeave(player, () => player.setQuestProgress(QUEST_ID, 'complete'));
    player.teleport(SHIELDED.copy());
    const isThere = await waitsThere(player, 3);
    pays();
    if (isThere) {
        const wizard = npcNear(player, WIZARD, 8);
        if (wizard) {
            await dialogue(
                [player, { npc: wizard, key: 'wizard' }],
                [
                    wizard => [Mood.happy, `Marvellous! It works!\nThe town will now be safe.`],
                    wizard => [Mood.happy, `Your help was invaluable.\nTake this payment as a token of my gratitude...`],
                    wizard => [Mood.happy, `Also, let me improve your Magic level for you.`],
                    wizard => [
                        Mood.happy,
                        `Here is a special item for you...\nIt's a new spell.\nRead the scroll and you will be able\nto teleport yourself here magically...`,
                    ],
                ],
            );
        }
    }
    completes();
};

export const pullsLever = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You pull the lever...');
    player.playAnimation(PULLS_DOWN);
    player.playSound('rs:sound/lever');
    if (!(await waitsThere(player, 0))) {
        return;
    }
    if (stageOf(player) === Stage.showedCrystals && holdsAllCrystals(player)) {
        await activates(player);
    } else {
        player.sendMessage('It had no effect.');
    }
};

export const readsScroll = async ({ player }: ItemInteractionAction): Promise<void> => {
    // It is in the pack while the wizard still speaks, and the quest is done when he has
    if (stageOf(player) >= Stage.showedCrystals) {
        update(player, { hasReadScroll: true });
    }
    player.removeFirstItem(gameId(SPELL_SCROLL));
    const isHeardOut = await dialogue(
        [player],
        [
            text => `You memorise what is written on the scroll.`,
            text => `You can now cast the Watchtower Teleport spell...\n...providing you have the required runes and magic level.`,
        ],
    );
    if (isHeardOut) {
        player.sendMessage('The scroll crumbles to dust.');
    }
};
