import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Direction } from '@engine/world/direction';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';

/**
 * The Ranging Guild's four towers: three archers on each, who shoot at whoever is up on the central tower, where an advisor for each tells
 * how it stands. Lost City 377's ranging_guild_tower.rs2; the shouts and when they come are the OSRS wiki's transcript's too, and tip.it
 * has the archers in October 2006, by tower, with their arrows (monsters 610 to 613).
 */
interface Tower {
    name: string;
    archer: string;
    at: { x: number; y: number }[];
    face: Direction;
}

const TOWERS: Record<string, Tower> = {
    'rs:tower_advisor': { name: 'north', archer: 'rs:tower_archer', at: [2667, 2668, 2669].map(x => ({ x, y: 3441 })), face: 'SOUTH' },
    'rs:tower_advisor:685': {
        name: 'east',
        archer: 'rs:tower_archer:689',
        at: [3427, 3428, 3429].map(y => ({ x: 2681, y })),
        face: 'WEST',
    },
    'rs:tower_advisor:686': {
        name: 'south',
        archer: 'rs:tower_archer:690',
        at: [2667, 2668, 2669].map(x => ({ x, y: 3415 })),
        face: 'NORTH',
    },
    'rs:tower_advisor:687': {
        name: 'west',
        archer: 'rs:tower_archer:691',
        at: [3427, 3428, 3429].map(y => ({ x: 2655, y })),
        face: 'EAST',
    },
};
const ADVISORS = Object.keys(TOWERS);
const ARCHERS = Object.values(TOWERS).map(({ archer }) => archer);
const TOP = 2;
const ROAMS = 1;
/**
 * Where the ladder to the central tower's top sets one down, there and below.
 *
 * UNVERIFIED (CB-68): that one is up at once, without a hand on the ladder, is Lost City's script for these two.
 */
const LADDER = { x: 2667, y: 3429 };
/** The central tower's top, the advisors at its sides. */
const CENTRAL_TOWER: Area = { x: 2664, y: 3424, w: 9, h: 9, level: TOP };

/**
 * From the last of a tower's archers gone to the next three.
 *
 * UNVERIFIED (CB-68): the 30 ticks are Lost City's, and so is that none comes before all three are dead. There they come when somebody
 * climbs up, and go after 500 ticks; here they are always on their towers, as the shout on climbing up has it. A film of a tower cleared
 * would settle it.
 */
const REINFORCED_AFTER = 30;

const inTheInstanceOf = ({ instance }: Npc | Player, keys: string[]): Npc[] =>
    activeWorld.npcList.filter(npc => npc?.exists && keys.includes(npc.key) && npc.instance === instance);

const man = async ({ archer, at, face }: Tower, advisor: Npc): Promise<void> => {
    for (const { x, y } of at) {
        await activeWorld.spawnNpc(archer, new Position(x, y, TOP), face, ROAMS, advisor.instance, { respawn: false });
    }
};

const advisorComes: npcInitActionHandler = ({ npc }) => {
    void man(TOWERS[npc.key], npc);
};

/** The archers whose end has been told of: several may go in one tick, each while the others still lie there. */
const gone = new WeakSet<Npc>();

const archerGone: npcDeathActionHandler = ({ npc }) => {
    gone.add(npc);
    const others = inTheInstanceOf(npc, [npc.key]).filter(other => !gone.has(other));
    const advisor = inTheInstanceOf(npc, ADVISORS).find(({ key }) => TOWERS[key].archer === npc.key);
    if (others.length > 0 || !advisor) {
        return;
    }
    const tower = TOWERS[advisor.key];
    advisor.say(`The ${tower.name} tower is defeated! Hurray!`);
    // Not awaited: the last archer is still to be taken away
    void activeWorld.ticks(REINFORCED_AFTER).then(async () => {
        if (advisor.exists) {
            await man(tower, advisor);
            advisor.say(`The ${tower.name} tower has received reinforcements, kill them quickly!`);
        }
    });
};

const climb =
    (way: 'up' | 'down'): objectInteractionActionHandler =>
    ({ player }) => {
        player.sendMessage(`You climb ${way} the ladder.`);
        player.teleport(new Position(LADDER.x, LADDER.y, way === 'up' ? TOP : 0));
    };

const comesUp: areaEnterActionHandler = ({ player }) => {
    for (const advisor of inTheInstanceOf(player, ADVISORS)) {
        const { name, archer } = TOWERS[advisor.key];
        if (inTheInstanceOf(advisor, [archer]).length > 0) {
            advisor.say(`The ${name} tower is occupied, get them!`);
        }
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:ranging_guild_towers',
    hooks: [
        { type: 'npc_init', npcs: ADVISORS, handler: advisorComes },
        { type: 'npc_death', npcs: ARCHERS, handler: archerGone },
        { type: 'area_enter', areas: CENTRAL_TOWER, handler: comesUp },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2511',
            options: 'climb-up',
            walkTo: true,
            scriptArriveDelay: true,
            handler: climb('up'),
        },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/2512',
            options: 'climb-down',
            walkTo: true,
            scriptArriveDelay: true,
            handler: climb('down'),
        },
    ],
};

export default plugin;
