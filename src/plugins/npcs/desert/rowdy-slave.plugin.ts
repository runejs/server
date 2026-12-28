import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { isPlayer } from '@engine/world/actor/util';
import { dropFor } from '@plugins/combat/core/drop-for';
import { turnOn } from '@plugins/combat/core/turn-on';
import { pick } from '@plugins/npcs/by-itself';

/**
 * The rowdy slave of the Desert Mining Camp loses what his killer does not carry of a slave's clothes (Lost City 377's mining_slave.rs2). Tip.it's
 * page of 12 October 2006 has "Bones, Slave boots" for certain, as somebody finds it who has the rest.
 */
const CLOTHES: [itemKey: string, called: string][] = [
    ['rs:slave_shirt', 'shirt'],
    ['rs:slave_robe', 'robe'],
    ['rs:slave_boots', 'boots'],
];

const loseClothes: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    for (const [itemKey, called] of CLOTHES.filter(([key]) => !killer.inventory.has(key))) {
        dropFor(npc, killer, itemKey);
        killer.sendMessage(`The slave drops his ${called}.`);
    }
};

/** Spoken to, he wants a fight (Old School's transcript; Lost City has the same five). */
const SPOILS_FOR_FIGHT = [
    `Hey, you're in for a good beating!`,
    `I'm gonna teach you some respect!`,
    'Oi! Are you looking at me!',
    `Oi! I'm gonna give you some trouble!`,
    'You wanna piece of me?',
];
const picksFight = ({ player, npc }: NpcInteractionAction): void => {
    npc.say(pick(SPOILS_FOR_FIGHT));
    turnOn(npc, player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:rowdy_slave',
    hooks: [
        { type: 'npc_death', npcs: 'rs:rowdy_slave', handler: loseClothes },
        {
            type: 'npc_interaction',
            npcs: 'rs:rowdy_slave',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: picksFight,
        },
    ],
};

export default plugin;
