import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { blockAnimationFor } from '@plugins/combat/core/attack-styles';
import { dealDamage } from '@plugins/combat/core/hits';
import { SKULL, isMissed } from '@plugins/quests/digsite-quest/stages';
import * as data from '../../../../data/config/thieving.json';
import { type Loot, STUNNED_GRAPHIC, Seq, ThievingSound, holdStunned, isStunned, rollOne, thievingLevel } from './thieving';

/**
 * Stealing from the Digsite's workmen, who are not like other pockets: the hand is in for three ticks, a success says two
 * lines, and a workman who catches it only says so, without swinging back (Lost City 377's digsite_workman.rs2; every
 * tick, line and sound recorded, OSRS cap90). Where the sourced and the borrowed parts are: thieving.json's `workmen`.
 */
const { workmen } = data;

/** What he had, or on the ground at the thief's feet when there is no room (Lost City's inv_add). */
const take = (player: Player, { item, min, max, message }: Loot): void => {
    const loot = { itemId: gameId(item), amount: randomBetween(min, max) };
    if (!player.giveItem(loot)) {
        player.instance.spawnWorldItem(loot, player.position, { owner: player, expires: 200 });
    }
    if (message) {
        player.sendMessage(message);
    }
};

/** The skull only for whoever looks for it (Digsite Quest), in a box; for anybody else the coins. */
const finds = async (player: Player, loot: Loot | null): Promise<void> => {
    if (loot?.item !== SKULL) {
        if (loot) {
            take(player, loot);
        }
        return;
    }
    if (!isMissed(player, 'green')) {
        take(player, workmen.loot[0]);
        return;
    }
    take(player, { ...loot, message: undefined });
    await dialogue([player], [item => [SKULL, loot.message]]);
};

const caught = async (player: Player, npc: Npc): Promise<void> => {
    npc.say("What do you think you're doing?");
    player.sendMessage("You fail to pick the workman's pocket.");
    npc.face(player, false);
    await player.delayManager.scriptDelay(0);
    player.playGraphics(STUNNED_GRAPHIC);
    player.playSound(ThievingSound.STUNNED);
    player.playAnimation(blockAnimationFor(player));
    dealDamage(player, { damage: workmen.stunDamage, atOnce: true });
    player.sendMessage("You've been stunned!");
    holdStunned(player, workmen.stunTicks);
};

const stealFrom = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (isStunned(player)) {
        return;
    }
    player.sendMessage("You attempt to pick the workman's pocket...");
    await player.delayManager.scriptDelay(2);
    if (thievingLevel(player) < workmen.level) {
        player.sendMessage(`You need to be at level ${workmen.level} Thieving to pick the workman's pocket.`);
        return;
    }
    const [low, high] = workmen.chance;
    if (!statRandom(thievingLevel(player), low, high)) {
        await caught(player, npc);
        return;
    }
    player.sendMessage("You pick the workman's pocket...");
    player.playAnimation(Seq.PICKPOCKET);
    player.playSound(ThievingSound.PICK);
    player.skills.addExp('thieving', workmen.xp);
    await finds(player, rollOne(workmen.loot, workmen.lootTotal));
};

const plugin: ContentPlugin = {
    pluginId: 'rs:thieving_digsite_workmen',
    hooks: [{ type: 'npc_interaction', npcs: workmen.npcs, options: 'steal-from', walkTo: true, handler: stealFrom }],
};

export default plugin;
