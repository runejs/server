import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { tabIndex } from '@engine/interface/interface-state';
import { randomBetween } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onTheirTurn, stepThrough } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { oneOf } from '@plugins/random-events/core/rewards';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { earnTokens } from './tokens';

/**
 * Gamfred's catapult and the big shield it is met with (Jagex's manual, article 2626). It shoots every eight ticks at the target in front
 * of it, whoever stands there, and who does is judged as the next shot goes off: fourteen shots recorded, five of them taken (OSRS 2262,
 * t882 to t992).
 */
export type Defence = 'magic' | 'stab' | 'blunt' | 'slash';

/** By the number each has in the variable the shield's window reads (2247). */
const DEFENCES: Defence[] = ['magic', 'stab', 'blunt', 'slash'];
const DEFENCE_VARBIT = 2247;

interface Shot {
    name: string;
    /** Which defence turns it aside: the poster on the wall says so. */
    by: Defence;
    /** The catapult with this in it, and what flies. */
    loaded: number;
    flies: number;
    parried: number;
    missed: number;
    leaves: string;
    lands: string;
}
export const SHOTS: Shot[] = [
    {
        name: 'spiky ball',
        by: 'stab',
        loaded: 15617,
        flies: 679,
        parried: 4169,
        missed: 4173,
        leaves: 'rs:sound/warguild_catapult_ball',
        lands: 'rs:sound/warguild_catapult_defend_ball',
    },
    {
        name: 'flung anvil',
        by: 'blunt',
        loaded: 15619,
        flies: 680,
        parried: 4168,
        missed: 4172,
        leaves: 'rs:sound/warguild_catapult_anvil',
        lands: 'rs:sound/warguild_catapult_defend_anvil',
    },
    {
        name: 'slashing blades',
        by: 'slash',
        loaded: 15620,
        flies: 681,
        parried: 4170,
        missed: 4174,
        leaves: 'rs:sound/warguild_catapult_blades',
        lands: 'rs:sound/warguild_catapult_defend_blades',
    },
    {
        name: 'magic missile',
        by: 'magic',
        loaded: 15618,
        flies: 682,
        parried: 4171,
        missed: 4175,
        leaves: 'rs:sound/warguild_catapult_missile',
        lands: 'rs:sound/warguild_catapult_defend_missile',
    },
];

const FLOOR = 1;
const CATAPULT: LandscapeObject = { objectId: 15616, x: 2840, y: 3552, level: FLOOR, type: 10, orientation: 0 };
const CATAPULT_AT = new Position(CATAPULT.x, CATAPULT.y, FLOOR);
const MOUTH = new Position(2842, 3554, FLOOR);
const TARGET_AT = new Position(2842, 3545, FLOOR);
export const TARGET: Area = { x: 2842, y: 3545, w: 1, h: 1, level: FLOOR };
const FLIGHT = { from: 62, to: 37, leaves: 80, lands: 270, slope: 25, along: 0 };
/** Empty again so long after the shot, and the next so long after that. */
const EMPTY_AFTER = 6;
const NEXT_AFTER = 2;
const LEAVING = { reaches: 15, within: 10 };
const LANDING = { reaches: 10, within: 5 };

/** From where it can be seen: fifteen tiles about its room. */
export const SEES_CATAPULT: Area = { x: 2825, y: 3530, w: 35, h: 42, level: FLOOR };

export const SHIELD = 'rs:defensive_shield';
const SHIELD_WINDOW = 411;
/** The window's four rows, by their lines of text: the boxes about them are layers, and a client tells of no click on one. */
const ROWS: Record<number, Defence> = {
    9: 'stab',
    10: 'blunt',
    11: 'slash',
    12: 'magic',
};
export const DEFENCE_BUTTONS = { widgetId: SHIELD_WINDOW, buttonIds: Object.keys(ROWS).map(Number) };
export const DEFENCE_POSTER = 'rs:object/15657';
export const DEFENCE_POSTER_WINDOW = 410;

const CHOSEN = 'warriorsGuildDefence';
/** Kept from one visit to the next: whoever was recorded still had their last visit's. */
export const defenceOf = (player: Player): Defence => (player.savedMetadata[CHOSEN] as Defence | undefined) ?? DEFENCES[0];
const showDefence = (player: Player): void => setVarbit(player, DEFENCE_VARBIT, DEFENCES.indexOf(defenceOf(player)));
export const choosesDefence: buttonActionHandler = ({ player, buttonId }) => {
    player.savedMetadata[CHOSEN] = ROWS[buttonId];
    showDefence(player);
};

const isOnTarget = (player: Player): boolean => areaContains(TARGET, player.position);
const wearsShield = (player: Player): boolean => player.isItemEquipped(gameId(SHIELD));

setEquipRule('warriors-guild-shield', (player, item) => {
    if (item.key !== SHIELD) {
        return undefined;
    }
    if (!isOnTarget(player)) {
        return ["You may not equip this shield outside the target area in the Warriors' Guild."];
    }
    // UNVERIFIED (WG-24): the words, 2009scape's; that both hands must be free Gamfred says himself. A film of it would settle them
    return player.getEquippedItem('main_hand') ? ['You will need to make sure your sword hand is free to equip this shield.'] : undefined;
});

/** The tabs that go while the shield is held: quests, inventory, prayers, spells, logout, settings and emotes. */
const TABS_GONE = [
    tabIndex.quests,
    tabIndex.inventory,
    tabIndex.prayers,
    tabIndex.spells,
    tabIndex.logout,
    tabIndex.emotes,
    tabIndex.settings,
];

/** Whose tabs are gone. */
const tabless = new WeakSet<Player>();

