import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { showStage, stageStillThere } from '@plugins/objects/staged-object';
import type { LandscapeObject } from '@runejs/filestore';
import { addFavour, areBack, cleanupOf } from './favour';
import { macheteAtHand } from './machetes';

/**
 * The village's rotten fence, mended a spar at a time through its four stages and then reinforced as long as one likes. A stage is
 * recorded whole (OSRS, capture 1858 from tick 20533): the spar made ready, five ticks on the first knock, four more, and the fence a
 * stage on in the tenth; so is the line of one who runs out. The box when it is whole is off a film (BnpIKA5_dXQ, 13 March 2007, 0:14).
 * Experience and favour are the OSRS wiki's.
 *
 * UNVERIFIED (CW-100): the line for one without a machete, that the lightest spars go first, and how long a mended fence lasts ("will
 * eventually decay": the wiki). A film or a recording of each would settle it.
 */
const ROTTEN = 9025;
const WHOLE = 9029;
const STAGES = [ROTTEN, 9026, 9027, 9028, WHOLE];
const LASTS = 1000;
const SPARS = [
    { key: 'rs:thatch_spar_light', xp: 28.1, favour: 1 },
    { key: 'rs:thatch_spar_med', xp: 42.1, favour: 3 },
    { key: 'rs:thatch_spar_dense', xp: 65.1, favour: 5 },
];
const PREPARED_IN = 5;
const KNOCKS = 4;
const REST = 2;

const wait = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

const knock = async (player: Player, { start, mid }: { start: number; mid: number }): Promise<boolean> => {
    player.playAnimation(start);
    for (let knocks = 0; knocks < KNOCKS; knocks++) {
        if (!(await wait(player, 1))) {
            return false;
        }
        player.playAnimation(mid);
        player.playSound('rs:sound/tbcu_repair_middle');
    }
    return wait(player, 1);
};

const mend = async (player: Player, object: LandscapeObject): Promise<void> => {
    let fence = object;
    for (;;) {
        const machete = macheteAtHand(player);
        if (!machete) {
            player.sendMessage('You need a machete in order to repair this fence.');
            return;
        }
        const spar = SPARS.find(({ key }) => player.inventory.has(gameId(key)));
        if (!spar) {
            player.sendMessage('You need some thatching spars in order to repair this fence.');
            return;
        }
        player.playAnimation(machete.prepare);
        player.playSound('rs:sound/tbcu_prepare_wood');
        if (!(await wait(player, PREPARED_IN)) || !(await knock(player, machete.mend)) || !stageStillThere(player.instance, fence)) {
            return;
        }
        if (player.removeFirstItem(spar.key) === -1) {
            return;
        }
        player.playAnimation(machete.mend.end);
        const next = Math.min(WHOLE, fence.objectId + 1);
        void showStage(player.instance, fence, next, LASTS);
        const finished = next === WHOLE && fence.objectId !== WHOLE;
        fence = { ...fence, objectId: next } as LandscapeObject;
        player.skills.addExp('woodcutting', spar.xp);
        addFavour(player, spar.favour);
        cleanupOf(player).mended = true;
        if (!(await wait(player, REST))) {
            return;
        }
        if (finished) {
            void dialogue(
                [player],
                [text => 'You have fixed this fence now, click on it again to reinforce it or select another fence to repair.'],
            );
            return;
        }
    }
};

const start = ({ player, object }: ObjectInteractionAction | ItemOnObjectAction): void => {
    // UNVERIFIED (CQ-107): what one hears who has not done Jungle Potion, without which nobody takes part (Jagex, 1987). A film would settle it
    if (!areBack(player)) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    void mend(player, object);
};
const fences = STAGES.map(id => `rs:object/${id}` as const);

const plugin: ContentPlugin = {
    pluginId: 'rs:tai_bwo_cleanup_fence',
    hooks: [
        { type: 'object_interaction', objectIds: fences, options: ['repair', 'reinforce'], walkTo: true, handler: start },
        { type: 'item_on_object', objectIds: fences, itemIds: SPARS.map(({ key }) => key), walkTo: true, handler: start },
    ],
};

export default plugin;
