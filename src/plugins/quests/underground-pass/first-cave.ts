import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { ARROW } from '@engine/config/projectile-profiles';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { spendAmmunition } from '@plugins/combat/core/ammunition';
import { weaponStyleOf } from '@plugins/combat/core/attack-styles';
import { flightCycles, showProjectile } from '@plugins/combat/core/projectiles';
import { takeOne } from '@plugins/items/take-one';
import { showStage } from '@plugins/objects/staged-object';
import { isDone as hasDoneBiohazard } from '@plugins/quests/biohazard/stages';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { waitsThere } from '@plugins/quests/waits-there';
import { Glide, directionOf, glide, hurt, keepsFooting, onObstacle, pDelay, walkOverTo } from '@plugins/skills/agility/obstacles';
import { squeezePipe, walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { comesTo, isWithUs } from './held';
import { KOFTIK_OUTSIDE, meetsKoftik } from './koftik';
import { Item, Stage, animatesObject, carries, gives, goesFrom, mapObject, shareOf, stageOf } from './stages';

/** From the cave's mouth to the grid: quest_upass.rs2, upass_obstacles.rs2, upass_bridge.rs2. */

const ENTRANCE = new Position(2494, 9716, 0);
const OUTSIDE = new Position(2436, 3315, 0);
/** The pit below the swamp and the swing, whose rocks lead up again beside the way in. */
const IN_THE_PIT = new Position(2485, 9649, 0);

const KOFTIK_IS_NEAR = 7;
export const entersPass: objectInteractionActionHandler = async ({ player }) => {
    if (!hasDoneBiohazard(player)) {
        await dialogue([player], [text => `You must complete the Biohazard quest before you can enter.`]);
        return;
    }
    if (stageOf(player) === Stage.notStarted) {
        player.sendMessage('You must talk to King Lathas before you can enter.');
        return;
    }
    if (stageOf(player) === Stage.asked) {
        const koftik = npcNear(player, KOFTIK_OUTSIDE, KOFTIK_IS_NEAR);
        if (koftik) {
            await meetsKoftik(player, koftik);
        }
        return;
    }
    // UNVERIFIED (CB-125): that nothing grows dark on the way in or out. Lost City saw a dark on a film and gives it to late 2005 or early 2006 by guess; a film of 2006 would settle it
    player.sendMessage('You cautiously enter the cave...');
    if (await waitsThere(player, 3)) {
        player.teleport(ENTRANCE.copy());
    }
};
export const leavesPass: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You leave the underground pass.');
    if (await waitsThere(player, 3)) {
        player.teleport(OUTSIDE.copy());
    }
};

/** human_drowning, for standing and for every step alike. */
const DROWNING = scriptedStance(765, 765);
/** Every swamp of the pass comes out in the first pit, those of the second cave too (Lost City). */
export const crossesSwamp = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await comesTo(
        player,
        IN_THE_PIT,
        async () => {
            player.sendMessage('You try to cross the swamp...');
            await pDelay(0);
            player.sendMessage('The swamp seems to cling to your legs.');
            await pDelay(0);
            player.sendMessage('You feel yourself being slowly dragged below...');
            player.overhead('Gulp!');
            player.overrideStance(DROWNING);
            await pDelay(2);
            player.sendMessage('You tumble deep into the crevasse.');
            player.sendMessage('You land battered and bruised at the base.');
        },
        () => player.overrideStance(null),
    );
    if (isWithUs(player)) {
        player.overhead('Aargh!');
        hurt(player, shareOf(player, 15));
    }
};

const BY_THE_SWAMP = new Position(2482, 9715, 0);
export const climbsOutOfPit: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You climb up the pile of mud...');
    if (await waitsThere(player, 3)) {
        player.teleport(BY_THE_SWAMP.copy());
        player.sendMessage('It leads into darkness, the stench is unbearable.');
        player.sendMessage('You surface by the swamp, covered in muck.');
    }
};

