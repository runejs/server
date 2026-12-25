import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setMaxHitModifier } from './core/spells';

const CHAOS_GAUNTLETS = 'rs:chaos_gauntlets';
const BOLTS = ['rs:wind_bolt', 'rs:water_bolt', 'rs:earth_bolt', 'rs:fire_bolt'];

/** "These gauntlets can increase the damage that bolt spells inflict by a maximum of 3" (Jagex's manual, 2006); Lost City 377 the same. */
const HARDER_BY = 3;

setMaxHitModifier('chaos-gauntlets', (caster, spell, maxHit) =>
    BOLTS.includes(spell.key) && caster.isItemEquipped(CHAOS_GAUNTLETS) ? maxHit + HARDER_BY : maxHit,
);

export default { pluginId: 'rs:chaos_gauntlets', hooks: [] } satisfies ContentPlugin;
