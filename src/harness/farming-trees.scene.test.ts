import { gameId } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { farmOf, showsAll } from '@plugins/skills/farming/acts';
import { type Patch, crops, hasten, patchOf } from '@plugins/skills/farming/farm';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * Trees, fruit trees and bushes (plans/server/review/farming.md, part 3): an oak from the acorn in its pot to the roots of its stump, an apple
 * tree picked bare, felled and dug out, and a bush that bears again.
 */
const FALADOR_PARK = { at: new Position(3003, 3375, 0), object: 'rs:object/8389', ref: 'object:8389@3003,3372' };
const CATHERBY = { at: new Position(2860, 3431, 0), object: 'rs:object/7965', ref: 'object:7965@2860,3433' };
const RIMMINGTON = { at: new Position(2940, 3224, 0), object: 'rs:object/7578', ref: 'object:7578@2940,3221' };

describe('farming trees', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const patch = (object: string): Patch => patchOf(farmOf(me()), object);
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };
    const uses = async (key: string, ref: string): Promise<void> => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${me().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const { menu } = await player.menuFor(ref);
        await player.click(ref, menu.find(shown => shown.option.startsWith('Use'))!.option);
    };
    const onItem = (key: string): string => `item:${me().inventory.findIndex(gameId(key))}`;
    const give = (keys: string[]): void => keys.forEach(key => me().giveItem(gameId(key)));
    /** Raked, and with this on it, if anything, all grown. */
    const has = (object: string, crop?: string): void => {
        const grown = crop === undefined ? {} : { crop, stage: crops.get(crop)!.stages, fruit: crops.get(crop)!.bears?.holds };
        farmOf(me()).patches[object] = { weeds: 0, stage: 0, ...grown };
        showsAll(me());
    };
    const goes = async ({ at }: { at: Position }): Promise<void> => {
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        me().teleport(at.copy());
        await time.advance(5);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2232 });
        scene.placePlayer({ at: FALADOR_PARK.at, skills: { farming: 60, woodcutting: 60, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is an oak, from the acorn in its pot to the roots of its stump', async () => {
        const { object, ref } = FALADOR_PARK;
        await goes(FALADOR_PARK);
        has(object);
        give(['rs:plant_pot', 'rs:acorn', 'rs:gardening_trowel', 'rs:watering_can_1', 'rs:spade', 'rs:rune_axe']);
        await uses('rs:plant_pot', ref);
        await until(() => held('rs:plant_pot:5354') === 1, 14);
        await time.advance(1);
        await uses('rs:acorn', onItem('rs:plant_pot:5354'));
        await until(() => held('rs:oak_seedling') === 1, 4);
        await uses('rs:watering_can_1', onItem('rs:oak_seedling'));
        await until(() => held('rs:oak_seedling:5364') === 1, 4);
        // It grows by itself, in the pack
        await time.advance(11);
        hasten(farmOf(me()), 5);
        await until(() => held('rs:oak_sapling') === 1, 12);
        await uses('rs:oak_sapling', ref);
        await until(() => patch(object).crop === 'oak', 10);
        expect(held('rs:plant_pot')).toBe(1);

        has(object, 'oak');
        await time.advance(1);
        const before = me().skills.farming.exp;
        await clickInView(player, time, ref, 'Check-health');
        await until(() => patch(object).checked === true, 12);
        expect(me().skills.farming.exp - before).toBeCloseTo(467.3, 0);
        await time.advance(1);
        await clickInView(player, time, ref, 'Chop down');
        await until(() => patch(object).stump === true, 400);
        expect(held('rs:oak_logs')).toBeGreaterThanOrEqual(1);
        await time.advance(1);
        await uses('rs:spade', ref);
        const digging = await until(() => patch(object).crop === undefined, 16);
        digging.push(...(await time.advance(1)).observations);
        const said = digging.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
        expect(said).toEqual(expect.arrayContaining(['You start digging up the tree stump.', 'You dig up the tree stump.']));
        expect(held('rs:oak_roots')).toBe(4);
    }, 600_000);

    it('is an apple tree, picked bare before it can be felled', async () => {
        const { object, ref } = CATHERBY;
        await goes(CATHERBY);
        has(object, 'apple');
        patch(object).checked = true;
        give(['rs:bronze_axe', 'rs:spade']);
        showsAll(me());
        await time.advance(1);
        await clickInView(player, time, ref, 'Pick-apple');
        const picking = await until(() => held('rs:cooking_apple') === 6, 40);
        const reaches = picking.filter(o => o.type === 'self.animation' && Number(o.id) === 2280).map(o => o.tick);
        expect(new Set(reaches.slice(1).map((tick, index) => tick - reaches[index]))).toEqual(new Set([3]));
        expect(patch(object).fruit).toBe(0);
        await time.advance(2);
        await clickInView(player, time, ref, 'Chop-down');
        await until(() => patch(object).stump === true, 16);
        await time.advance(1);
        await uses('rs:spade', ref);
        await until(() => patch(object).crop === undefined, 16);
    }, 300_000);

    it('is a bush that is pruned, bears again, and is dug up only when it is bare', async () => {
        const { object, ref } = RIMMINGTON;
        await goes(RIMMINGTON);
        has(object, 'redberry');
        Object.assign(patch(object), { stage: 2, fruit: undefined, health: 'ill' });
        give(['rs:secateurs', 'rs:plant_cure', 'rs:spade']);
        await uses('rs:plant_cure', ref);
        await time.advance(8);
        expect([patch(object).health, held('rs:plant_cure')]).toEqual(['ill', 1]);
        await uses('rs:secateurs', ref);
        await until(() => patch(object).health === undefined, 12);

        has(object, 'redberry');
        patch(object).checked = true;
        await uses('rs:spade', ref);
        await time.advance(8);
        expect(patch(object).crop).toBe('redberry');
        showsAll(me());
        await time.advance(1);
        await clickInView(player, time, ref, 'Pick-from');
        await until(() => held('rs:redberries') === 4, 30);
        hasten(farmOf(me()), 20);
        await time.advance(12);
        expect(patch(object).fruit).toBe(1);
        patch(object).fruit = 0;
        await uses('rs:spade', ref);
        await talk.until('Are you sure you want to dig up this patch?', 12);
        await talk.through(['Yes, I want to clear it for new crops.']);
        await until(() => patch(object).crop === undefined, 14);
    }, 300_000);
});
