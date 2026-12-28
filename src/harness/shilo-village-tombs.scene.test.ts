import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { Item, QUEST_ID, Stage, isDone, notesOf, stageOf } from '@plugins/quests/shilo-village/stages';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { questAt } from './util/quest-at';
import { SentToPlayer } from './util/sent';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Shilo Village from the tomb of Bervirius to Rashiliyia laid beside him, by clicks; from one land to another the player is taken by hand, and their
 * Agility and strength are far above anybody's. The page: plans/server/review/quest-shilo-village.md.
 */
describe('Shilo Village, the two tombs', () => {
    const PLAY = 900_000;
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let lines: string[];
    let sent: SentToPlayer;

    const put = async (x: number, y: number, level = 0): Promise<void> => {
        walker.me.interfaceState.closeAllSlots();
        walker.me.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const give = (...keys: string[]): void => keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    const heard = (boxes: string[]): string => boxes.join(' / ');
    const stage = (): number => stageOf(walker.me);
    const since = async (act: () => Promise<unknown>): Promise<string[]> => {
        const before = lines.length;
        await act();
        return lines.slice(before);
    };
    const stands = (): [number, number, number] => [walker.at.x, walker.at.y, walker.at.level];
    const hale = (): void => walker.me.skills.setLevel('hitpoints', 2000);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 507, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2762, y: 2989 },
            skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99, prayer: 60 },
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        ({ time } = begun);
        walker = new Walker(scene, begun.player, time);
        questAt(walker.me, 'rs:druidic_ritual', 'complete');
        questAt(walker.me, 'rs:jungle_potion', 'complete');
        questAt(walker.me, QUEST_ID, Stage.leftAhZaRhoon, { readTattered: true, readCrumpled: true, usedTable: true });
        lines = told(walker.me);
        sent = new SentToPlayer(walker.me, scene.world);
        // Whoever is struck while they read has the scroll shut: the undead are in shilo-village-cut-short
        scene.world.npcList.forEach(npc => npc?.key.startsWith('rs:undead_one') && npc.despawn());
        walker.me.skills.setLevel('agility', 500);
        walker.me.skills.setLevel('crafting', 40);
        hale();
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'crawls into the tomb of Bervirius, takes three things from his dolmen, and climbs out',
        async () => {
            const crawls = { choices: ['Yes please, I can think of nothing nicer!'], quiet: 6 };
            expect(heard(await walker.use('Well stacked rocks', 'Search', crawls))).toContain('a narrow underground corridor.');
            expect([stage(), ...stands()]).toEqual([Stage.inSonsTomb, 2760, 9389, 0]);
            await walker.go(2766, 9366, 1);
            const found = heard(await walker.use('Tomb dolmen', 'Search'));
            for (const words of ['You find a rusty sword', 'You find a Crystal Sphere.', 'you grab some nearby scraps of delicate paper']) {
                expect(found).toContain(words);
            }
            expect([Item.pommel, Item.crystal, Item.notes].map(key => walker.count(key))).toEqual([1, 1, 1]);
            expect(heard(await walker.use('Tomb dolmen', 'Inspect'))).toContain('You can see nothing on the dolmen.');
            await walker.go(2764, 9376, 0);
            expect((await since(() => walker.use('Climbing rocks', 'Climb', { quiet: 8 }))).at(-1)).toBe(
                'You manage to climb back out again!',
            );
            expect(stands()).toEqual([2765, 2976, 0]);
        },
        PLAY,
    );

    it(
        'makes the beads of the pommel, and a key of the shard once the lock has been seen',
        async () => {
            give(Item.chisel, Item.wire, Item.shard);
            await walker.combine(Item.chisel, Item.pommel);
            await walker.combine(Item.wire, Item.boneBeads);
            expect([Item.pommel, Item.boneBeads, Item.wire, Item.beads].map(key => walker.count(key))).toEqual([0, 0, 0, 1]);
            expect(heard(await walker.combine(Item.chisel, Item.shard))).toContain("You're not quite sure what to make with this.");

            await put(2916, 3094);
            const prayer = walker.me.skills.prayer.level;
            await walker.item(Item.crystal, 'Activate');
            expect(heard(await walker.outcome(['Yes, always let it draw from my spiritual energy.']))).toContain('blazes brilliantly.');
            expect(walker.me.skills.prayer.level).toBeLessThan(prayer);

            await walker.use('Palm tree', 'Search');
            expect(lines.at(-1)).toBe('...and reveal an ancient doorway set into the side of the hill!');
            expect(heard(await walker.use('Carved doors', 'Open'))).toContain('Perhaps it needs a key?');
            expect(heard(await walker.useOn(Item.shard, 'Carved doors', 'object'))).toContain("it just doesn't fit the delicate lock");
            expect(heard(await walker.use('Carved doors', 'Search'))).toContain("You're shocked to find");
            expect(heard(await walker.combine(Item.chisel, Item.shard))).toContain('You successfully make a key');
            expect([walker.count(Item.shard), walker.count(Item.key)]).toEqual([0, 1]);

            await walker.item(Item.beads, 'Wear');
            await time.advance(60);
            expect(lines).toContain('The trees spring back into place and hide the doors again.');
            expect(await walker.seen('Carved doors', 'object')).toBeUndefined();
            await walker.use('Palm tree', 'Search');
            await walker.useOn(Item.key, 'Carved doors', 'object');
            expect(stage()).toBe(Stage.unlockedHill);
            expect(heard(await walker.use('Hillside entrance', 'Enter'))).toContain('The doors close behind you');
            expect(stands()).toEqual([2929, 9525, 0]);
        },
        PLAY,
    );

    it(
        'goes through the gate with the beads on, down the rocks, and gives the skeletons three bones',
        async () => {
            hale();
            await walker.go(2929, 9518, 1);
            await walker.use('Ancient metal gate', 'Open', { near: { x: 2929, y: 9516 } });
            expect([stage(), lines.at(-1)]).toEqual([Stage.enteredWithBeads, 'The Beads of the Dead start to glow...']);
            expect(sent.sounds.filter(({ id }) => id === soundId('rs:sound/iron_door_open'))).toHaveLength(1);
            expect(stands()).toEqual([2929, 9515, 0]);
            await walker.use('Rocks', 'Climb', { near: { x: 2929, y: 9514 }, quiet: 8 });
            expect(lines.at(-1)).toBe('You manage to carefully clamber down.');
            expect(stands()).toEqual([2928, 9511, 0]);
            expect(lines).not.toContain('Rashiliyia appears!');

            await put(2892, 9478);
            hale();
            await walker.use('Tomb doors', 'Open', { near: { x: 2892, y: 9480 } });
            expect(lines).toContain('This door is completely sealed, it is very ornately carved.');
            expect(heard(await walker.use('Tomb doors', 'Search', { near: { x: 2892, y: 9480 } }))).toContain('three recesses.');
            give(Item.bones, Item.bones, Item.bones);
            const gives = (): Promise<string[]> =>
                walker.useOn(Item.bones, 'Tomb doors', 'object', { near: { x: 2892, y: 9480 }, quiet: 6 });
            expect(heard(await gives())).toContain('There are two recesses left now.');
            expect(heard(await gives())).toContain('There is just one recess left now.');
            expect(heard(await gives())).toContain('with grinning teeth they push the huge doors open.');
            expect([stage(), walker.count(Item.bones)]).toEqual([Stage.unlockedTomb, 0]);
            expect(walker.at.y).toBe(9481);
        },
        PLAY,
    );

    it(
        'wakes Nazastarool at the dolmen, and beats him three times',
        async () => {
            hale();
            await walker.go(2892, 9485, 1);
            const woken = heard(await walker.use('Tomb dolmen', 'Search', { near: { x: 2892, y: 9487 }, quiet: 12 }));
            expect(woken).toContain('the ground starts to shake.');
            expect(lines).toContain('Nazastarool: I am Nazastarool! Prepare to die!');
            expect(await since(() => walker.use('Tomb dolmen', 'Search', { near: { x: 2892, y: 9487 } }))).toContain(
                'The dolmen remains silent.',
            );
            give('rs:rune_scimitar');
            await walker.item('rs:rune_scimitar', 'Wield');
            for (const [n, words] of [
                [1, 'soon they reform into a grisly giant skeleton.'],
                [2, 'you soon face the vengeful ghost of Nazastarool.'],
                [3, "Rashiliyia's curse is upon you!"],
            ] as const) {
                hale();
                const before = hitpointsOf(walker.me);
                await walker.fight('Nazastarool');
                expect(hitpointsOf(walker.me)).toBeLessThanOrEqual(before);
                expect(heard(await walker.outcome([], 8))).toContain(words);
                expect(notesOf(walker.me).beaten).toHaveLength(n);
            }
            expect(await walker.seen('Nazastarool', 'npc')).toBeUndefined();
        },
        PLAY,
    );

    it(
        'takes the remains, shows them to Trufitus, and lays them beside her son',
        async () => {
            hale();
            await walker.take(Item.remains);
            expect(heard(await walker.outcome())).toContain('You take the mummified remains of a human female.');
            expect([stage(), walker.count(Item.remains), notesOf(walker.me).beaten]).toEqual([Stage.hasRemains, 1, []]);

            await put(2929, 9525);
            await walker.useOn(Item.key, 'Tomb exit', 'object', { quiet: 10 });
            expect(stands()).toEqual([2916, 3093, 0]);
            expect(lines).not.toContain('You get a sense that something seems incomplete.');

            await put(2809, 3086);
            const what = ['What should I do with them?', 'Thanks!'];
            expect(heard(await walker.useOn(Item.remains, 'Trufitus', 'npc', { choices: what }))).toContain(
                'Perhaps there is a clue in one of the artefacts you have found?',
            );

            await put(2766, 9367);
            const { exp } = walker.me.skills.crafting;
            const freed = heard(await walker.useOn(Item.remains, 'Tomb dolmen', 'object', { quiet: 8 }));
            expect(freed).toContain('You have my gratitude for releasing my spirit.');
            expect([isDone(walker.me), walker.count(Item.remains), walker.me.skills.crafting.exp - exp]).toEqual([true, 0, 3875]);
            const scroll = await walker.screen();
            expect(scroll).toEqual(
                expect.arrayContaining([
                    'You have completed the Shilo Village Quest!',
                    '3875 Crafting XP',
                    'Access to Shilo Village',
                    'Access to Gem Rocks',
                ]),
            );
            await walker.closeScreen();
            expect(await walker.seen('Rashiliyia', 'npc')).toBeUndefined();
        },
        PLAY,
    );

    it(
        'is thanked by Trufitus twice over, and led into the village by Mosol',
        async () => {
            await put(2809, 3086);
            expect(heard(await walker.talk('Trufitus'))).toContain('You have done us all a great deed!');
            expect(heard(await walker.talk('Trufitus'))).toContain('Well Done again for helping to defeat Rashiliyia.');
            expect(heard(await walker.talk('Trufitus'))).toContain('I have no new information since last we spoke.');
            expect(heard(await walker.useOn(Item.crystal, 'Trufitus', 'npc'))).toContain(
                'Why not see if you can sell it in Shilo Village.',
            );
            await put(2882, 2951);
            const led = heard(await walker.talk('Mosol Rei', ["Yes, Ok, I'll go into the village!"]));
            expect(led).toContain('Mosol leads you into the village.');
            expect(stands()).toEqual([2866, 2952, 0]);
        },
        PLAY,
    );
});
