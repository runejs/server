import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { takeOne } from '@plugins/items/take-one';
import { showStage } from '@plugins/objects/staged-object';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { waitsThere } from '@plugins/quests/waits-there';
import { directionOf, glide, hurt, keepsFooting, onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { ALL_AMULETS } from './disciples';
import { KOFTIK_MAD, talkToMadKoftik } from './koftik';
import { Item, Stage, carries, gives, isOnDoll, notes, notesOf, putsOnDoll, shareOf, stageOf } from './stages';

/** The great cavern: its broken bridges, the caves below, and the four things of Iban that are kept there. quest_upass.rs2, upass_obstacles.rs2, kalrag.rs2. */

/** Out of his mind he stands about for a while for whoever has not met him so. UNVERIFIED (CB-125): how long, which is Lost City's guess. A film would settle it. */
const KOFTIK_STAYS = 200;
const BESIDE = [-1, 0, 1];
/** The client draws one figure to a tile, so he comes where nobody stands. */
const freeTileBeside = ({ position, instance }: Player): Position => {
    const { x, y, level } = position;
    const taken = [
        ...activeWorld.findNearbyNpcs(position, 5, instance.instanceId),
        ...activeWorld.findNearbyPlayers(position, 5, instance.instanceId),
    ];
    const tiles = BESIDE.flatMap(dx => BESIDE.map(dy => new Position(x + dx, y + dy, level)));
    return tiles.find(at => canStandAt(instance, at) && !taken.some(other => other.position.equals(at))) ?? position.copy();
};
const meetsMadKoftik = async (player: Player): Promise<void> => {
    if (notesOf(player).metMadKoftik || stageOf(player) >= Stage.ibanIsDead || !(await waitsThere(player, 0))) {
        return;
    }
    const beside = freeTileBeside(player);
    const koftik =
        npcNear(player, KOFTIK_MAD, 2) ?? (await activeWorld.spawnNpc(KOFTIK_MAD, beside, 'SOUTH', 0, player.instance, { respawn: false }));
    void leavesLater(koftik);
    await talkToMadKoftik({ player, npc: koftik });
};
const leavesLater = async (koftik: Npc): Promise<void> => {
    await schedule(KOFTIK_STAYS);
    if (koftik.exists) {
        koftik.despawn();
    }
};

/** Each stair by the tile it stands on, and where it comes out. */
const STAIRS: Record<string, Position> = {
    '2150,4545': new Position(2336, 9794, 0),
    '2112,4729': new Position(2305, 9915, 0),
    '2336,9793': new Position(2150, 4546, 1),
    '2304,9915': new Position(2113, 4729, 1),
};
export const climbsStairs: objectInteractionActionHandler = ({ player, object }) => {
    player.teleport(STAIRS[`${object.x},${object.y}`].copy());
};
export const descendsStairs: objectInteractionActionHandler = async action => {
    climbsStairs(action);
    await meetsMadKoftik(action.player);
};

const HOLDS = [90, 300] as const;
const LONG_JUMP = 807;
/** Where one lands among the Soulless. */
const BELOW = [new Position(2335, 9821, 0), new Position(2333, 9866, 0)];
/** The words are the films', the leap recorded six times over and alike (OSRS 2968 t5145 to t5667); the sound comes at once, as Lost City heard it on a film. */
export const leapsGap = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    let isBelow = false;
    await onObstacle(player, async () => {
        player.sendMessage('You attempt to walk over the remaining bridge...');
        await pDelay(1);
        if (!keepsFooting(player, ...HOLDS)) {
            isBelow = true;
            player.teleport(BELOW[randomBetween(0, 1)].copy());
            player.playSound('rs:sound/fall_land');
            player.sendMessage('... but you slip and tumble into the darkness.');
            player.overhead('Ouch!');
            hurt(player, shareOf(player, 25) + 4);
            return;
        }
        const { x, y, level } = player.position;
        const isAlongY = x >= object.x && x <= object.x + 2 && (y < object.y || y > object.y + 2);
        const far = (from: number, near: number): number => (from > near ? near - 1 : near + 3);
        const end = isAlongY ? new Position(x, far(y, object.y), level) : new Position(far(x, object.x), y, level);
        player.playSound('rs:sound/jump_no_land');
        await glide(player, LONG_JUMP, 20, end, 38, 67, directionOf(end.x - x, end.y - y), 2);
        player.sendMessage('... you manage to cross safely.');
    });
    if (isBelow) {
        await meetsMadKoftik(player);
    }
};

