import { getVarbitMorphIndex } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { DEFENSIVE_CASTING_VARBIT } from '@plugins/combat/core/autocast';
import { setSpellbook } from '@plugins/combat/core/spellbook';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The staves with spell lists of their own, through the client: the Slayer staff's Spell style opens its list
 * (Magic Dart, the waves, Crumble Undead), the ancient staff's opens the Ancients on that book and the standard
 * list on the standard book, and a spell chosen there is cast every five ticks of the fight.
 */
const PLAYER = { x: 3222, y: 3218 };
const KNIGHT_TILE = { x: PLAYER.x + 3, y: PLAYER.y };
const STAFF_TAB = 90;
const SPELL_STYLE_BUTTON = 5;
const DEFENSIVE_SPELL_BUTTON = 4;
const STANDARD_LIST = 319;
const FIRE_STRIKE = 3;
const STAFF_OF_FIRE = 1387;
const COMBAT_TAB = 0;
const SLAYER_STAFF = 4170;
const ANCIENT_STAFF = 4675;
const RUNES = [
    { itemId: 560, amount: 200 }, // death
    { itemId: 558, amount: 200 }, // mind
    { itemId: 562, amount: 200 }, // chaos
    { itemId: 555, amount: 200 }, // water
];

const openSpellList = async (player: PlayerChannel, time: Lockstep, button = SPELL_STYLE_BUTTON): Promise<number | null> => {
    await player.openTab(COMBAT_TAB);
    await time.advance(1);
    await player.click(`widget:${(STAFF_TAB << 16) | button}`);
    await time.advance(2);
    return (await player.interfaces()).interfaces.tabs[COMBAT_TAB] ?? null;
};

describe.each([
    ['the Slayer staff', { staff: SLAYER_STAFF, ancient: false, list: 310, button: 0, animation: 1576 }],
    ['the ancient staff on the Ancient Magicks', { staff: ANCIENT_STAFF, ancient: true, list: 388, button: 7, animation: 1978 }],
])('%s', (_name, setup) => {
    let scene: Scene;
    let list: number | null;
    let fight: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 171 });
        scene.placePlayer({
            at: PLAYER,
            // Magic Dart takes 55 Slayer too
            skills: { magic: 99, attack: 60, hitpoints: 99, defence: 99, slayer: 55 },
            equipment: { main_hand: setup.staff },
            inventory: RUNES,
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:black_knight', KNIGHT_TILE, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        if (setup.ancient) {
            setSpellbook(activeWorld.findPlayer('harness')!, 'ancient');
        }
        list = await openSpellList(player, time);
        await player.click(`widget:${(setup.list << 16) | setup.button}`);
        await time.advance(2);
        const knight = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Black Knight')!;
        await player.click(knight.ref, 'Attack');
        fight = (await time.advance(14)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens its own spell list', () => {
        expect(list).toBe(setup.list);
    });

    it('casts the chosen spell every five ticks', () => {
        const casts = fight
            .filter(observation => observation.type === 'self.animation' && observation.id === setup.animation)
            .map(observation => Number(observation.tick));
        expect(casts.length).toBeGreaterThanOrEqual(2);
        for (let i = 1; i < casts.length; i++) {
            expect(casts[i] - casts[i - 1]).toBe(5);
        }
    });
});

/**
 * The staff tab's two Spell buttons: the lower casts for Magic alone, the upper, with the shield, for Magic and Defence.
 */
describe.each([
    ['lower', SPELL_STYLE_BUTTON, 0, false],
    ['upper', DEFENSIVE_SPELL_BUTTON, 1, true],
])('the %s Spell button', (_name, button, defensively, trainsDefence) => {
    let scene: Scene;
    let gained: { magic: number; defence: number };
    let names: (string | undefined)[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 173 });
        scene.placePlayer({
            at: PLAYER,
            skills: { magic: 90, attack: 60, hitpoints: 99, defence: 60 },
            equipment: { main_hand: STAFF_OF_FIRE },
            inventory: [
                { itemId: 556, amount: 200 }, // air
                { itemId: 558, amount: 200 }, // mind
            ],
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:black_knight', KNIGHT_TILE, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const me = activeWorld.findPlayer('harness')!;
        await openSpellList(player, time, button);
        await player.click(`widget:${(STANDARD_LIST << 16) | FIRE_STRIKE}`);
        await time.advance(2);
        const tab = (await player.interfaces()).widgets.tabArea ?? [];
        names = tab.filter(({ visible, text }) => visible && (text === 'Spell' || text === 'Fire Strike')).map(({ text }) => text);
        const before = { magic: me.skills.magic.exp, defence: me.skills.defence.exp };
        const knight = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Black Knight')!;
        await player.click(knight.ref, 'Attack');
        await time.advance(40);
        gained = { magic: me.skills.magic.exp - before.magic, defence: me.skills.defence.exp - before.defence };
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is the one the client lights', () => {
        const me = activeWorld.findPlayer('harness')!;
        expect(me.settings.attackStyle).toBe(3);
        expect(getVarbitMorphIndex(DEFENSIVE_CASTING_VARBIT, me.metadata.configs)).toBe(defensively);
    });

    it('carries the name of the spell, and the other does not', () => {
        // The upper button's text comes last in the tab
        expect(names).toEqual(defensively ? ['Spell', 'Fire Strike'] : ['Fire Strike', 'Spell']);
    });

    it(`trains Magic${trainsDefence ? ' and Defence' : ' alone'}`, () => {
        expect(gained.magic).toBeGreaterThan(0);
        expect(gained.defence > 0).toBe(trainsDefence);
    });
});

describe('the ancient staff on the standard book', () => {
    let scene: Scene;
    let list: number | null;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 172 });
        scene.placePlayer({ at: PLAYER, skills: { magic: 99, attack: 60 }, equipment: { main_hand: ANCIENT_STAFF } });
        const { player, time } = await scene.begin();
        list = await openSpellList(player, time);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens the standard list', () => {
        expect(list).toBe(319);
    });
});
