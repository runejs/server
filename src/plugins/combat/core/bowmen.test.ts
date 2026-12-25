import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { type NpcPresetConfiguration, type NpcServerConfig, resolveNpcExtends } from '@engine/config/npc-config';
import { maxHit, npcEffectiveLevel } from './formulas';

/**
 * Whoever draws a bow shoots with it: the archers of Ardougne and of the Ranging Guild drew one and struck hand to hand, as an import that
 * knew no arrows had left them. And their arrows' strength is no accuracy: the most the tower archers hit is the OSRS wiki's.
 */
const NPCS = join(__dirname, '../../../../data/config/npcs');
const files = [NPCS, join(NPCS, 'imported')].flatMap(folder =>
    readdirSync(folder)
        .filter(name => name.endsWith('.json'))
        .map(name => JSON.parse(readFileSync(join(folder, name), 'utf8')) as Record<string, NpcServerConfig>),
);
const presets: NpcPresetConfiguration = Object.assign(
    {},
    ...files.map(file => (file as { presets?: NpcPresetConfiguration }).presets ?? {}),
);
const all: Record<string, NpcServerConfig> = Object.assign({}, ...files);
const configOf = (key: string): NpcServerConfig => resolveNpcExtends(all[key], presets);

/** human_bow, human_crossbow and the gnomes' midget_attackbow. */
const SHOOTING: unknown[] = [426, 427, 190];

it('shoots, whoever draws a bow or a crossbow', () => {
    const byHand = Object.keys(all)
        .filter(key => key.startsWith('rs:'))
        .map(key => ({ key, ...configOf(key) }))
        .filter(({ combat, animations }) => combat && [animations?.attack].flat().some(id => SHOOTING.includes(id)))
        .filter(
            ({ combat }) => combat!.type !== 'ranged' || (!combat!.projectile && !combat!.attacks?.every(({ projectile }) => projectile)),
        )
        .map(({ key }) => key);
    expect(byHand).toEqual([]);
});

it.each([
    ['rs:archer', 9, undefined, 6],
    ['rs:tower_archer', 9, 'rs:iron_arrow', 4],
    ['rs:tower_archer:689', 11, 'rs:steel_arrow', 7],
    ['rs:tower_archer:690', 12, 'rs:mithril_arrow', 10],
    ['rs:tower_archer:691', 13, 'rs:adamant_arrow', 16],
])('%s has its own arrow, for up to its own hit', (key, arrow, left, most) => {
    const { combat, skills, offensive_stats } = configOf(key);
    expect([combat!.projectile!.travel, combat!.ammunition]).toEqual([arrow, left]);
    expect(maxHit(npcEffectiveLevel(Number(skills!.ranged)), offensive_stats!.ranged_strength!)).toBe(most);
});

it.each(['rs:guard:1076', 'rs:guard:1077'])("swings the hammer it holds, Burthorpe's %s", key => {
    const { combat, animations, skills, offensive_stats } = configOf(key);
    expect([combat!.type, animations!.attack]).toEqual(['melee', 401]);
    expect(maxHit(npcEffectiveLevel(Number(skills!.strength)), offensive_stats!.strength!)).toBe(5);
});
