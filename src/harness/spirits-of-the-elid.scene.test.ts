import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { underAttackBy } from '@plugins/combat/core/combat-state';
import {
    type ElidState,
    QUEST_ID,
    STATUETTE,
    Stage,
    isDone,
    reaches,
    stageOf,
    stateOf,
    update,
} from '@plugins/quests/spirits-of-the-elid/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/** Spirits of the Elid through the client, from the mayor's curse to the statuette on its plinth, by the ticks of OSRS 1788, t4769 to t5542. */
describe('Spirits of the Elid', () => {
    const PLAY = 1_200_000;
    const VARP = 616;
    const MAGIC_TAB = 6;
    const TELEKINETIC_GRAB = (192 << 16) | 16;
    const Seq = { ROPE: 2910, CLIMBS: 2909, PICKS: 832, TOP: 2913, BOTTOMS: 2914 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const at = () => [walker.at.x, walker.at.y];
    const shown = async (): Promise<number> => (await player.varp(VARP)).value & 127;
    const put = async (x: number, y: number): Promise<void> => {
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    /** Has them where a test begins, with what came before it done, should an earlier test have stopped on the way. */
    const ready = async (
        stage: number,
        [x, y]: readonly [number, number],
        state: Partial<ElidState> = {},
        items: string[] = [],
    ): Promise<void> => {
        reaches(self(), stage);
        const behind = Object.entries(state).filter(([key]) => !stateOf(self())[key as keyof ElidState]);
        if (behind.length) {
            update(self(), Object.fromEntries(behind));
        }
        give(...items.filter(key => !walker.count(key) && !self().isItemEquipped(key)));
        if (Math.max(Math.abs(walker.at.x - x), Math.abs(walker.at.y - y)) > 12) {
            await put(x, y);
        }
        await walker.go(x, y, 1);
    };
    /** What the journal says, opened from the quest tab. */
    const reads = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Spirits of the Elid');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text.replace(/<[^<>]*>/g, '');
    };
    const first = (what: Entry['what'], detail?: number | string): number => ticksOf(journal, what, detail)[0];
    const from = (tick: number, what: Entry['what'], detail?: number | string): number[] =>
        ticksOf(journal, what, detail).map(each => each - tick);
    const give = (...keys: string[]): void => keys.forEach(key => self().giveItem(key));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 616, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 3440, y: 2915, level: 0 },
            skills: { magic: 60, ranged: 90, mining: 60, thieving: 60, prayer: 45, attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            inventory: ['rs:rope', 'rs:needle', 'rs:knife', 'rs:rune_pickaxe'].map(gameId),
            settings: { runEnabled: true, autoRetaliateEnabled: true },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);
    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'begins with the mayor, who has the town cursed, and goes on to Ghaslor, who has a ballad',
        async () => {
            const told = (
                await walker.talk('Awusah the Mayor', [
                    'I am an adventurer in search of quests.',
                    'Any idea how you got this curse?',
                    'Ok I will have a look around and see what I can do.',
                ])
            ).join(' ');
            expect(told).toContain('Our town seems to have come under a curse');
            expect(told).toContain('we found him dead by the river.');
            expect(told).toContain('Good luck to you.');
            expect([stageOf(self()), await shown()]).toEqual([Stage.started, 10]);

            await walker.go(3440, 2932, 2);
            const ballad = (
                await walker.talk('Ghaslor the Elder', [
                    "I am trying to find out the cause of this town's curse.",
                    'River spirits, what are they?',
                ])
            ).join(' ');
            expect(ballad).toContain('Aha yes here it is, the ballad of Jareesh.');
            expect(walker.count('rs:ballad')).toBe(1);
            expect(stageOf(self())).toBe(Stage.hasBallad);
            await walker.item('rs:ballad', 'Read');
            await time.advance(2);
            expect((await walker.screen()).join(' ')).toContain('Clad all in the robes for She');
            await walker.closeScreen();
        },
        PLAY,
    );

    it(
        'has torn robes in the cupboard of the shrine, which a needle mends, and a key beside Shiratti',
        async () => {
            await ready(Stage.hasBallad, [3422, 2928], {}, ['rs:ballad']);
            await walker.use('Cupboard', 'Open', { near: { x: 3420, y: 2930 } });
            await walker.use('Cupboard', 'Search', { near: { x: 3420, y: 2930 } });
            await walker.use('Cupboard', 'Search', { near: { x: 3420, y: 2930 } });
            expect([walker.count('rs:torn_robe'), walker.count('rs:torn_robe:6789')]).toEqual([1, 1]);
            journal.splice(0);
            await walker.combine('rs:needle', 'rs:torn_robe');
            await walker.combine('rs:needle', 'rs:torn_robe:6789');
            expect(ticksOf(journal, 'gesture', Seq.TOP)).toHaveLength(1);
            expect(ticksOf(journal, 'gesture', Seq.BOTTOMS)).toHaveLength(1);
            expect([walker.count('rs:robe_of_elidinis'), walker.count('rs:robe_of_elidinis:6787')]).toEqual([1, 1]);
            expect((await walker.talk('Shiratti the Custodian', ['What is that key on display?'])).join(' ')).toContain(
                'Keep your hands off it.',
            );
            // Behind the railing, where no hand gets at it (1788, t4854)
            give('rs:law_rune', 'rs:air_rune');
            await walker.go(3429, 2929, 1);
            const key = (await player.look(8)).groundItems.find(({ id }) => id === gameId('rs:ancestral_key'))!;
            expect(key).toBeDefined();
            // The camera stands as the walk before left it: turned until the key is in the picture
            const offered = async (row: string): Promise<string> => {
                for (let turn = 0; turn < 20; turn++) {
                    const menu = (await player.menuFor(key.ref).catch(() => null))?.menu;
                    const found = menu?.find(({ option }) => option.startsWith(row));
                    if (found) {
                        return found.option;
                    }
                    await player.camera(turn ? 'left' : 'up', turn ? 20 : 100);
                }
                throw new Error(`"${row}" is not offered for the key`);
            };
            await player.click(key.ref, await offered('Take'));
            await time.advance(8);
            expect(walker.count('rs:ancestral_key')).toBe(0);
            await walker.go(3429, 2929, 1);
            await player.openTab(MAGIC_TAB);
            await time.advance(1);
            await player.click(`widget:${TELEKINETIC_GRAB}`);
            await time.advance(1);
            await player.click(key.ref, await offered('Cast'));
            await time.advance(10);
            expect([walker.count('rs:ancestral_key'), walker.count('rs:law_rune')]).toEqual([1, 0]);
        },
        PLAY,
    );

    it(
        'climbs in by a rope over the root, in the dark at the seventh tick and below at the eleventh',
        async () => {
            await ready(Stage.hasBallad, [3373, 3129], {}, ['rs:ballad']);
            journal.splice(0);
            await walker.useOn('rs:rope', 'Root', 'object', { quiet: 14 });
            const thrown = first('gesture', Seq.ROPE);
            expect(from(thrown, 'gesture', Seq.CLIMBS)).toEqual([4]);
            expect(at()).toEqual([3349, 9536]);
            expect([stageOf(self()), walker.count('rs:rope')]).toEqual([Stage.inTheCaves, 1]);
        },
        PLAY,
    );

    it(
        'has a door that opens to none but who is clad for She',
        async () => {
            await ready(Stage.inTheCaves, [3353, 9542], {}, [
                'rs:ballad',
                'rs:ancestral_key',
                'rs:robe_of_elidinis',
                'rs:robe_of_elidinis:6787',
            ]);
            const said = (await walker.useOn('rs:ancestral_key', 'Door', 'object', { near: { x: 3353, y: 9544 } })).join(' ');
            expect(said).toContain("for some reason the doors still won't open.");
            expect(said).toContain("That's odd. I wonder what I can have forgotten.");
            await walker.item('rs:robe_of_elidinis', 'Wear');
            await walker.item('rs:robe_of_elidinis:6787', 'Wear');
            await time.advance(2);
            await walker.useOn('rs:ancestral_key', 'Door', 'object', { near: { x: 3353, y: 9544 } });
            expect(walker.at.y).toBeGreaterThan(9544);
            expect(stageOf(self())).toBe(Stage.robedDoorOpen);
        },
        PLAY,
    );

    // Each golem by the one side it is weak on, and the channel behind its door
    it.each([
        { golem: 'White golem', door: { x: 3365, y: 9542 }, before: [3365, 9544], weapon: 'rs:rune_spear', beaten: 'whiteGolem' },
        { golem: 'Grey golem', door: { x: 3374, y: 9547 }, before: [3372, 9547], weapon: 'rs:rune_scimitar', beaten: 'greyGolem' },
        { golem: 'Black golem', door: { x: 3372, y: 9556 }, before: [3370, 9556], weapon: 'rs:rune_warhammer', beaten: 'blackGolem' },
    ] as const)(
        'has a $golem before a door, which opens once it is beaten',
        async ({ golem, door, before, weapon, beaten }) => {
            await ready(Stage.robedDoorOpen, before);
            give(weapon);
            await walker.item(weapon, 'Wield');
            await time.advance(2);
            await walker.use('Door', 'Open', { near: door, quiet: 1 });
            expect(stateOf(self())[beaten]).toBe(false);
            for (let tick = 0; tick < 400 && !stateOf(self())[beaten]; tick++) {
                if (tick % 20 === 0) {
                    await walker.useNpc(golem, 'Attack', { quiet: 0 }).catch(() => undefined);
                }
                self().skills.setLevel('hitpoints', 99);
                await time.advance(1);
            }
            expect(ticksOf(journal, 'line', 'You hear a click from one of the doors.').length).toBeGreaterThan(0);
            expect(stateOf(self())[beaten]).toBe(true);
            await walker.use('Door', 'Open', { near: door });
        },
        PLAY,
    );

    it(
        "shoots the target down from behind the black golem's door, and it stands for the next who comes",
        async () => {
            await ready(Stage.robedDoorOpen, [3374, 9556], { blackGolem: true });
            give('rs:magic_shortbow');
            self().inventory.add({ itemId: gameId('rs:rune_arrow'), amount: 200 });
            await walker.item('rs:rune_arrow', 'Wield');
            await walker.item('rs:magic_shortbow', 'Wield');
            await time.advance(2);
            journal.splice(0);
            // By the world's own clock: the arrows, the hits and the lines
            const target = scene.world.findNpcsByKey('rs:unnamed_3049', self().instance.instanceId).find(({ exists }) => exists)!;
            const hits: number[] = [];
            const shots: number[] = [];
            const lines: Record<string, number> = {};
            const { addDamage } = target.updateFlags;
            target.updateFlags.addDamage = (...splat: Parameters<typeof addDamage>) => {
                hits.push(activeWorld.currentTick);
                return addDamage.apply(target.updateFlags, splat);
            };
            const me = self();
            const { playAnimation, sendMessage } = me;
            me.playAnimation = animation => {
                shots.push(activeWorld.currentTick);
                return playAnimation.call(me, animation);
            };
            me.sendMessage = ((...said: Parameters<typeof sendMessage>) => {
                lines[String(said[0])] ??= activeWorld.currentTick;
                return sendMessage.apply(me, said);
            }) as typeof sendMessage;
            const WHIRR = 'You hear the whirr of machinery.';
            await walker.useNpc('Target', 'Shoot', { quiet: 1 });
            for (let tick = 0; tick < 200 && lines[WHIRR] === undefined; tick++) {
                await time.advance(1);
            }
            await time.advance(8);
            Object.assign(me, { playAnimation, sendMessage });
            target.updateFlags.addDamage = addDamage;

            // One hit of all the arrows, and none shot after it; down two ticks later (1788, t5249 to t5254)
            const down = lines['You manage to shoot down the target.'];
            const taken = hits.filter(tick => tick === down - 2);
            expect(taken).toHaveLength(1);
            expect(hits.filter(tick => tick > down - 2)).toEqual([]);
            expect(shots.filter(tick => tick > down - 2)).toEqual([]);
            expect([lines['The water flows into the hole.'] - down, lines[WHIRR] - down]).toEqual([0, 3]);
            expect([target.position.x, target.position.y, target.skills.hitpoints.level]).toEqual([3379, 9556, 1]);
            // Free for the next who comes
            expect(underAttackBy(target)).toEqual([]);
        },
        PLAY,
    );

    it(
        'clears the other two channels, one of rocks and one of spikes',
        async () => {
            await ready(Stage.robedDoorOpen, [3377, 9547], { greyGolem: true }, ['rs:rune_pickaxe']);
            for (let tries = 0; tries < 40 && !stateOf(self()).miningChannel; tries++) {
                await walker.use('Water Channel', 'Clear', { near: { x: 3378, y: 9547 }, quiet: 5 });
            }
            await ready(Stage.robedDoorOpen, [3365, 9539], { whiteGolem: true });
            for (let tries = 0; tries < 40 && !stateOf(self()).thievingChannel; tries++) {
                journal.splice(0);
                await walker.use('Water Channel', 'Clear', { near: { x: 3365, y: 9538 }, quiet: 5 });
            }
            const removed = first('line', 'You use your Thieving skills to remove the block without triggering the spikes.');
            expect(from(removed, 'gesture', Seq.PICKS)).toEqual([0]);
            expect(from(removed, 'line', 'The water flows into the hole.')).toEqual([1]);
            expect(from(removed, 'line', 'You hear the whirr of machinery.')).toEqual([4]);
        },
        PLAY,
    );

    it(
        'comes to the lake, where the spirits say why, and to the mayor, who says where it went',
        async () => {
            await ready(Stage.robedDoorOpen, [3354, 9556], { miningChannel: true, thievingChannel: true, rangingChannel: true });
            await walker.use('Door', 'Open', { near: { x: 3354, y: 9558 } });
            expect(walker.at.y).toBeGreaterThan(9558);
            await walker.go(3366, 9584, 3);
            expect(stageOf(self())).toBe(Stage.atTheLake);
            const said = (
                await walker.talk('Nirrie', [
                    'I come as an emissary from the people of Nardah.',
                    'Is there anything they can do to get their fountain working again?',
                ])
            ).join(' ');
            expect(said).toContain('Yes, it was indeed we');
            expect(said).toContain('the curse shalt stand.');
            expect(stageOf(self())).toBe(Stage.heardTheSpirits);

            await put(3440, 2915);
            const told = (await walker.talk('Awusah the Mayor')).join(' ');
            expect(told).toContain("there's a strange deep crevice in the desert to the west of here.");
            expect(stageOf(self())).toBe(Stage.knowsOfTheCrevice);
        },
        PLAY,
    );

    it(
        'trades the sole of the mayor with the genie in the crevice',
        async () => {
            await ready(Stage.knowsOfTheCrevice, [3377, 2906], {}, ['rs:rope', 'rs:knife']);
            expect((await walker.useOn('rs:rope', 'Crevice', 'object')).join(' ')).toContain('You climb down the rope.');
            expect(at()).toEqual([3374, 9305]);
            // It is dark down there, and without a light the insects come fifteen ticks after one has landed (3199, t10386)
            journal.splice(0);
            await time.advance(16);
            expect(ticksOf(journal, 'line', 'You hear tiny insects skittering over the ground...')).toHaveLength(1);
            give('rs:bullseye_lantern:4550');
            await time.advance(2);
            await walker.use('Door', 'Open', { near: { x: 3371, y: 9312 } });
            const deal = (
                await walker.talk('Genie', [
                    "I'm after a statue that was thrown down here.",
                    'Maybe I can make a deal for it?',
                    'Ok I agree to the deal.',
                ])
            ).join(' ');
            expect(deal).toContain('the sole of the mayor of Nardah?');
            expect(stageOf(self())).toBe(Stage.dealt);

            give('rs:shoes');
            await walker.combine('rs:knife', 'rs:shoes');
            expect(walker.count('rs:sole')).toBe(2);
            expect((await walker.talk('Genie')).join(' ')).toContain('You trade the sole for the statuette.');
            expect([walker.count('rs:sole'), walker.count(STATUETTE)]).toEqual([1, 1]);
            await walker.use('Door', 'Open', { near: { x: 3371, y: 9312 } });
            await walker.use('Rope', 'Climb');
            expect(at()).toEqual([3375, 2904]);
        },
        PLAY,
    );

    it(
        'is over as the statuette stands on its plinth',
        async () => {
            await ready(Stage.hasStatuette, [3426, 2925], {}, [STATUETTE, 'rs:ballad', 'rs:sole']);
            const page = await reads();
            expect(page).toContain('I spoke to Awusah the mayor of Nardah.');
            expect(page).toContain('We have completed the trade.');
            expect(page).toContain('I should put the statuette back in the shrine in Nardah.');
            const before = self().skills.prayer.exp;
            await walker.useOn(STATUETTE, 'Statuette Plinth', 'object');
            expect([isDone(self()), await shown()]).toEqual([true, 60]);
            expect(self().skills.prayer.exp - before).toBe(8_000);
            expect([walker.count(STATUETTE), walker.count('rs:ballad'), walker.count('rs:sole')]).toEqual([0, 0, 0]);
            expect(self().getQuest(QUEST_ID).complete).toBe(true);
            await walker.closeScreen();
            const finished = await reads();
            expect(finished).toContain('The curse is lifted and the town has its water supply back.');
            expect(finished).toContain('QUEST COMPLETE!');
            await walker.use('Elidinis Statuette', 'Pray-at');
            expect(self().skills.hitpoints.level).toBe(106);
            await put(3440, 2915);
            expect((await walker.talk('Awusah the Mayor')).join(' ')).toContain('the water is flowing freely.');
            await put(3438, 2893);
            expect((await walker.talk('Usi')).join(' ')).toContain("You're pretty much a local hero now.");
            await put(3422, 2916);
            expect((await walker.talk('Ali the Carter', ["I think I'll give it a miss."])).join(' ')).toContain(
                'Business here really seems to have dried up.',
            );
            expect((await walker.talk('Rokuh', ["How's business, now that the curse has gone?"])).join(' ')).toContain(
                'all my friends are much happier too',
            );
        },
        PLAY,
    );
});
