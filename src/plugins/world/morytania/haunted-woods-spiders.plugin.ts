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
 * Lost City 289 has the script (vampire_spider.rs2), and seven landings recorded in OSRS agree with it (captures 368 and 3280): he comes down
 * in sight of the player, one to three tiles from where they stood as the tick began (3, 2, 2, 3, 3 and 1; the seventh time on the tile they
 * had just run from), with his landing's movement and its sound heard ten tiles around. From the next tick on he comes for them, and strikes as
 * he stands beside them: that very tick if a step brings him there (368, t145). The spider follows them till they are some fifteen tiles away,
 * and brings another a hundred ticks after the last: so the same spider at t44 and t144 of 368, though the first had been dead since t79. One
 * three tiles off for nine ticks it left alone (capture 100).
 */
const SPIDER = 'rs:spider:1221';
const VAMPIRE = 'rs:vampire:1220';
const NOTICES_WITHIN = 2;
const LETS_GO_BEYOND = 15;
/** Lost City's, measured in OSRS by its own word: no recording stays so long. */
const STAYS = 1000;
const BRINGS_ANOTHER_AFTER = 100;
const COMES_DOWN = { least: 1, most: 3 };
const WANDERS = 5;
const LANDS = { animation: 1265, sound: 885, radius: 10 };

const summon = async (spider: Npc, player: Player): Promise<void> => {
    const at = freeTileAround(spider, player.position, COMES_DOWN.least, COMES_DOWN.most, 'sight');
    if (!at) {
        return;
    }
    const vampire = await activeWorld.spawnNpc(VAMPIRE, at, 'SOUTH', WANDERS, spider.instance, { respawn: false });
    vampire.playAnimation(LANDS.animation);
    activeWorld.playLocationSound(at, spider.instance.instanceId, LANDS.sound, 1, LANDS.radius, LANDS.radius);
    const state = combatStateOf(vampire);
    state.nextAttackTick = vampire.tickQueue.currentTick + 1;
    turnOn(vampire, player);
    vampire.tickQueue.requestTicks({ ticks: STAYS, type: QueueType.SOFT }).then(
        () => vampire.exists && !isDying(vampire) && vampire.despawn(),
        () => undefined,
    );
};

/** Keeps the spider after the player until they are well away, and has it bring what it brings meanwhile. */
const follow = async (spider: Npc, player: Player, brings: (player: Player) => Promise<void>): Promise<void> => {
    spider.haltRandomMovement();
    spider.follow(player);
    const isWithin = (tiles: number): boolean =>
        !player.hasLeft &&
        player.instance === spider.instance &&
        player.position.level === spider.position.level &&
        Math.max(Math.abs(player.position.x - spider.position.x), Math.abs(player.position.y - spider.position.y)) <= tiles;
    while (spider.exists && isWithin(LETS_GO_BEYOND - 1)) {
        await spider.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT });
        if (isWithin(NOTICES_WITHIN) && !isDying(player)) {
            await brings(player);
        }
    }
    spider.interaction.cancel();
    spider.resumeWandering();
};

const crawls: npcInitActionHandler = ({ npc }) => {
    let isBusy = false;
    let bringsFrom = Number.NEGATIVE_INFINITY;
    const brings = async (player: Player): Promise<void> => {
        if (activeWorld.currentTick >= bringsFrom) {
            bringsFrom = activeWorld.currentTick + BRINGS_ANOTHER_AFTER;
            await summon(npc, player);
        }
    };
    const found = async (player: Player): Promise<void> => {
        isBusy = true;
        try {
            await brings(player);
            await follow(npc, player, brings);
        } catch {
            // The spider is gone from the world, and its ticks with it
        } finally {
            isBusy = false;
        }
    };
    void lieInWait(npc, NOTICES_WITHIN, () => !isBusy, found);
};

export default {
    pluginId: 'rs:haunted_woods_spiders',
    hooks: [{ type: 'npc_init', npcs: SPIDER, handler: crawls }],
} satisfies ContentPlugin;