/** human_walk_style and human_stumble_back. */
const STEPS_OVER = 839;
const STUMBLES_BACK = 846;
/** UNVERIFIED (CB-122): how often one slips, here and at every other obstacle of the pass: Lost City's numbers, which name no source. Slips and crossings counted off a film of 2006 or 2007 would settle it. */
const SLIDE = [95, 305] as const;
const SLIDE_HURTS = 3;
export const climbsRockslide = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        const { x, y, level } = player.position;
        const [dx, dy] = y !== object.y ? [0, Math.sign(object.y - y)] : [Math.sign(object.x - x), 0];
        player.sendMessage('You climb onto the rock...');
        player.face(new Position(object.x, object.y, level), false, false, false);
        if (!keepsFooting(player, ...SLIDE)) {
            await pDelay(0);
            player.playAnimation(STUMBLES_BACK);
            player.sendMessage('...but you slip back down.');
            hurt(player, SLIDE_HURTS);
            return;
        }
        player.sendMessage('...and step down the other side.');
        player.playSound('rs:sound/climbing_loop', 3, 4);
        await glide(player, STEPS_OVER, 0, new Position(object.x + dx, object.y + dy, level), 0, 60, directionOf(dx, dy), 2);
    });

// --- The bridge, held up by a rope ---

const ARROWS = {
    'rs:bronze_arrow': 'rs:bronze_fire_arrows',
    'rs:iron_arrow': 'rs:iron_fire_arrows',
    'rs:steel_arrow': 'rs:steel_fire_arrows',
    'rs:mithril_arrow': 'rs:mithril_fire_arrows',
    'rs:adamant_arrow': 'rs:addy_fire_arrows',
    'rs:rune_arrow': 'rs:rune_fire_arrows',
} as const;
export const ARROW_KINDS = Object.keys(ARROWS) as (keyof typeof ARROWS)[];
const wrappedOf = (itemIds: number[]): [plain: string, wrapped: string] =>
    Object.entries(ARROWS).find(([plain]) => itemIds.includes(gameId(plain)))!;

/** The line stands in quotation marks on a film (Lost City). */
export const wrapsArrow: itemOnItemActionHandler = ({ player, usedItem, usedWithItem }) => {
    const [plain, wrapped] = wrappedOf([usedItem.itemId, usedWithItem.itemId]);
    if (!carries(player, Item.cloth) || !takeOne(player, plain)) {
        return;
    }
    // The cloth leaves its own slot for it
    player.removeFirstItem(Item.cloth);
    gives(player, wrapped);
    player.sendMessage('"You wrap the damp cloth around the arrow head."...');
};

const BRIDGE = { up: 3239, falls: 3240, x: 2443, y: 9716 };
const LEVER_DOWN = 3242;
/**
 * UNVERIFIED (CB-132): that the bridge is heard as it falls, and by whoever lets it down alone. Lost City is silent there; the sound is known by its name,
 * upass_bridgefall, and nothing else plays it. A film or a recording of the bridge with its sound would settle it.
 */
const BRIDGE_FALLS = 'rs:sound/upass_bridgefall';
const dropsBridge = (player: Player, ticks: number): void => {
    const bridge = mapObject(player, BRIDGE.up, BRIDGE.x, BRIDGE.y);
    if (bridge) {
        player.playSound(BRIDGE_FALLS);
        void showStage(player.instance, bridge, BRIDGE.falls, standsFor(ticks));
    }
};
const WEST_BANK = new Position(2442, 9716, 0);
const EAST_BANK = new Position(2447, 9716, 0);
/** From the ledge down to the bridge. */
const RUSH = [
    [2454, 9723],
    [2455, 9723],
    [2455, 9717],
    [2454, 9716],
    [2447, 9716],
] as const;
/** The ledge to the north, from which alone the rope can be seen well. */
const LEDGE_FROM_Y = 9720;
const DRAWS_BOW = 426;
/** fire_arrow_travel, whatever the arrow's metal. */
const BURNING_ARROW = 17;
const LIT = new Set(Object.values(ARROWS).map(wrapped => gameId(`${wrapped}_lit`)));
const SHOT = [90, 300] as const;
export const SHOOTS_FROM = 10;

