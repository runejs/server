import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { dosesIn, holding, swapsAt } from '../doses';
import {
    OLIVE_OIL,
    PERMANENT_SERUM,
    SACRED_OIL,
    SANCTITY_PER_CENT,
    SERUM,
    Stage,
    TINDERBOX,
    reach,
    stageOf,
    stateOf,
    update,
    updateVisit,
    visitOf,
} from '../stages';
import { ALTAR, ALTAR_AT, lights, templeIn } from './temple';
import { sanctityOf } from './visitors';

/** The altar in the middle of the temple, lit and used: flamtaer_temple.rs2, and OSRS 1846, t9987 to 9993 and 10205 to 10211. */
const HANDS = { id: 832, delay: 30 };
const PUTS_IN = 832;
const TAKES = 3;
const LIT = { sound: 'rs:sound/strike_and_light', heardWithin: 2 } as const;
/** 1,600 in the recording's world, where all is sixteenfold; Lost City has 160. */
const EXPERIENCE = 100;
/** UNVERIFIED (CQ-111 c): Lost City's own guess, of 256 at Firemaking 1 and 99; both tries of the recording, at 80, lit it. */
const CATCHES = { low: 100, high: 250 };

const NEEDED = 10;
const NEEDED_FOR_SERUM = 20;
/** Tenths of a per cent that go for each dose of oil. */
const OIL_COSTS = 9;

const says = (player: Player, words: string): Promise<boolean> => dialogue([player], [text => words]);

const waits = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

export const lightsAltar = async ({ player }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    if (!player.inventory.has(TINDERBOX)) {
        player.sendMessage('You need a tinderbox to light the fire altar.');
        return;
    }
    if (stageOf(player) < Stage.mayLightAltar) {
        await says(player, `You need to have repaired or reinforced the walls of the temple before you can light the sacred flame.`);
        return;
    }
    if (sanctityOf(player) < NEEDED) {
        await says(
            player,
            `You haven't sanctified enough of the temple to allow you to light the fire. Repair or reinforce the wall to increase your sanctity. You need at least 10% Sanctity to attempt to light the fire.`,
        );
        return;
    }
    const { instance } = player;
    player.sendMessage('You attempt to light the fire altar.');
    for (;;) {
        player.playAnimation(HANDS);
        if (!(await waits(player, TAKES)) || templeIn(instance).altar !== ALTAR.sanctified) {
            return;
        }
        const { low, high } = CATCHES;
        if (statRandom(player.skills.getLevel('firemaking'), low, high)) {
            break;
        }
        player.sendMessage("You don't manage to light the fire this time.");
    }
    player.sendMessage('You light the temple fire.');
    lights(instance);
    activeWorld.playLocationSound(ALTAR_AT, instance.instanceId, LIT.sound, 1, LIT.heardWithin, LIT.heardWithin);
    player.skills.addExp('firemaking', EXPERIENCE);
};

const spends = (player: Player, sanctity: number): void =>
    updateVisit(player, { sanctity: Math.max(0, visitOf(player).sanctity - sanctity) });

const mayUseFlame = async (player: Player, needed: number, tooLittle: string): Promise<boolean> => {
    if (stageOf(player) < Stage.mayLightAltar) {
        await says(player, `You need to have repaired or reinforced the walls of the temple before you can use the sacred flame.`);
        return false;
    }
    if (sanctityOf(player) < needed) {
        await says(player, tooLittle);
        return false;
    }
    return true;
};

const holdsInFlame = (player: Player, slot: number, itemKey: string): void => {
    swapsAt(player, slot, itemKey);
    player.playSound('rs:sound/oil_pour');
    player.playAnimation(PUTS_IN);
};

export const sanctifiesOil = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    const isFit = await mayUseFlame(
        player,
        NEEDED,
        `You need to increase your sanctity to at least 10% before you can use the sacred flame. Using the sacred flame reduces your sanctity.`,
    );
    const slot = player.inventory.findIndex(item.itemId);
    if (!isFit || slot === -1) {
        return;
    }
    const doses = dosesIn(OLIVE_OIL, item.itemId);
    holdsInFlame(player, slot, holding(SACRED_OIL, doses));
    player.sendMessage('You carefully sanctify the oil in the sacred flame.');
    spends(player, (OIL_COSTS * doses * SANCTITY_PER_CENT) / 10);
    reach(player, Stage.hasSacredOil);
};

/**
 * "20%" in RuneScape's transcript, word for word, and "at least 20%" in its wiki on 8 September 2007; Lost City's film of 2004 has "%20". Told so the
 * first time alone (Lost City), and ever after in a line, whose "serum" is ours: Lost City says the oil there too, RuneScape
 * "the serum" once it is done.
 */
export const sanctifiesSerum = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    const isFit = await mayUseFlame(
        player,
        NEEDED_FOR_SERUM,
        `You need to increase your sanctity to 20% before you can use the sacred flame for this purpose. Using the sacred flame reduces your sanctity.`,
    );
    const slot = player.inventory.findIndex(item.itemId);
    if (!isFit || slot === -1) {
        return;
    }
    const permanent = holding(PERMANENT_SERUM, dosesIn(SERUM, item.itemId));
    holdsInFlame(player, slot, permanent);
    spends(player, NEEDED_FOR_SERUM * SANCTITY_PER_CENT);
    if (stateOf(player).hasMadePermanentSerum) {
        player.sendMessage('You carefully sanctify the serum in the sacred flame.');
        return;
    }
    update(player, { hasMadePermanentSerum: true });
    await dialogue([player], [item => [permanent, `You sanctify serum 207 in the sacred flame and rename it to serum 208.`]]);
};
