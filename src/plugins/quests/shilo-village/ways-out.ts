import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { endsAt, isWithUs } from '@plugins/skills/agility/held';
import { Glide, Sound, glide, hurt, keepsFooting, pDelay, tick, walkOver } from '@plugins/skills/agility/obstacles';
import { GOING_UNDER, SWIMMING, WATERSPLASH } from '@plugins/skills/agility/shortcut-moves';
import type { LandscapeObject } from '@runejs/filestore';
import { notes, notesOf, says } from './stages';

/** The two ways out of Ah Za Rhoon, by raft and by the waterfall's ledge: quest_zombiequeen.rs2 (`zqtableraft`, `zqwaterfallrocks`). */

// The table, and the raft made of it

const CRUDE_RAFT = 2227;
const BROKEN_RAFT = 1988;
const STUMBLES = 764;
const puts = (player: Player, objectId: number, [x, y]: readonly [number, number], orientation: number, ticks: number): (() => void) => {
    const { instance } = player;
    const raft = { objectId, x, y, level: 0, type: 10, orientation } as LandscapeObject;
    instance.spawnGameObject(raft);
    let isThere = true;
    const takesAway = (): void => {
        if (isThere) {
            isThere = false;
            instance.despawnGameObject(raft);
        }
    };
    void activeWorld.ticks(ticks).then(takesAway);
    return takesAway;
};

const PUSHED_OFF = [2897, 9373] as const;
/** Two ticks at each, along the river underground. */
const DOWNSTREAM = [
    { at: [2892, 9361], turned: 0, says: 'Weeeeeeee!' },
    { at: [2902, 9351], turned: 1 },
    { at: [2918, 9350], turned: 1, says: 'Weeeeeeee!' },
    { at: [2927, 9351], turned: 1 },
] as const;
const AT_THE_FALL = [2935, 9351] as const;
const THROUGH_THE_FALL = [2941, 9351] as const;
const SEES_THE_FALL = { from: new Position(2928, 9351, 0), height: 550, to: new Position(2951, 9351, 0), heightTo: 20 };
/** In the lake above, from where the current takes them two tiles on. */
const ON_THE_LAKE = 2929;
const LAKE_Y = 2949;
/** Lost City leaves one on the last tile of water before it. */
const ASHORE = new Position(2931, 2953, 0);

const goesByRaft = (player: Player): Promise<void> => {
    let takesAway = (): void => undefined;
    const isOn = ([x, y]: readonly [number, number], turned: number, ticks = 3): void => {
        takesAway();
        takesAway = puts(player, CRUDE_RAFT, [x, y], turned, standsFor(ticks));
        player.appearAt(new Position(x, y, 0));
    };
    const { outgoingPackets } = player;
    return endsAt(
        player,
        ASHORE,
        async () => {
            player.sendMessage('You place it carefully on the water!');
            outgoingPackets.shakeCamera(4, 0, 20, 5);
            outgoingPackets.shakeCamera(1, 0, 20, 4);
            isOn(PUSHED_OFF, 0, 7);
            await pDelay(1);
            player.sendMessage('You board the raft!');
            await pDelay(1);
            player.sendMessage('You push off!');
            await pDelay(1);
            for (const stretch of DOWNSTREAM) {
                if ('says' in stretch) {
                    player.forceChat(stretch.says);
                }
                isOn(stretch.at, stretch.turned);
                await pDelay(1);
            }
            player.sendMessage('You come to a huge waterfall...');
            player.forceChat('* Uh oh! *');
            isOn(AT_THE_FALL, 1);
            outgoingPackets.snapCameraTo(SEES_THE_FALL.from, SEES_THE_FALL.height, 100, 100);
            outgoingPackets.turnCameraTowards(SEES_THE_FALL.to, SEES_THE_FALL.heightTo, 100, 100);
            await pDelay(1);
            player.sendMessage('...And plough through it!');
            isOn(THROUGH_THE_FALL, 1);
            await pDelay(1);

            takesAway();
            outgoingPackets.resetCamera();
            player.appearAt(new Position(ON_THE_LAKE, LAKE_Y, 0));
            player.face(new Position(ON_THE_LAKE + 8, LAKE_Y, 0), false, false, false);
            await tick();
            isOn([ON_THE_LAKE + 1, LAKE_Y], 1);
            await pDelay(1);
            isOn([ON_THE_LAKE + 2, LAKE_Y], 1, 8);
            await tick();
            player.sendMessage('The raft soon breaks up.');
            takesAway();
            puts(player, BROKEN_RAFT, [ON_THE_LAKE + 2, LAKE_Y], 1, standsFor(2));
            await glide(player, STUMBLES, 5, new Position(ON_THE_LAKE + 2, LAKE_Y + 1, 0), 6, 30, Glide.EAST, 0);
            player.playSound(Sound.POOL_PLOP);
            player.instance.playGraphic(player.position, WATERSPLASH);
            puts(player, BROKEN_RAFT, [ON_THE_LAKE + 3, LAKE_Y + 1], 1, standsFor(2));
            player.overrideStance(SWIMMING);
            await tick();
            await walkOver(player, 0, 1);
            puts(player, BROKEN_RAFT, [ON_THE_LAKE + 4, LAKE_Y + 2], 1, standsFor(10));
            await walkOver(player, 0, 2);
            player.overrideStance(null);
        },
        () => {
            takesAway();
            player.overrideStance(null);
            player.skills.addExp('crafting', 3);
        },
    );
};

export const looksAtTable: objectInteractionActionHandler = ({ player }) =>
    void says(player, `This table might be useful with some adjustment.`);