export const firesAtRope: objectInteractionActionHandler = async ({ player, object }) => {
    if (player.position.x < object.x) {
        player.sendMessage("You don't need to shoot the bridge from this side.");
        return;
    }
    if (player.position.y < LEDGE_FROM_Y) {
        player.sendMessage("You can't get a clear shot from here.");
        return;
    }
    if (weaponStyleOf(player) !== 'bow') {
        player.sendMessage("You'll need to equip a bow before you can fire arrows at the rope.");
        return;
    }
    const arrow = player.equipment.items.find(item => item && LIT.has(item.itemId));
    if (!arrow) {
        player.sendMessage('You need something to fire that will make the bridge drop.');
        return;
    }
    let isBurnt = false;
    await onObstacle(player, async () => {
        spendAmmunition(player, findItem(arrow.itemId)!);
        player.sendMessage('You fire your arrow at the rope supporting the bridge...');
        const rope = new Position(object.x, object.y, 0);
        player.face(rope, false, false, false);
        player.playAnimation(DRAWS_BOW);
        const from = player.position.copy();
        const shot = { from, to: rope, lockon: 0, instanceId: player.instance.instanceId };
        showProjectile(shot, BURNING_ARROW, flightCycles(ARROW, from.distanceBetween(rope)), ARROW);
        await pDelay(0);
        if (!statRandom(player.skills.getLevel('ranged'), ...SHOT)) {
            player.sendMessage('The arrow just misses the rope.');
            return;
        }
        player.sendMessage('The arrow impales the rope support.');
        isBurnt = true;
    });
    if (isBurnt && isWithUs(player)) {
        await comesTo(
            player,
            WEST_BANK,
            () => rushesOver(player),
            () => goesFrom(player, Stage.metKoftik, Stage.overBridge),
        );
    }
};
const rushesOver = async (player: Player): Promise<void> => {
    for (const [x, y] of RUSH) {
        await walkOverTo(player, new Position(x, y, 0));
        if (!isWithUs(player)) {
            return;
        }
    }
    await pDelay(0);
    player.sendMessage('The bridge falls.');
    player.sendMessage('You rush across the bridge.');
    dropsBridge(player, 8);
    await pDelay(3);
};

const PULLS_BIG_LEVER = 798;
export const pullsBridgeLever = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    comesTo(player, EAST_BANK, async () => {
        player.sendMessage('You pull the old lever...');
        player.playAnimation(PULLS_BIG_LEVER);
        player.playSound('rs:sound/lever');
        void showStage(player.instance, object, LEVER_DOWN, standsFor(4));
        await walkOverTo(player, new Position(2439, 9715, 0));
        await pDelay(2);
        await walkOverTo(player, new Position(2440, 9716, 0));
        await pDelay(1);
        dropsBridge(player, 5);
        await walkOverTo(player, WEST_BANK);
        await pDelay(1);
        player.sendMessage('You cross the lowered bridge.');
    });

// --- The swing ---

const ROCK = { bare: 2276, roped: 2273, x: 2460, y: 9699 };
const SWINGS_FROM = new Position(2462, 9699, 0);
const SWING = { rope: 497, player: 751, delay: 20, from: 45, to: 70 };
const THROWS_ROPE_UP = 775;
const SWING_HOLDS = [100, 410] as const;
const SWUNG_FOR = 5;
/** When each rope is free again, by the world's clock: one swings at a time. */
const busyUntil = { there: 0, back: 0 };
const isBusy = (rope: keyof typeof busyUntil, forTicks: number): boolean => {
    const { currentTick } = activeWorld;
    if (busyUntil[rope] >= currentTick) {
        return true;
    }
    busyUntil[rope] = currentTick + forTicks;
    return false;
};

