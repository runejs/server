import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import type { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { Mood } from '@plugins/quests/mesanim';
import { showLocAs } from '@plugins/quests/personal-locs';
import type { LandscapeObject } from '@runejs/filestore';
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
/**
 * Sir Vyvin's bedroom, behind the wall his cupboard stands against: "Sir Vyvin will stop you if he is in the room", unless someone
 * is talking to him (RuneScape wiki, 1 November 2006; tip.it, 2006), or he is behind the open door (RuneScape wiki, 1 July 2007).
 *
 * UNVERIFIED (CW-111): that it goes by whether he can see the player from where he stands. Lost City 377 has him catch those within
 * a tile of him. A film of him walking about while the cupboard is searched would settle it.
 */
const BEDROOM = { from: { x: 2981, y: 3331 }, to: { x: 2989, y: 3336 }, level: 2 };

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

const inBedroom = ({ x, y, level }: Position): boolean =>
    level === BEDROOM.level && x >= BEDROOM.from.x && x <= BEDROOM.to.x && y >= BEDROOM.from.y && y <= BEDROOM.to.y;

/** Whether somebody else has his attention. */
const isDistractedFrom = (npc: Npc, player: Player): boolean => {
    const { faceActor } = npc.metadata;
    return !!faceActor && faceActor !== player;
};

const vyvinWatching = (player: Player): Npc | undefined =>
    activeWorld
        .findNpcsByKey(SIR_VYVIN, player.instance.instanceId)
        .find(
            npc =>
                npc.exists &&
                inBedroom(npc.position) &&
                !isDistractedFrom(npc, player) &&
                hasLineOfSight(npc.position, player.position, 1, 1, player.instance),
        );

/** Without a sound, unlike Morgan's: 0FDhKi2PoLk (12 March 2013) 6:26.8, where the room's door is heard four seconds before. */
// UNVERIFIED (MT-58): that it shuts as silently. A film or recording of it shut would settle it.
export const openCupboard: objectInteractionActionHandler = ({ player }) =>
    afterTheGesture(player, { animation: OPEN_ANIMATION }, () => showLocAs(player, CUPBOARD, OPEN_CUPBOARD, OPEN_TICKS));

export const shutCupboard: objectInteractionActionHandler = ({ player }) =>
    afterTheGesture(player, { animation: CLOSE_ANIMATION }, () => showLocAs(player, CUPBOARD, SHUT_CUPBOARD));

export const searchCupboard: objectInteractionActionHandler = ({ player }) => {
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
        giveOrDrop(player, { itemId: gameId(PORTRAIT), amount: 1 });
        void dialogue([player], [text => `You find a small portrait in here which you take.`]);
        return;
    }
    void dialogue([player], [text => `There is just a load of junk in here.`]);
};
