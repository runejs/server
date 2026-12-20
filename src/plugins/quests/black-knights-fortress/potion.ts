import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { CABBAGE, CAPTAIN, DRAYNOR_CABBAGE, GRELDO, Stage, WITCH, setStage, stageOf } from './stages';

/**
 * The secret weapon: the grill the player listens at to the witch and the Black Knights' captain (witchgrill, 2342),
 * and the hole above her cauldron a cabbage is dropped down (blackknighthole, 2336). 2004scape's quest_blackknight.rs2.
 */

/** 2004scape's p_delay(2) between the cabbage's messages. */
const MESSAGE_PAUSE = 2;

/**
 * Listen-at: the voices through the grill, spoken by the captain, the witch and Greldo, none of whom is spawned
 * (2004scape's chatnpc_specific). The quest moves on as the last line closes.
 */
export const listenAtGrill: objectInteractionActionHandler = async ({ player }) => {
    if (stageOf(player) !== Stage.started) {
        player.sendMessage(`I can't hear much right now.`);
        return;
    }
    await dialogue(
        [player, { npc: CAPTAIN, key: 'captain' }, { npc: WITCH, key: 'witch' }, { npc: GRELDO, key: 'greldo' }],
        [
            captain => [Mood.quiz, `So, how's the secret weapon coming along?`],
            witch => [Mood.happy, `The invincibility potion is almost ready...`],
            witch => [Mood.happy, `It's taken me five years but it's almost ready.`],
            witch => [Mood.neutral, `Greldo the Goblin here is just going to fetch the last ingredient for me.`],
            witch => [Mood.neutral, `It's a specially grown cabbage. Grown by my cousin Helda who lives in Draynor Manor.`],
            witch => [Mood.neutral, `The soil there is slightly magical. And it gives the cabbages slight magic properties.`],
            witch => [Mood.shock, `Not to mention the trees!`],
            witch => [
                Mood.neutral,
                `Now remember Greldo only a Draynor Manor cabbage will do! Don't get lazy and bring any old cabbage, THAT would ENTIRELY wreck the potion!`,
            ],
            greldo => [Mood.goblin, `Yes mithreth.`],
            execute(() => {
                if (stageOf(player) === Stage.started) {
                    setStage(player, Stage.heardPlan);
                }
            }),
        ],
    );
};

const pausedMessages = async (player: Player, messages: string[]): Promise<void> => {
    for (const [index, message] of messages.entries()) {
        if (index > 0) {
            await player.delayManager.scriptDelay(MESSAGE_PAUSE);
        }
        player.sendMessage(message);
    }
};

const whyWouldI = (player: Player): Promise<boolean> => dialogue([player], [player => [Mood.confused, `Why would I want to do that?`]]);

/**
 * A cabbage on the hole once the player knows the plan: an ordinary one goes into the cauldron and spoils the potion; a
 * Draynor Manor cabbage, the one the witch wants, is refused. Before the plan is known, the player sees no reason to.
 */
export const cabbageDownHole: itemOnObjectActionHandler = async ({ player, item }) => {
    if (stageOf(player) !== Stage.heardPlan) {
        await whyWouldI(player);
        return;
    }
    if (item.itemId === gameId(DRAYNOR_CABBAGE)) {
        await pausedMessages(player, [
            `This is the wrong sort of cabbage!`,
            `You are meant to be hindering the witch.`,
            `Not helping her.`,
        ]);
        // 2004scape's last p_delay(2), before the player can act again
        await player.delayManager.scriptDelay(MESSAGE_PAUSE);
        return;
    }
    const slot = player.inventory.findIndex(gameId(CABBAGE));
    if (slot === -1) {
        return;
    }
    player.removeItem(slot);
    await pausedMessages(player, [
        `You drop a cabbage down the hole.`,
        `The cabbage lands in the cauldron below.`,
        `The mixture in the cauldron starts to froth and bubble.`,
        `You hear the witch groan in dismay.`,
    ]);
    await player.delayManager.scriptDelay(MESSAGE_PAUSE);
    // Moved on before the line, so a player who walks off it has still done it (2004scape's own note)
    setStage(player, Stage.sabotaged);
    await dialogue([player], [player => [Mood.quiz, `Right I think that's successfully sabotaged the secret weapon.`]]);
};