export const swingsOverPit: itemOnObjectActionHandler = async ({ player }) => {
    if (isBusy('there', SWUNG_FOR)) {
        await dialogue([player], [text => `The rock is being used.`]);
        return;
    }
    await onObstacle(player, async () => {
        await pDelay(0);
        await walkOverTo(player, SWINGS_FROM);
        await pDelay(1);
        player.face(new Position(SWINGS_FROM.x + 1, SWINGS_FROM.y, 0), false, false, false);
        player.sendMessage('You tie the rope to the rock...');
        player.playAnimation(THROWS_ROPE_UP);
        await pDelay(0);
        if (!takeOne(player, Item.rope)) {
            return;
        }
        const rock = mapObject(player, ROCK.bare, ROCK.x, ROCK.y);
        if (rock) {
            void showStage(player.instance, rock, ROCK.roped, standsFor(5));
        }
        await pDelay(0);
        if (!keepsFooting(player, ...SWING_HOLDS)) {
            player.sendMessage('You try to swing but fall in to the darkness.');
            player.teleport(IN_THE_PIT.copy());
            player.overhead('Aargh!');
            await pDelay(1);
            hurt(player, shareOf(player, 15) + 1);
            player.sendMessage("You've lost your rope.");
            return;
        }
        animatesObject(player, SWING.rope, ROCK.roped, ROCK.x, ROCK.y);
        const lands = new Position(SWINGS_FROM.x + 4, SWINGS_FROM.y, 0);
        player.playSound('rs:sound/swing_across');
        await glide(player, SWING.player, SWING.delay, lands, SWING.from, SWING.to, Glide.EAST, 0);
        player.sendMessage('You skillfully swing across.');
        player.sendMessage('The rope gets tangled in some stalagmites.');
        await pDelay(1);
        player.sendMessage("You've lost your rope.");
    });
};

/** The rope that hangs there for the way back. */
const BACK_FROM = new Position(2465, 9692, 0);
export const swingsBack: objectInteractionActionHandler = async ({ player, object }) => {
    if (player.position.x < BACK_FROM.x - 1) {
        player.sendMessage('You cannot do that from here.');
        return;
    }
    if (!(await walkUpTo(player, BACK_FROM))) {
        return;
    }
    if (isBusy('back', 3)) {
        await dialogue([player], [text => `The rope swing is being used`]);
        return;
    }
    await onObstacle(player, async () => {
        await pDelay(0);
        player.instance.animateGameObject(object, SWING.rope);
        player.playSound('rs:sound/swing_across');
        const lands = new Position(BACK_FROM.x - 5, BACK_FROM.y, 0);
        await glide(player, SWING.player, SWING.delay, lands, SWING.from, SWING.to, Glide.WEST, 0);
        player.sendMessage('You skillfully swing across.');
    });
};

// --- The pipe round the grid, one way only ---

const PIPE = { grating: 3235, open: 3236, xp: 3 };
const OUT_OF_PIPE = new Position(2451, 9694, 0);
export const squeezesOut = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    comesTo(player, OUT_OF_PIPE, async () => {
        player.sendMessage('You open the grating.');
        void showStage(player.instance, object, PIPE.open, standsFor(10));
        await squeezePipe(player, 0, 1, [3]);
        player.sendMessage('You crawl through the pipe.');
        await squeezePipe(player, 0, 1, [3]);
        player.sendMessage('You hear the grating slam shut behind you.');
        player.skills.addExp('agility', PIPE.xp);
        player.playSound('rs:sound/grate_close');
    });
export const findsGrill: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('The other end of the pipe is blocked by a grill.');
    player.sendMessage('You cannot open the grill from this side.');
};
