import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { showLocAs } from '@plugins/quests/personal-locs';
import type { LandscapeObject } from '@runejs/filestore';
import { PORTRAIT, SIR_VYVIN, Stage, owns, reachedStage } from './stages';

/**
 * Sir Vyvin's cupboard, in his room on the castle's top floor (2271 shut, 2272 open): 2004scape's cupboards.rs2. It
 * opens for the player alone, without a message, and shuts by itself after 2004scape's 300 ticks. From the squire's
 * telling on, it holds the portrait of Vyvin's father, which Vyvin will not let anyone take with him at their side.
 */
export const SHUT_CUPBOARD = 2271;
export const OPEN_CUPBOARD = 2272;
export const CUPBOARD_AT = { x: 2984, y: 3336, level: 2 };
const CUPBOARD = { objectId: SHUT_CUPBOARD, ...CUPBOARD_AT, type: 10, orientation: 1 } as LandscapeObject;
const OPEN_TICKS = standsFor(300);
const OPEN_ANIMATION = 536;
const CLOSE_ANIMATION = 535;
/** cupboard_open and cupboard_close by their 435 ids. */
const OPEN_SOUND = 'rs:sound/cupboard_open';
const CLOSE_SOUND = 'rs:sound/cupboard_close';
/** 2004scape's npc_find(coord, sir_vyvin, 1, 0): how near the player Vyvin catches them. */
const VYVIN_SEES = 1;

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

/** RuneScript's distance: the most tiles apart on either axis. */
const tilesApart = (a: Npc, player: Player): number =>
    Math.max(Math.abs(a.position.x - player.position.x), Math.abs(a.position.y - player.position.y));

const vyvinBeside = (player: Player): Npc | undefined =>
    activeWorld
        .findNpcsByKey(SIR_VYVIN, player.instance.instanceId)
        .find(npc => npc.exists && npc.position.level === player.position.level && tilesApart(npc, player) <= VYVIN_SEES);

export const openCupboard: objectInteractionActionHandler = ({ player }) => {
    player.playAnimation(OPEN_ANIMATION);
    player.playSound(OPEN_SOUND);
    showLocAs(player, CUPBOARD, OPEN_CUPBOARD, OPEN_TICKS);
};

export const shutCupboard: objectInteractionActionHandler = ({ player }) => {
    player.playAnimation(CLOSE_ANIMATION);
    player.playSound(CLOSE_SOUND);
    showLocAs(player, CUPBOARD, SHUT_CUPBOARD);
};

export const searchCupboard: objectInteractionActionHandler = ({ player }) => {
    const vyvin = vyvinBeside(player);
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
