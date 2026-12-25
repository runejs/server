import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { Mood } from '@plugins/quests/mesanim';
import { showLocAs } from '@plugins/quests/personal-locs';
import type { LandscapeObject } from '@runejs/filestore';
import { listensToAnother } from './sir-vyvin';
import { PORTRAIT, SIR_VYVIN, Stage, owns, reachedStage } from './stages';

/**
 * Sir Vyvin's cupboard, in his room on the castle's top floor (2271 shut, 2272 open): 2004scape's cupboards.rs2. It
 * opens for the player alone, without a message, and shuts by itself after 2004scape's 300 ticks. From the squire's
 * telling on, it holds the portrait of Vyvin's father, which Vyvin will not let anyone take before his eyes.
 */
export const SHUT_CUPBOARD = 2271;
export const OPEN_CUPBOARD = 2272;
export const CUPBOARD_AT = { x: 2984, y: 3336, level: 2 };
const CUPBOARD = { objectId: SHUT_CUPBOARD, ...CUPBOARD_AT, type: 10, orientation: 1 } as LandscapeObject;
const OPEN_TICKS = standsFor(300);
const OPEN_ANIMATION = 536;
const CLOSE_ANIMATION = 535;
/** Both as OSRS records this very cupboard (3241 t1965 and t1972). The film 0FDhKi2PoLk (12 March 2013, 6:26.6) has music over it, and cannot tell. */
const OPEN_SOUND = 'rs:sound/cupboard_open';
const CLOSE_SOUND = 'rs:sound/cupboard_close';
/**
 * How near Sir Vyvin catches whoever searches it: beside them, and no further, by Lost City 377 and on film: Y5Gicoto9ss (22 December
 * 2007), 2:03 to 2:05.6, and B4LAIfKVFXc (1 January 2008), 2:32, where he strolls about the same small room as the portrait is taken. "Sir Vyvin will stop you if he is in the
 * room" (RuneScape wiki, 1 November 2006) says more than that.
 *
 * UNVERIFIED (CW-111): that he does not while somebody else talks to him, which the wiki and tip.it had in 2006 and Lost City has not.
 * A film of two players at it would settle it.
 */
const CATCHES_WITHIN = 1;

/** What a search of the cupboard comes to. */
export type Search = 'caught' | 'portrait' | 'junk';

export const searchOutcome = (portraitTold: boolean, vyvinNear: boolean, ownsPortrait: boolean): Search => {
    if (!portraitTold) {
        return 'junk';
    }
    if (vyvinNear) {
        return 'caught';
    }
    return ownsPortrait ? 'junk' : 'portrait';
};

const vyvinWatching = (player: Player): Npc | undefined =>
    activeWorld
        .findNpcsByKey(SIR_VYVIN, player.instance.instanceId)
        .find(
            npc =>
                npc.exists &&
                npc.position.level === player.position.level &&
                npc.position.withinInteractionDistance(player.position, CATCHES_WITHIN) &&
                !listensToAnother(npc, player),
        );

export const openCupboard: objectInteractionActionHandler = ({ player }) =>
    afterTheGesture(player, { animation: OPEN_ANIMATION, sound: OPEN_SOUND }, () =>
        showLocAs(player, CUPBOARD, OPEN_CUPBOARD, OPEN_TICKS),
    );

export const shutCupboard: objectInteractionActionHandler = ({ player }) =>
    afterTheGesture(player, { animation: CLOSE_ANIMATION, sound: CLOSE_SOUND }, () => showLocAs(player, CUPBOARD, SHUT_CUPBOARD));

export const searchCupboard: objectInteractionActionHandler = async ({ player }) => {
    const vyvin = vyvinWatching(player);
    const outcome = searchOutcome(reachedStage(player, Stage.lookingPortrait), vyvin !== undefined, owns(player, PORTRAIT));
    if (outcome === 'caught' && vyvin) {
        void dialogue(
            [player, { npc: vyvin, key: 'vyvin' }],
            [
                vyvin => [Mood.angry, `HEY! Just WHAT do you THINK you are DOING??? STAY OUT of MY cupboard!`],
                text => `Maybe you need to get Sir Vyvin further away from his cupboard...`,
            ],
        );
        return;
    }
    if (outcome === 'portrait') {
        // In the pack once the box is read, not as it opens: Y5Gicoto9ss 2:04.6 to 2:05.2, and Lost City 377
        if ((await dialogue([player], [text => `You find a small portrait in here which you take.`])) && !owns(player, PORTRAIT)) {
            giveOrDrop(player, { itemId: gameId(PORTRAIT), amount: 1 });
        }
        return;
    }
    void dialogue([player], [text => `There is just a load of junk in here.`]);
};
