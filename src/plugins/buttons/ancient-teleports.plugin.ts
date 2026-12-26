import type { ButtonAction } from '@engine/action/pipe/button.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { landingAround } from '@engine/world/map/landing';
import { Position } from '@engine/world/position';
import { spellbookOf } from '@plugins/combat/core/spellbook';
import { ANCIENT_SPELLBOOK_WIDGET, type CombatSpell, canCast, consumeRunes } from '@plugins/combat/core/spells';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import { serverConfig } from '@server/game/game-server';
import { type TeleportLook, keptFromTeleporting, leaveByTeleport, teleportTurn } from './magic-teleports.plugin';

/**
 * The Ancient Magicks' eight teleports (18 April 2005). The levels, the runes and their numbers are the 435 spellbook's own
 * (interface 193), and Jagex's Knowledge Base has the levels and the places (article 2316, 14 July 2006); the experience is
 * the RuneScape wiki's, ten over the level for each. What keeps a player from any other teleport keeps them from these.
 */
interface AncientTeleport {
    button: number;
    level: number;
    runes: Record<string, number>;
    /** The middle of the five tiles by five it lands on. */
    centre: Position;
}

const LANDING_RADIUS = 2;
const EXPERIENCE_OVER_LEVEL = 10;

/**
 * UNVERIFIED (CW-67): the middles are the OSRS wiki's squares, moved the tile it takes for the 16 recorded landings to fit:
 * Paddewwa (two landings), Senntisten (three), Kharyrll (ten) and Lassar (one). The four in the Wilderness are not recorded.
 *
 * UNVERIFIED (CW-69): that Kharyrll is open. It lands in Canifis, which has no way out on foot below 65 Agility until Priest in
 * Peril is built; in 2006 whoever had the book had been through that quest. Who comes by magic goes by magic, there is a bank,
 * and a death leads home.
 */
const TELEPORTS: Record<string, AncientTeleport> = {
    paddewwa: {
        button: 179,
        level: 54,
        runes: { 'rs:law_rune': 2, 'rs:fire_rune': 1, 'rs:air_rune': 1 },
        centre: new Position(3097, 9882),
    },
    senntisten: { button: 189, level: 60, runes: { 'rs:law_rune': 2, 'rs:soul_rune': 1 }, centre: new Position(3321, 3336) },
    kharyrll: { button: 197, level: 66, runes: { 'rs:law_rune': 2, 'rs:blood_rune': 1 }, centre: new Position(3494, 3473) },
    lassar: { button: 205, level: 72, runes: { 'rs:law_rune': 2, 'rs:water_rune': 4 }, centre: new Position(3004, 3470) },
    dareeyak: {
        button: 213,
        level: 78,
        runes: { 'rs:law_rune': 2, 'rs:fire_rune': 3, 'rs:air_rune': 2 },
        centre: new Position(2968, 3696),
    },
    carrallangar: { button: 223, level: 84, runes: { 'rs:law_rune': 2, 'rs:soul_rune': 2 }, centre: new Position(3158, 3666) },
    annakarl: { button: 231, level: 90, runes: { 'rs:law_rune': 2, 'rs:blood_rune': 2 }, centre: new Position(3288, 3888) },
    ghorrock: { button: 239, level: 96, runes: { 'rs:law_rune': 2, 'rs:water_rune': 8 }, centre: new Position(2976, 3872) },
};
/** Kharyrll's, as a portal in a player's house leads there: what it asks for, its experience, and a landing of it. */
export const KHARYRLL = {
    cast: { key: 'teleport:kharyrll', level: TELEPORTS.kharyrll.level, runes: TELEPORTS.kharyrll.runes } as CombatSpell,
    experience: TELEPORTS.kharyrll.level + EXPERIENCE_OVER_LEVEL,
    landing: (): Position => landingAround(TELEPORTS.kharyrll.centre, LANDING_RADIUS, activeWorld.globalInstance),
};
const byButton = new Map(Object.entries(TELEPORTS).map(([name, spell]) => [spell.button, { name, ...spell }]));

/** block_teleport, whose looping stretch of 80 ms is recorded playing 15 times over, heard ten tiles around. */
const SOUND = 197;
const SOUND_PLAYS = 15;
/** The most plays the 435's sound at a tile has room for. */
const SOUND_PLAYS_FOR_OTHERS = 7;
const SOUND_RADIUS = 10;

const heardAround = (player: Player): void => {
    const { position, instance } = player;
    player.playSound(SOUND, SOUND_PLAYS);
    for (const other of activeWorld.findNearbyPlayers(position, SOUND_RADIUS * 2 + 1, instance.instanceId)) {
        if (other !== player) {
            other.outgoingPackets.playSoundAtPosition(SOUND, position.x, position.y, SOUND_PLAYS_FOR_OTHERS, SOUND_RADIUS);
        }
    }
};

/** Sixteen recorded casts, all alike (OSRS captures 822, 1108, 1134, 1140, 1703 and 3333): a tick longer than the standard spells. */
const LOOK: TeleportLook = { animation: 1979, graphic: { id: 392, height: 0 }, sound: heardAround, arriveAt: 4 };

const cast = async ({ player, buttonId }: ButtonAction): Promise<void> => {
    const spell = byButton.get(buttonId);
    // Only from the book the player has, though a packet can name any; and nothing while they are held
    if (!spell || spellbookOf(player) !== 'ancient' || player.delayManager.isDelayed()) {
        return;
    }
    player.interfaceState.closeAllSlots();
    const landing = landingAround(spell.centre, LANDING_RADIUS, activeWorld.globalInstance);
    if (keptFromTeleporting(player, landing)) {
        return;
    }
    if (!serverConfig.bypassTeleportRequirements) {
        const asCast = { key: `teleport:${spell.name}`, level: spell.level, runes: spell.runes } as CombatSpell;
        if (!canCast(player, asCast) || skillTurnTaken(player, { work: 'spells', teleport: teleportTurn(player, asCast) })) {
            return;
        }
        consumeRunes(player, asCast);
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    }
    player.skills.addExp(Skill.MAGIC, spell.level + EXPERIENCE_OVER_LEVEL);
    if (await leaveByTeleport(player, LOOK)) {
        landByTeleport(player, landing);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:ancient_teleports',
    hooks: [{ type: 'button', widgetId: ANCIENT_SPELLBOOK_WIDGET, buttonIds: [...byButton.keys()], handler: cast }],
};

export default plugin;
