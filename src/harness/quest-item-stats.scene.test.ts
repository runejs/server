import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { useDynamicItems } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * A quest item with stats of its own: a copy of a steel longsword (a slash sword: combat tab 81, a swing every five
 * ticks with animation 390) that the quest makes a dagger-style weapon (tab 89, a stab with animation 400) every four
 * ticks, with its own bonuses and an Attack requirement. Everything the game reads stats from must read the quest's.
 */
describe('a quest weapon with its own stats', () => {
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3223, y: 3218 };
    const COMBAT_TAB = 0;
    const EQUIPMENT_TAB = 4;
    const SHOW_STATS = (387 << 16) | 24;
    const STAB = 400;
    const SWORD = {
        key: 'dq:harness/replica_of_excalibur',
        clone: 'rs:steel_longsword',
        name: 'Replica of Excalibur',
        equipment: {
            requirements: { skills: { attack: 20 } },
            offensive: { stab: 31, slash: 30, speed: 4 },
            skill: { strength: 28 },
            weapon: { style: 'dagger', animations: { attack: { stab: STAB, slash: 451 } } },
        },
    };

    let ledgerDir: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblin: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const wielded = () => self().equipment.items[3]?.itemId ?? null;
    let id: number;

    beforeAll(async () => {
        ledgerDir = mkdtempSync(join(tmpdir(), 'runejs-items-'));
        scene = await Scene.create({ seed: 23 });
        const declared = useDynamicItems(join(ledgerDir, 'ids.json')).declare(SWORD, true);
        expect(declared.problems).toEqual([]);
        id = declared.item!.gameId;
        scene.placePlayer({ at: PLAYER, skills: { attack: 10, strength: 99, defence: 99, hitpoints: 99 }, inventory: [id] });
        goblin = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        ({ player, time } = await scene.begin());
        setHitpoints(goblin, 500);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
        rmSync(ledgerDir, { recursive: true, force: true });
    });

    it('is refused to a player below its Attack requirement', async () => {
        await player.click('item:0', 'Wield');
        await time.advance(2);
        expect(wielded()).toBeNull();
    });

    it("is wielded once the player meets it, and its bonuses are the quest item's", async () => {
        trainedTo(self(), 'attack', 40);
        await player.click('item:0', 'Wield');
        await time.advance(2);
        expect(wielded()).toBe(id);
        expect(self().bonuses.offensive).toMatchObject({ stab: 31, slash: 30 });
        expect(self().bonuses.skill).toMatchObject({ strength: 28 });
    });

    it('shows its bonuses on the equipment stats screen', async () => {
        await player.openTab(EQUIPMENT_TAB);
        await time.advance(1);
        await player.click(`widget:${SHOW_STATS}`);
        await time.advance(2);
        const texts = (await player.interfaces()).widgets.screen?.map(widget => widget.text).filter(Boolean) ?? [];
        expect(texts).toEqual(expect.arrayContaining(['Stab: +31', 'Slash: +30', 'Strength: +28']));
    });

    it('gives the combat tab of its own style, and swings its own attack at its own speed', async () => {
        // The stats screen covers the game view: closed, as the player would close it.
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        await player.openTab(COMBAT_TAB);
        expect((await player.interfaces()).interfaces.tabs[COMBAT_TAB]).toBe(89);
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
        await player.click(target.ref, 'Attack');
        const swings: number[] = [];
        for (let i = 0; i < 3; i++) {
            const until = await time.until({ observation: 'self.animation', where: { id: STAB }, maxTicks: 15 });
            const swing = until.observations.find(observation => observation.type === 'self.animation' && observation.id === STAB);
            if (!swing) {
                break;
            }
            swings.push(Number(swing.tick));
        }
        expect(swings).toHaveLength(3);
        expect(swings.slice(1).map((tick, i) => tick - swings[i])).toEqual([4, 4]);
    });
});
