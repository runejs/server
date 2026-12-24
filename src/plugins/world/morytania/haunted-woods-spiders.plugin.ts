import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { lieInWait } from '@plugins/combat/core/ambush';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';

/**
 * The spiders of the Haunted Woods, who bring a vampire of level 72 down on whoever comes near them (Jagex's manual, article 2612:
 * they "leap from the swampy waters of the Haunted Woods to attack anyone that strays too close"; the cache names the spider
 * vampire_spider and the vampire vampire_flyer).
 *
 * Recorded in OSRS once whole (capture 3280): the player two tiles off, the vampire lands beside them that tick (1265, with his
 * landing's sound heard ten tiles around) and strikes the next, and the spider follows them till they are some fifteen tiles away.
 * One three tiles off for nine ticks it left alone (capture 100).
 *
 * UNVERIFIED (CB-50): that he is gone after five minutes, and that a spider brings no other while he is there. One was seen for 71
 * ticks. A longer recording among them would settle both.
 */
const SPIDER = 'rs:spider:1221';
const VAMPIRE = 'rs:vampire:1220';
const NOTICES_WITHIN = 2;
const LETS_GO_BEYOND = 15;
const STAYS = 500;
const WANDERS = 5;
const LANDS = { animation: 1265, sound: 885, radius: 10 };

const isAbout = (vampire: Npc | undefined): boolean => vampire !== undefined && vampire.exists && !isDying(vampire);

const summon = async (spider: Npc, player: Player): Promise<Npc | undefined> => {
    const at = freeTileAround(spider, player.position, 1, 1);
    if (!at) {
        return undefined;
    }
    const vampire = await activeWorld.spawnNpc(VAMPIRE, at, 'SOUTH', WANDERS, spider.instance, { respawn: false });
    vampire.playAnimation(LANDS.animation);
    activeWorld.playLocationSound(at, spider.instance.instanceId, LANDS.sound, 1, LANDS.radius, LANDS.radius);
    const state = combatStateOf(vampire);
    state.nextAttackTick = vampire.tickQueue.currentTick + 1;
    turnOn(vampire, player);
    vampire.tickQueue.requestTicks({ ticks: STAYS, type: QueueType.SOFT }).then(
        () => isAbout(vampire) && vampire.despawn(),
        () => undefined,
    );
    return vampire;
};

/** Keeps the spider after the player until they are well away. */
const follow = async (spider: Npc, player: Player): Promise<void> => {
    spider.haltRandomMovement();
    spider.follow(player);
    const near = (): boolean =>
        !player.hasLeft &&
        player.instance === spider.instance &&
        player.position.level === spider.position.level &&
        Math.max(Math.abs(player.position.x - spider.position.x), Math.abs(player.position.y - spider.position.y)) < LETS_GO_BEYOND;
    while (spider.exists && near()) {
        await spider.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT });
    }
    spider.interaction.cancel();
    spider.resumeWandering();
};

const crawls: npcInitActionHandler = ({ npc }) => {
    let vampire: Npc | undefined;
    let busy = false;
    const found = async (player: Player): Promise<void> => {
        busy = true;
        try {
            vampire = await summon(npc, player);
            if (vampire) {
                await follow(npc, player);
            }
        } catch {
            // The spider is gone from the world, and its ticks with it
        } finally {
            busy = false;
        }
    };
    void lieInWait(npc, NOTICES_WITHIN, () => !busy && !isAbout(vampire), found);
};

export default {
    pluginId: 'rs:haunted_woods_spiders',
    hooks: [{ type: 'npc_init', npcs: SPIDER, handler: crawls }],
} satisfies ContentPlugin;