// --- The dove ---

const HAS_DOVE = 3351;
export const searchesSoullessCage = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!(await waitsThere(player, 1))) {
        return;
    }
    player.sendMessage('The man seems to be entranced.');
    if (!(await waitsThere(player, 1))) {
        return;
    }
    player.sendMessage('You search through the bottom of the cage...');
    if (!(await waitsThere(player, 1))) {
        return;
    }
    if (object.objectId === HAS_DOVE && !carries(player, Item.dove) && !isOnDoll(player, 'dove')) {
        player.sendMessage("...and find Iban's dove.");
        gives(player, Item.dove);
    } else {
        player.sendMessage('...But you find nothing.');
    }
    if (!(await waitsThere(player, 1))) {
        return;
    }
    // "Soulless" on both films
    player.sendMessage('The Soulless being bites into your arm.');
    if (!player.isItemEquipped(Item.gauntlets)) {
        player.overhead('Aaarrgghh!');
        hurt(player, 10);
        return;
    }
    if (await waitsThere(player, 1)) {
        player.sendMessage("Klank's gauntlets protect you.");
    }
};

// --- The shadow ---

const CHEST_OPEN = 378;
export const opensShadowsChest = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You attempt to open the chest...');
    if (!ALL_AMULETS.every(amulet => carries(player, amulet))) {
        player.sendMessage("But it's magically sealed.");
        return;
    }
    player.sendMessage('The three amulets glow red in your backpack...');
    if (!(await waitsThere(player, 1)) || !ALL_AMULETS.every(amulet => carries(player, amulet))) {
        return;
    }
    ALL_AMULETS.forEach(amulet => takeOne(player, amulet));
    player.sendMessage('...You place them on the chest and it opens.');
    player.playSound('rs:sound/chest_open');
    void showStage(player.instance, object, CHEST_OPEN, standsFor(10));
    // With the amulets gone it is had at once, whoever goes on their way
    if (carries(player, Item.shadow)) {
        player.sendMessage('But you find nothing.');
        return;
    }
    gives(player, Item.shadow);
    if (await waitsThere(player, 1)) {
        player.sendMessage('Inside you find a strange dark liquid.');
    }
};

// --- The ashes ---

const CLAW = { id: 187, height: 96, delay: 4 };
export const searchesTomb: objectInteractionActionHandler = async ({ player }) => {
    for (const line of ['You try to open the lid of the tomb.', 'But it refuses to open.', 'You hear a noise from below.']) {
        player.sendMessage(line);
        if (!(await waitsThere(player, 0))) {
            return;
        }
    }
    player.sendMessage('Leave me be!');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.playGraphics(CLAW);
    if (await waitsThere(player, 0)) {
        player.overhead('Aaarrgghhh');
        hurt(player, 10);
    }
};

export const fillsBucket = ({ player }: ItemOnObjectAction): void => {
    const slot = player.removeFirstItem(Item.bucket);
    if (slot !== -1) {
        player.sendMessage('You fill the bucket with dwarf brew.');
        gives(player, Item.brew);
    }
};
export const poursBrew = async ({ player }: ItemOnObjectAction): Promise<void> => {
    if (stageOf(player) !== Stage.hasDoll) {
        player.sendMessage('You consider pouring the brew over the grave...');
        if (await waitsThere(player, 2)) {
            player.sendMessage('... but it seems such a waste.');
        }
        return;
    }
    if (player.removeFirstItem(Item.brew) === -1) {
        return;
    }
    gives(player, Item.bucket);
    notes(player, { tombIsWet: true });
    player.sendMessage('You pour the strong alcohol over the tomb.');
    player.playSound('rs:sound/tap_fill');
};

