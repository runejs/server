import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import type { LandscapeObject } from '@runejs/filestore';
import { addRandomEvent, eventOver } from './core/events';

/**
 * Poison gas out of a chest that a thief opens: it hurts whoever stands by for two or three, until they get clear of it or it has blown
 * away, and poisons nobody (the RuneScape wiki, 2 June 2007). The ticks, the words and "I better run!", of 2004, are Lost City 377's
 * (macro_event_poisonous_gas.rs2).
 *
 * UNVERIFIED (MR-72): that it stays for a minute, Lost City's own guess, and that there is nothing in such a chest. A film of it would
 * settle both. The gas of Karamja's undead (the same page of the wiki) is not built.
 */
const KEY = 'poison gas';
const GASSED_CHEST = 2141;
const OPENS = 536;
const LASTS_TICKS = 100;
const EVERY_TICKS = 4;
const REACHES = 1;
const HURTS = { least: 2, most: 3 };

const hurtsThoseBeside = ({ x, y, level }: LandscapeObject, player: Player): void => {
    for (const each of activeWorld.playerList) {
        const { position, instance } = each ?? {};
        if (!each || !position || instance !== player.instance || position.level !== level) {
            continue;
        }
        if (Math.max(Math.abs(position.x - x), Math.abs(position.y - y)) <= REACHES) {
            // UNVERIFIED (MT-64), heard in no recording and on no film: gas_hiss by Lost City 377 alone.
            each.playSound('rs:sound/gas_hiss');
            dealDamage(each, { damage: randomBetween(HURTS.least, HURTS.most), kind: 'poison' });
        }
    }
};

const opens = async (player: Player, chest: LandscapeObject): Promise<void> => {
    try {
        player.sendMessage('You search the chest for traps.');
        player.sendMessage('You find a trap on the chest, ');
        await player.delayManager.applyDelay(2);
        player.sendMessage('You disable the trap.');
        player.playSound('rs:sound/locked');
        await player.delayManager.applyDelay(2);
        player.sendMessage('You open the chest.');
        player.playSound('rs:sound/chest_open');
        await player.delayManager.applyDelay(2);
        player.playAnimation(OPENS);
        void player.instance.replaceGameObject(GASSED_CHEST, chest, LASTS_TICKS);
        player.forceChat('I better run!');
    } catch {
        return;
    } finally {
        eventOver(player);
    }
    // UNVERIFIED (CW-129): that it hurts whoever has a talk or a window open. Lost City 377's plain timer waits for them, as five others of its do that
    // OSRS records going on. A recording of the gas with a box open would settle it
    for (let ticks = 0; ticks < LASTS_TICKS; ticks += EVERY_TICKS) {
        hurtsThoseBeside(chest, player);
        await activeWorld.ticks(EVERY_TICKS);
    }
};

addRandomEvent({
    key: KEY,
    comesOf: turn => turn.work === 'chests',
    begin: (player, turn) => {
        if (!turn?.object) {
            return false;
        }
        void opens(player, turn.object);
        return true;
    },
});

export default { pluginId: 'rs:random_event_poison_gas', hooks: [] };