/** Lost City has one pair of odds for all three. */
const MAKES = [125, 250] as const;
export const worksOnTable: objectInteractionActionHandler = async ({ player }) => {
    if (notesOf(player).usedTable) {
        await says(player, `There isn't enough wood left in this table to make anything!`);
        return;
    }
    let makes: 'ladder' | 'raft' | 'pole' | undefined;
    await dialogue(
        [player],
        [
            text =>
                `You may be able to turn this dilapidated table into something that could help you to get out of this place. What would you like to try and turn this table into?`,
            options => [
                `A ladder`,
                [execute(() => (makes = 'ladder'))],
                `A crude raft`,
                [execute(() => (makes = 'raft'))],
                `A pole vault`,
                [execute(() => (makes = 'pole'))],
            ],
        ],
    );
    if (!makes) {
        return;
    }
    const isSkilful = statRandom(player.skills.getLevel('crafting'), ...MAKES);
    if (makes !== 'raft' && isSkilful) {
        if (makes === 'ladder') {
            player.skills.addExp('crafting', 0.5);
        }
        await says(player, `Your experience in crafting tells you that there isn't enough wood to complete this task.`);
        return;
    }
    notes(player, { usedTable: true });
    if (!isSkilful) {
        await says(
            player,
            `You happily start hacking away at the table but realise that you won't have enough wood to properly finish the item off!`,
        );
        player.forceChat('Oops! Not enough wood left to do anything else with the table!');
        return;
    }
    await says(
        player,
        `You see that this table already looks very sea worthy it takes virtually no time at all to help fix it into a crude raft.`,
    );
    if (isWithUs(player)) {
        await goesByRaft(player);
    }
};

// The ledge by the waterfall

export const looksAtFall: objectInteractionActionHandler = ({ player }) =>
    void says(
        player,
        `There is a huge cascading waterfall in front of you, the roar of the water is quite loud. To the east you can see what looks like a trecherous pathway, it might lead outside.`,
    );

/** Along the river, by the bank one is on. `side` is where the rock is. */
const LEDGE = {
    south: {
        side: -1,
        steps: 753,
        stance: scriptedStance(757, 756),
        thrownTo: new Position(2928, 2950, 0),
        washed: 1,
        outside: new Position(2928, 2947, 0),
        ashore: new Position(2932, 2953, 0),
    },
    north: {
        side: 1,
        steps: 752,
        stance: scriptedStance(755, 754),
        thrownTo: new Position(2928, 2948, 0),
        washed: -1,
        outside: new Position(2928, 2951, 0),
        ashore: new Position(2932, 2945, 0),
    },
} as const;
const THE_RIVER = 9351;
const FALLS_OFF = 760;
const LEDGE_HOLDS = [75, 250] as const;

const edgesAlong = async (player: Player): Promise<void> => {
    const ledge = player.position.y < THE_RIVER ? LEDGE.south : LEDGE.north;
    const isSteady = keepsFooting(player, ...LEDGE_HOLDS);
    const { outside } = ledge;
    const beside = new Position(outside.x + 1, outside.y + ledge.side, 0);
    await endsAt(
        player,
        isSteady ? beside : ledge.ashore,
        async () => {
            player.sendMessage('You start carefully edging along the slippery path...');
            player.playAnimation(ledge.steps);
            player.overrideStance(ledge.stance);
            await walkOver(player, 2, 0);
            await tick();
            if (isSteady) {
                player.sendMessage('You climb your way out of the cavern into the heat of the Jungle.');
                player.skills.addExp('agility', 0.5);
                await walkOver(player, 2, 0);
                player.teleport(outside.copy());
                await tick();
                return;
            }
            player.sendMessage('You fall!');
            player.overrideStance(GOING_UNDER);
            player.playSound(Sound.POOL_PLOP);
            const { x, y } = player.position;
            // Into the river, which the cache has on this side of the ledge; Lost City's falls into the rock
            const into = new Position(x, y - ledge.side, 0);
            player.instance.playGraphic(into, WATERSPLASH, 0, 3);
            await glide(player, FALLS_OFF, 30, into, 31, 46, Glide.EAST, 0);
            player.forceChat('Arrgghhhh!');
            await walkOver(player, 2, 0);
            await tick();
            player.sendMessage(`You're pumelled as the thrashing water throws`);
            player.sendMessage('you against the rocks.');
            player.teleport(ledge.thrownTo.copy());
            await walkOver(player, 2, 0);
            player.overrideStance(SWIMMING);
            await walkOver(player, 2, ledge.washed);
            await walkOver(player, 0, ledge.washed);
            player.overrideStance(null);
            await walkOver(player, 0, ledge.washed);
            await tick();
        },
        () => {
            player.overrideStance(null);
            if (!isSteady) {
                hurt(player, Math.floor((maxHitpointsOf(player) * 30) / 100) + 1);
                hurt(player, 2);
            }
        },
    );
};

export const followsLedge: objectInteractionActionHandler = async ({ player }) => {
    let goes = false;
    await dialogue(
        [player],
        [
            text =>
                `You see a huge waterfall blocking your path. The path leads on through the cascading waterfall, but it looks quite dangerous. Would you like to try and follow the path?`,
            options =>
                titled('Follow the path?', [
                    `Yes, I'll follow the path.`,
                    [execute(() => (goes = true))],
                    `No, I'll look for another exit.`,
                    [text => `You decide to have another look around. And see if you can find a better way to get out.`],
                ]),
        ],
    );
    if (goes && isWithUs(player)) {
        await edgesAlong(player);
    }
};
