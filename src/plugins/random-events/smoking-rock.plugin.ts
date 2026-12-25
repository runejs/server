import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { mineAt } from '@plugins/skills/mining/mining.plugin';
import { bestPickaxe } from '@plugins/skills/mining/pickaxes';
import { prospect } from '@plugins/skills/mining/prospecting.plugin';
import { rockFor } from '@plugins/skills/mining/rocks';
import type { LandscapeObject } from '@runejs/filestore';
import { addRandomEvent, eventOver } from './core/events';
import { PICKAXE_TOOLS, changeTool, toolOf } from './core/tools';

/**
 * The rock that smokes: gas comes out of it for a while, and a spark from the pickaxe of one who mines on sets it off, which hurts
 * them and breaks the pickaxe (Jagex's article, 2 November 2006; tip.it, 31 October 2006). Nurmof mends it (npcs/shops/mending.plugin.ts).
 *
 * The minute it smokes for, the lines, and that the player mines on by themselves are Lost City 377's (macro_event_gas.rs2).
 *
 * UNVERIFIED (MR-45): that it bursts at the fifth roll for ore, which Lost City is unsure of, and that it takes 1 to 10. tip.it has
 * "hitting you up to 10hp", Zybez up to 8, Lost City 10 every time. A film of one bursting would settle both.
 */
const FIRST_ROCK = 2090;
const LAST_ROCK = 2111;
/** Each of the 22 rocks of 2004, copper to gems, has its smoking form this many ids on. The rocks added since have none. */
const TO_SMOKING = 29;
const SMOKING_ROCKS = Array.from({ length: LAST_ROCK - FIRST_ROCK + 1 }, (_, index) => FIRST_ROCK + index + TO_SMOKING);
const SMOKES_TICKS = 60;
const ROLLS_UNTIL_IT_BURSTS = 5;
const DAMAGE: [number, number] = [1, 10];
/** firewave_impact */
const BLAST = { graphic: 157, height: 92 };

export const smokingFormOf = (rock: number | undefined): number | undefined =>
    rock !== undefined && rock >= FIRST_ROCK && rock <= LAST_ROCK ? rock + TO_SMOKING : undefined;

/** How often each player has struck at gas since it last went off (Lost City's %macro_gas_counter). */
const struck = new WeakMap<Player, number>();

const bursts = (player: Player, rock: LandscapeObject): void => {
    player.stopAnimation();
    player.instance.playGraphic(new Position(rock.x, rock.y, rock.level), BLAST.graphic, BLAST.height);
    // UNVERIFIED (MT-64), heard in no recording and on no film: gas_explosion, gas_hiss by Lost City 377 alone.
    player.playSound('rs:sound/gas_explosion');
    player.sendMessage('A spark from your pickaxe ignites the gas!');
    player.sendMessage('The blast damages your pickaxe!');
    const tool = toolOf(PICKAXE_TOOLS, bestPickaxe(player)?.itemId);
    if (tool) {
        changeTool(player, tool.whole, tool.broken);
    }
    dealDamage(player, { damage: randomBetween(...DAMAGE) });
};

const mineOn = async (player: Player, smoking: LandscapeObject): Promise<void> => {
    const rock = rockFor(smoking.objectId - TO_SMOKING);
    if (!rock) {
        return;
    }
    const at = new Position(smoking.x, smoking.y, smoking.level);
    await mineAt(player, smoking, rock, () => {
        if (!activeWorld.findObjectAtLocation(player, smoking.objectId, at).object) {
            // The gas is gone, and the rock is what it was
            player.stopAnimation();
            return true;
        }
        const strikes = (struck.get(player) ?? 0) + 1;
        if (strikes < ROLLS_UNTIL_IT_BURSTS) {
            struck.set(player, strikes);
            return false;
        }
        struck.delete(player);
        bursts(player, smoking);
        return true;
    });
};

addRandomEvent({
    key: 'smoking rock',
    comesOf: ({ work, object }) => work === 'mining' && smokingFormOf(object?.objectId) !== undefined,
    begin: (player, turn) => {
        const rock = turn?.object;
        const smoking = smokingFormOf(rock?.objectId);
        if (!rock || smoking === undefined) {
            return false;
        }
        void player.instance.replaceGameObject(smoking, rock, SMOKES_TICKS);
        player.playSound('rs:sound/gas_hiss');
        eventOver(player);
        void mineOn(player, { ...rock, objectId: smoking });
        return true;
    },
});

const mineGas: objectInteractionActionHandler = ({ player, object, position }) => {
    player.face(position);
    return mineOn(player, object);
};

export default {
    pluginId: 'rs:random_event_smoking_rock',
    hooks: [
        {
            type: 'object_interaction',
            options: ['mine'],
            objectIds: SMOKING_ROCKS,
            walkTo: true,
            handler: mineGas,
        },
        {
            type: 'object_interaction',
            options: ['prospect'],
            objectIds: SMOKING_ROCKS,
            walkTo: true,
            handler: action => prospect({ ...action, object: { ...action.object, objectId: action.object.objectId - TO_SMOKING } }),
        },
    ],
} satisfies ContentPlugin;
