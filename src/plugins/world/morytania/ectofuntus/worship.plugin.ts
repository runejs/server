import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { BONEMEALS, worshipXp } from './bones';
import { hasRoomForPower, producePower } from './power';

/**
 * The Ectofuntus (15 February 2005): a bucket of ectoplasm and a pot of bonemeal are poured in and it is worshipped, for four
 * times the bones' Prayer XP and a unit of power, which the disciples pay for. Lines, animation, sound and ticks are OSRS
 * recordings 376's and 377's, and the refusal of a thirteenth worship is on films of 4 July and 24 September 2006 (YouTube,
 * dTLr_7HhgXw and GinniTwHcog); one click is one worship, as many a tick apart as the player clicks.
 *
 * Anyone may: article 1710 of Jagex's manual has it after Ghosts Ahoy, but article 2612 has whoever has not done it earn their
 * way into Port Phasmatys here, and the quest itself asks for tokens.
 */
const ECTOFUNTUS = 'rs:object/5282';
const SLIME = 'rs:bucket_of_slime';
const BUCKET = 'rs:bucket';
const POT = 'rs:pot';

const PRAYS = 1651; // ahoy_prayer
const SOUND = 'rs:sound/prayer_boost';

const worship = async ({ player }: { player: Player }): Promise<void> => {
    const slime = player.inventory.findIndex(gameId(SLIME));
    const bonemeal = player.inventory.items.findIndex(item => item && BONEMEALS.some(meal => gameId(meal) === item.itemId));
    const refusal =
        slime === -1 && bonemeal === -1
            ? `You don't have any ectoplasm or crushed bones to put into the Ectofuntus.`
            : slime === -1
              ? `You need a bucket of ectoplasm to put into the Ectofuntus.`
              : bonemeal === -1
                ? `You need a pot of crushed bones to put into the Ectofuntus.`
                : hasRoomForPower(player)
                  ? null
                  : `There isn't room to put any more in.`;
    if (refusal) {
        await dialogue([player], [text => refusal]);
        return;
    }
    const meal = BONEMEALS.find(each => gameId(each) === player.inventory.items[bonemeal]!.itemId)!;
    player.inventory.set(slime, { itemId: gameId(BUCKET), amount: 1 });
    player.inventory.set(bonemeal, { itemId: gameId(POT), amount: 1 });
    producePower(player);
    player.playAnimation(PRAYS);
    player.playSound(SOUND);
    player.sendMessage('You put some ectoplasm and bonemeal into the Ectofuntus, and worship it.');
    player.skills.addExp(Skill.PRAYER, worshipXp(meal));
};

const used = { walkTo: true, scriptArriveDelay: true, handler: worship };

export default {
    pluginId: 'rs:ectofuntus',
    hooks: [
        { type: 'object_interaction', objectIds: ECTOFUNTUS, options: 'worship', ...used },
        { type: 'item_on_object', objectIds: ECTOFUNTUS, itemIds: [SLIME, ...BONEMEALS], ...used },
    ],
} as ContentPlugin;