const FLAMES = 3357;
const CORNER = 2;
const SIDE = 0;
/** iban_firewall_straight, all round the tomb. */
const WALL_OF_FIRE: [dx: number, dy: number, type: number, orientation: number][] = [
    [0, 0, CORNER, 3],
    [1, 0, SIDE, 3],
    [2, 0, SIDE, 3],
    [3, 0, CORNER, 2],
    [0, 1, SIDE, 0],
    [3, 1, SIDE, 2],
    [0, 2, SIDE, 0],
    [3, 2, SIDE, 2],
    [0, 3, CORNER, 0],
    [1, 3, SIDE, 1],
    [2, 3, SIDE, 1],
    [3, 3, CORNER, 1],
];
const TOMB = { x: 2356, y: 9800 };
const FLAMES_STAND = standsFor(10);
let burnsUntil = 0;
const burnsTomb = (player: Player): void => {
    if (burnsUntil > activeWorld.currentTick) {
        return;
    }
    burnsUntil = activeWorld.currentTick + FLAMES_STAND;
    for (const [dx, dy, type, orientation] of WALL_OF_FIRE) {
        const at = new Position(TOMB.x + dx, TOMB.y + dy, 0);
        const flame = { objectId: FLAMES, x: at.x, y: at.y, level: 0, type, orientation } as LandscapeObject;
        void player.instance.spawnTemporaryGameObject(flame, at, FLAMES_STAND);
    }
};
export const lightsTomb = async ({ player }: ItemOnObjectAction): Promise<void> => {
    player.sendMessage('You try to set light to the tomb.');
    if (!notesOf(player).tombIsWet) {
        player.sendMessage('But it will not light.');
        return;
    }
    player.playSound('rs:sound/fire_lit');
    player.sendMessage('It bursts into flames.');
    burnsTomb(player);
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.sendMessage('You search through the remains.');
    if (carries(player, Item.ashes) || isOnDoll(player, 'ashes')) {
        player.sendMessage('But find nothing.');
        return;
    }
    player.sendMessage("You find the ashes of Iban's corpse.");
    gives(player, Item.ashes);
};

// --- The blood ---

export const KALRAG = 'rs:kalrag';
const HIS_BROOD = 'rs:blessed_spider';
const BROOD_NEAR = 5;
const tells = async (player: Player, lines: string[]): Promise<void> => {
    for (const line of lines) {
        await activeWorld.ticks(2);
        if (!player.inWorld || isDying(player)) {
            return;
        }
        player.sendMessage(line);
    }
};
/** What the smearing is about. It is done as he falls, so that nobody loses it who runs from the brood before the last line. */
export const kalragDies: npcDeathActionHandler = ({ killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    const player = killer;
    activeWorld.npcList
        .filter(
            (npc): npc is Npc =>
                !!npc?.exists &&
                npc.key === HIS_BROOD &&
                !isDying(npc) &&
                npc.position.level === player.position.level &&
                Math.max(Math.abs(npc.position.x - player.position.x), Math.abs(npc.position.y - player.position.y)) <= BROOD_NEAR,
        )
        .forEach(spider => turnOn(spider, player, { besideOthers: true }));
    player.sendMessage('Kalrag slumps to the floor...');
    if (stageOf(player) !== Stage.hasDoll) {
        return;
    }
    const hasDoll = carries(player, Item.doll);
    const hadBlood = isOnDoll(player, 'blood');
    if (hasDoll) {
        putsOnDoll(player, 'blood');
    }
    const lines = ['Poison flows from the corpse over the soil.'];
    if (!hasDoll) {
        lines.push('It quickly seeps away into the earth.', "You dare not collect any without Iban's doll.");
    } else if (hadBlood) {
        lines.push("You have already collected Iban's blood on the doll.");
    } else {
        lines.push('You smear the doll of Iban in the poisoned blood...', 'It smells horrific.');
    }
    // Nobody waits for it: he would lie there until it is told
    void tells(player, lines);
};