/** The shield is held up: its window takes the place of what is worn. */
export const shieldUp: equipmentChangeActionHandler = ({ player }) => {
    showDefence(player);
    tabless.add(player);
    TABS_GONE.forEach(tab => player.outgoingPackets.sendTabWidget(tab, null));
    player.outgoingPackets.sendTabWidget(tabIndex.equipment, SHIELD_WINDOW);
};

const givesTabsBack = (player: Player): void => {
    if (tabless.delete(player)) {
        [...TABS_GONE, tabIndex.equipment].forEach(tab => player.setSidebarWidget(tab, player.sidebarWidget(tab)));
    }
};

const lowerShield = (player: Player): void => {
    if (!wearsShield(player)) {
        return;
    }
    player.equipment.remove(equipmentIndex('off_hand'));
    void player.equipmentEvent(gameId(SHIELD), 'unequip', 'off_hand');
    giveOrDrop(player, { itemId: gameId(SHIELD), amount: 1 });
    player.playSound('rs:sound/equip_shield');
    player.equipmentChanged();
};

/** Off the target it comes down by itself, whichever way they went. */
export const leavesTarget: areaLeaveActionHandler = ({ player }) => {
    lowerShield(player);
    // Those of one who died there too, who has no shield on any more
    givesTabsBack(player);
};

const JUMPS_TO = new Position(2843, 3546, FLOOR);
/** Whoever has no shield up jumps clear, a step in the tick of the line (recorded, OSRS 2262 t904), and is told off for it. */
const dodges = async (player: Player): Promise<void> => {
    try {
        await onTheirTurn(player);
    } catch {
        // Gone from the world
        return;
    }
    if (!isOnTarget(player)) {
        return;
    }
    player.sendMessage('You dodge out of the way of the missile.');
    stepThrough(player, JUMPS_TO);
    void dialogue(
        [player, { npc: 'rs:gamfred', key: 'gamfred' }],
        [
            gamfred => [
                Mood.shock,
                `Watch out! You'll need to equip the shield as soon as you're on the target spot else you could get hit! Speak to me to get one, and make sure both your hands are free to equip it.`,
            ],
        ],
    );
};

const EXPERIENCE = 10;
/**
 * What a shot that gets through does.
 *
 * UNVERIFIED (WG-O3): that it is never more than 5. Recorded are 2, 2, 2 and 4; a film with more of them would settle it.
 */
const HURTS: [number, number] = [1, 5];

const isMet = (player: Player, shot: Shot): void => {
    if (!wearsShield(player)) {
        void dodges(player);
        return;
    }
    activeWorld.playLocationSound(TARGET_AT, player.instance.instanceId, shot.lands, 1, LANDING.reaches, LANDING.within);
    if (defenceOf(player) === shot.by) {
        // UNVERIFIED (WG-27): these words are 2009scape's. A film of a shot turned aside would settle them
        player.sendMessage(`You successfully defend against the ${shot.name}.`);
        player.playAnimation(shot.parried);
        player.skills.addExp('defence', EXPERIENCE);
        earnTokens(player, 1);
        return;
    }
    player.sendMessage(`You fail defending against the ${shot.name}.`);
    player.playAnimation(shot.missed);
    dealDamage(player, { damage: randomBetween(...HURTS) });
};

const world = () => activeWorld.globalInstance;
const near = (area: Area): Player[] =>
    activeWorld.playerList.filter(
        player => player && !player.hasLeft && player.instance === world() && areaContains(area, player.position),
    );

const shoots = async (shot: Shot): Promise<void> => {
    const loaded = { ...CATAPULT, objectId: shot.loaded };
    await world().replaceGameObject(loaded, CATAPULT);
    activeWorld.playLocationSound(CATAPULT_AT, world().instanceId, shot.leaves, 1, LEAVING.reaches, LEAVING.within);
    for (const player of near(SEES_CATAPULT)) {
        player.outgoingPackets.sendProjectile(
            MOUTH,
            TARGET_AT.x - MOUTH.x,
            TARGET_AT.y - MOUTH.y,
            shot.flies,
            FLIGHT.from,
            FLIGHT.to,
            FLIGHT.lands,
            0,
            FLIGHT.leaves,
            FLIGHT.slope,
            FLIGHT.along,
        );
    }
    await activeWorld.ticks(EMPTY_AFTER);
    await world().replaceGameObject(CATAPULT, loaded);
    await activeWorld.ticks(NEXT_AFTER);
    near(TARGET).forEach(player => isMet(player, shot));
};

/** What comes after a shot: any of the other three. Recorded, 462 shots follow another and none is the same again (OSRS 3150, 2262 and 1698). */
export const shotAfter = (last: Shot | null): Shot => oneOf(SHOTS.filter(shot => shot !== last));

/** It goes on for as long as there is anybody to see it. */
let shooting = false;
let lastShot: Shot | null = null;
const play = async (): Promise<void> => {
    if (shooting) {
        return;
    }
    shooting = true;
    try {
        while (near(SEES_CATAPULT).length > 0) {
            lastShot = shotAfter(lastShot);
            await shoots(lastShot);
        }
    } catch (error) {
        logger.error("Error in the Warriors' Guild's catapult", error);
    } finally {
        shooting = false;
    }
};

export const seesCatapult: areaEnterActionHandler = () => {
    void play();
};
/** Whoever left the world on the target comes back to it without the shield up. */
export const logsInUpstairs: playerInitActionHandler = ({ player }) => {
    lowerShield(player);
    if (areaContains(SEES_CATAPULT, player.position)) {
        void activeWorld.ticks(1).then(play);
    }
};

export const readDefencePoster: objectInteractionActionHandler = ({ player }) => {
    player.interfaceState.openWidget(DEFENCE_POSTER_WINDOW, { slot: 'screen' });
};
