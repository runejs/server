import type { AreaEnterAction } from '@engine/action/pipe/area-enter.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { lightsOn } from '@plugins/items/light-sources';
import { Mood } from '@plugins/quests/mesanim';
import { SKAVID_MAP, holds } from './things';

/** The ways under the ogres' land: the skavids' six caves, Toban's tunnel and the hole into Yanille. quest_itwatchtower.rs2. */
type Tile = readonly [x: number, y: number];
interface Mouth {
    outside: number;
    inside: number;
    goesIn: Tile;
    comesOut: Tile;
}
const MOUTHS: readonly Mouth[] = [
    { outside: 2805, inside: 2817, goesIn: [2498, 9418], comesOut: [2562, 3024] },
    { outside: 2806, inside: 2818, goesIn: [2532, 9469], comesOut: [2524, 3070] },
    { outside: 2807, inside: 2819, goesIn: [2518, 9455], comesOut: [2540, 3054] },
    { outside: 2808, inside: 2820, goesIn: [2498, 9451], comesOut: [2553, 3054] },
    { outside: 2809, inside: 2821, goesIn: [2504, 9441], comesOut: [2552, 3034] },
    { outside: 2810, inside: 2822, goesIn: [2522, 9411], comesOut: [2529, 3013] },
];
/** Whoever goes in without a map comes out of another cave. */
const LOST: Record<number, Tile> = {
    2805: [2523, 3070],
    2806: [2540, 3055],
    2807: [2553, 3055],
    2808: [2552, 3034],
    2809: [2563, 3024],
    2810: [2523, 3070],
};
export const CAVE_MOUTHS = MOUTHS.map(({ outside }) => outside);
export const CAVE_EXITS = MOUTHS.map(({ inside }) => inside);
const goesTo = (player: Player, [x, y]: Tile): void => {
    player.teleport(new Position(x, y, 0));
};

/** Without a light all six lead among the rocks, where a rope hangs somewhere. */
const DARK: Tile = [2505, 9460];
export const ROPE_OUT = 2825;
export const NEAR_ROPE: Area = { x: 2531, y: 9420, w: 11, h: 11, level: 0 };
const groping = new WeakSet<Player>();

export const entersCave = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!holds(player, SKAVID_MAP)) {
        player.sendMessage(`There's no way I can find my way through without a map of some kind.`);
        goesTo(player, LOST[object.objectId]);
        return;
    }
    if (lightsOn(player).length === 0) {
        goesTo(player, DARK);
        groping.add(player);
        await dialogue(
            [player],
            [
                player => [
                    Mood.shock,
                    `Oh my! It's dark!\nAll I can see are lots of rocks on the floor.\nI suppose I better search them for a way out.`,
                ],
            ],
        );
        return;
    }
    player.sendMessage('You enter the cave...');
    goesTo(player, MOUTHS.find(({ outside }) => outside === object.objectId)!.goesIn);
};
export const leavesCave = ({ player, object }: ObjectInteractionAction): void => {
    groping.delete(player);
    goesTo(player, MOUTHS.find(({ inside }) => inside === object.objectId)!.comesOut);
};
export const searchesRock = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('You search the rock.');
    player.sendMessage(`There's nothing here.`);
};
export const findsRope = ({ player }: AreaEnterAction): void => {
    if (groping.delete(player)) {
        player.sendMessage('You find a rope!');
    }
};
const OUT_AGAIN: Tile = [2540, 3054];
export const climbsRopeOut = async ({ player }: ObjectInteractionAction): Promise<void> => {
    groping.delete(player);
    goesTo(player, OUT_AGAIN);
    await dialogue([player], [player => [Mood.shock, `Phew! At last I'm out...\nNext time I will take some light!`]]);
};
/** The way out of the shamans' enclave, whose gates stay shut, comes up at the same cave. */
export const leavesEnclave = ({ player }: ObjectInteractionAction): void => goesTo(player, OUT_AGAIN);

export const climbsIntoYanille = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('You enter the tunnel.');
    player.sendMessage(`So that's how the skavids are getting into Yanille!`);
    goesTo(player, [2585, 3108]);
    player.skills.addExp('agility', 4);
};

export const entersTobansTunnel = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You enter the cave.');
    goesTo(player, [2576, 3029]);
    await dialogue([player], [player => [Mood.shock, `Wow! That tunnel went a long way.`]]);
};
export const leavesToban = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('You climb down the ladder.');
    goesTo(player, [2500, 2988]);
};
