import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';

/**
 * What lights a dark place, carried or worn: a candle and a torch a little, oil more, a bullseye lantern most, and several together
 * as much as they are worth (the OSRS wiki's Light sources; a torch and a better light are recorded, captures 4053 and 91).
 * The Firemaking levels are Jagex's (Knowledge Base, article 1708, 2 November 2006).
 */
export interface LightSource {
    unlit: string;
    lit: string;
    level: number;
    brightness: 0 | 1 | 2 | 3;
    /** What it is called in the game's lines. */
    called: string;
    /** Said as it is lit; the candles light without a word (Lost City 377's light_source.rs2). */
    lights?: string;
    /** A bare flame: gas explodes at it, and mud puts it out. */
    open?: boolean;
    /** Put out by a fall into water. */
    doused?: boolean;
}

const LANTERN = { called: 'lantern', lights: 'You light the lantern.' };

/*
 * A mining helmet stays lit when its wearer falls off a stepping stone (the RuneScape wiki, 23 August 2007), and so does a bullseye
 * lantern (OSRS's). The bug lantern is no light, for all its name (the same).
 *
 * UNVERIFIED (CW-77): the lamp's line, and the bug lantern's, after the lantern's; the torch's, the lantern's and the helmet's are
 * recorded. A recording, or a film before 2007, of a lamp lit would settle it.
 */
export const LIGHT_SOURCES: readonly LightSource[] = [
    { unlit: 'rs:candle', lit: 'rs:lit_candle', level: 1, brightness: 1, called: 'candle', open: true, doused: true },
    { unlit: 'rs:candle', lit: 'rs:lit_candle:34', level: 1, brightness: 1, called: 'candle', open: true, doused: true },
    { unlit: 'rs:black_candle', lit: 'rs:lit_black_candle', level: 1, brightness: 1, called: 'candle', open: true, doused: true },
    {
        unlit: 'rs:unlit_torch',
        lit: 'rs:lit_torch',
        level: 1,
        brightness: 1,
        called: 'torch',
        lights: 'You light your torch.',
        open: true,
        doused: true,
    },
    { unlit: 'rs:unlit_torch', lit: 'rs:torch', level: 1, brightness: 1, called: 'torch', open: true, doused: true },
    { unlit: 'rs:candle_lantern', lit: 'rs:candle_lantern:4531', level: 4, brightness: 1, ...LANTERN, doused: true },
    { unlit: 'rs:candle_lantern:4532', lit: 'rs:candle_lantern:4534', level: 4, brightness: 1, ...LANTERN, doused: true },
    {
        unlit: 'rs:oil_lamps',
        lit: 'rs:oil_lamp',
        level: 12,
        brightness: 2,
        called: 'oil lamp',
        lights: 'You light the lamp.',
        open: true,
        doused: true,
    },
    { unlit: 'rs:oil_lantern', lit: 'rs:oil_lantern:4539', level: 26, brightness: 2, ...LANTERN, doused: true },
    { unlit: 'rs:harpie_bug_lanterns', lit: 'rs:lit_bug_lantern', level: 33, brightness: 0, ...LANTERN },
    { unlit: 'rs:bullseye_lantern:4548', lit: 'rs:bullseye_lantern:4550', level: 49, brightness: 3, ...LANTERN },
    { unlit: 'rs:sapphire_lantern', lit: 'rs:sapphire_lantern:4702', level: 49, brightness: 2, ...LANTERN, doused: true },
    { unlit: 'rs:emerald_lantern', lit: 'rs:emerald_lantern:9065', level: 49, brightness: 3, ...LANTERN, doused: true },
    {
        unlit: 'rs:mining_helmet:5014',
        lit: 'rs:mining_helmet',
        level: 65,
        brightness: 2,
        called: 'helmet',
        lights: "You light the helmet's lamp.",
    },
];

const byLit = new Map<number, LightSource>(LIGHT_SOURCES.map(light => [gameId(light.lit), light]));

/** The lit light an item is, if it is one. */
export const litLight = (itemId: number): LightSource | undefined => byLit.get(itemId);

/** Every light burning on the player, carried or worn. */
export const lightsOn = (player: Player): LightSource[] =>
    [...player.inventory.items, ...player.equipment.items].flatMap(item => (item && litLight(item.itemId)) || []);

export const brightnessOf = (player: Player): number => lightsOn(player).reduce((sum, { brightness }) => sum + brightness, 0);

/** Puts out what the player carries of such lights; says which went out. (None of them is worn.) */
export const putOut = (player: Player, which: (light: LightSource) => boolean | undefined): LightSource[] =>
    player.inventory.items.flatMap((item, slot) => {
        const light = item && litLight(item.itemId);
        if (!light || !which(light)) {
            return [];
        }
        player.inventory.set(slot, { itemId: gameId(light.unlit), amount: 1 });
        return [light];
    });
