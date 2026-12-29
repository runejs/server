import { gameId } from '@engine/config/item-keys';
import { BIRD, DEAD_BIRD, TOAD as LAID_TOAD } from '@plugins/minigames/chompy-hunt/hunt';
import { Stage, isDone, stageOf, stateOf } from '@plugins/quests/big-chompy-bird-hunting/stages';
import { ARROW, BOW, RAW, SEASONED, TOAD } from '@plugins/quests/big-chompy-bird-hunting/words';
import { foeOf } from '@plugins/quests/own-foe';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Big Chompy Bird Hunting from Rantz's first word to his thanks, on foot and by the client: arrows out of a tree, bones and feathers, the children's chest, gas and
 * toads from the swamp, Rantz who misses, a bird shot and plucked, seasoned to three tastes, and the hunt that goes on after it.
 */
describe('Big Chompy Bird Hunting', () => {
    const PLAY = 1_800_000;
    const BY_RANTZ = [2632, 2982] as const;
    const BY_CAVE = [2630, 2997] as const;
    const BY_CHEST = [2637, 9396] as const;
    const BY_TREE = [2627, 2977] as const;
    const BY_SWAMP = [2599, 2969] as const;
    /** Bubbles one can get to: half of the pool's rise in the middle of its water, and say so when they are clicked. */
    const AT_THE_BANK = { x: 2601, y: 2967 };
    const IN_CLEARING = [2635, 2967] as const;
    const BY_SPIT = [2632, 2990] as const;
    const SEASONINGS = ['potato', 'onion', 'equa_leaves', 'cabbage', 'tomato', 'doogle_leaves'].map(each => `rs:${each}`);
    const CHEST = { shut: 3377, open: 3378 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const heard = (line: string): number[] => ticksOf(journal, 'line', line);
    const stage = (): number => stageOf(walker.me);
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Big Chompy Bird Hunting');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const entersCave = async () => {
        await walker.go(...BY_CAVE, 1);
        await walker.use('Cave entrance', 'Enter');
        expect(walker.at.y).toBeGreaterThan(9000);
    };
    const leavesCave = async () => {
        await walker.go(2647, 9379, 1);
        await walker.use('Cave exit', 'Walk through');
        expect(walker.at.y).toBeLessThan(9000);
    };
    /** As many toads as one can carry, out of one filling of the bellows. */
    const fetchesToads = async () => {
        await walker.go(...BY_SWAMP, 2);
        const bellows = ['rs:ogre_bellows', 'rs:ogre_bellows_1', 'rs:ogre_bellows_2'].find(key => walker.count(key));
        if (bellows) {
            await walker.useOn(bellows, 'Swamp bubbles', 'object', { near: AT_THE_BANK });
        }
        expect(walker.count('rs:ogre_bellows_3')).toBe(1);
        while (walker.count(TOAD) < 3) {
            const full = ['rs:ogre_bellows_3', 'rs:ogre_bellows_2', 'rs:ogre_bellows_1'].find(key => walker.count(key))!;
            await walker.useOn(full, 'Swamp toad', 'npc');
        }
    };
    const about = (key: string) => foeOf(walker.me, [key]);
    /** Lays toad after toad, till `done`; `meanwhile` is what one does with a bird that is there. */
    const hunts = async (
        [x, y]: readonly [number, number],
        done: () => boolean,
        meanwhile: () => Promise<unknown> = () => walker.step(),
    ) => {
        for (let rounds = 0; rounds < 12 && !done(); rounds++) {
            if (!walker.count(TOAD)) {
                await fetchesToads();
            }
            while (walker.count(TOAD) && !done()) {
                if (!about(LAID_TOAD) && !about(BIRD)) {
                    await walker.go(x, y, 1);
                    await walker.item(TOAD, 'Drop');
                    await walker.step(3);
                }
                await (about(BIRD) ? meanwhile() : walker.step());
            }
            while ((about(LAID_TOAD) || about(BIRD)) && !done()) {
                await (about(BIRD) ? meanwhile() : walker.step());
            }
        }
        expect(done()).toBe(true);
    };
    const shoots = async () => {
        await walker.useNpc('Chompy bird', 'Attack', { quiet: 0 }).catch(() => null);
        // Till it has gone, one way or the other: the dead one is another, and may have its number in the world
        while (about(BIRD)) {
            await walker.step();
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 246, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2634, y: 2984 },
            // Strong enough for the ogres about to let them be
            skills: {
                hitpoints: 99,
                attack: 99,
                strength: 99,
                defence: 99,
                ranged: 80,
                cooking: 99,
                woodcutting: 60,
                fletching: 20,
                crafting: 20,
            },
            settings: { runEnabled: true },
            inventory: [
                { itemId: gameId('rs:rune_axe'), amount: 1 },
                { itemId: gameId('rs:coins'), amount: 100 },
                { itemId: gameId('rs:feather'), amount: 60 },
                ...Array.from({ length: 5 }, () => ({ itemId: gameId('rs:bones_wolf'), amount: 1 })),
                ...SEASONINGS.map(key => ({ itemId: gameId(key), amount: 1 })),
            ],
        });
        ({ player, time } = await scene.begin());
        // The wolves among the toads are not to be impressed: whoever hunts there kills them or takes food along, and that is not what is looked at
        scene.world.findNpcsByKey('rs:wolf').forEach(wolf => wolf.despawn());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is a stranger to the ogres, and leaves their chest alone',
        async () => {
            expect(await page()).toContain('I can start this quest by speaking to the ogre');
            await entersCave();
            expect(said(await walker.talk('Fycie', [], 'Talk'))).toContain('We not talk to wierdly');
            expect(said(await walker.talk('Bugs', [], 'Talk'))).toContain('him chasey sneaky da chompy');
            await walker.go(...BY_CHEST, 1);
            await walker.use(CHEST.shut, 'Unlock');
            expect(heard(`Perhaps you'd better ask permission before opening this.`)).toHaveLength(1);
            await leavesCave();
        },
        PLAY,
    );

    it(
        'promises Rantz his stabbers, and buys what the children have for it',
        async () => {
            await walker.go(...BY_RANTZ, 1);
            const talk = said(await walker.talk('Rantz', [`What's a 'chompy'?`, `Ok, I'll make you some 'stabbers'.`]));
            expect(talk).toContain('you need sticksies from achey tree');
            expect(stage()).toBe(Stage.started);
            expect(await page()).toContain('I agreed to get');
            await entersCave();
            const feathers = walker.count('rs:feather');
            await walker.talk('Fycie', [`Ok, I'll give you 50 bright pretties.`], 'Talk');
            await walker.talk('Bugs', [`Ok, I'll give you 10 bright pretties.`], 'Talk');
            expect([walker.count('rs:feather') - feathers, walker.count('rs:chisel'), walker.count('rs:knife')]).toEqual([25, 1, 1]);
            expect(walker.count('rs:coins')).toBe(40);
            expect(said(await walker.talk('Fycie', [], 'Talk'))).toContain(`I don't got no more flufsies`);
            await leavesCave();
        },
        PLAY,
    );

    it(
        'makes ogre arrows out of a tree, bones and feathers, and gives him six',
        async () => {
            const has = (key: string, many: number) => walker.count(key) >= many;
            for (let tries = 0; tries < 30 && !has('rs:ogre_arrow_shaft', 12); tries++) {
                await walker.go(...BY_TREE, 2);
                // Felled, the few that stand there take their time to grow again
                await walker.use('Achey Tree', 'Chop').catch(() => walker.step(20));
                while (walker.count('rs:achey_logs')) {
                    await walker.combine('rs:knife', 'rs:achey_logs');
                }
            }
            while (walker.count('rs:bones_wolf')) {
                await walker.combine('rs:chisel', 'rs:bones_wolf');
            }
            while (has('rs:ogre_arrow_shaft', 1) && has('rs:feather', 4)) {
                await walker.combine('rs:feather', 'rs:ogre_arrow_shaft');
            }
            while (has('rs:flighted_ogre_arrow', 1) && has('rs:wolfbone_arrowtips', 1)) {
                await walker.combine('rs:wolfbone_arrowtips', 'rs:flighted_ogre_arrow');
            }
            const made = walker.count(ARROW);
            expect(made).toBeGreaterThanOrEqual(12);
            await walker.go(...BY_RANTZ, 1);
            const talk = said(
                await walker.talk('Rantz', [`Where do we put the 'fatsy toadies'?`, 'How do we make the chompys come?', 'Ok, thanks.']),
            );
            expect(talk).toContain('Rantz takes six ogre arrows off you.');
            expect([walker.count(ARROW), stage()]).toEqual([made - 6, Stage.heardOfToads]);
        },
        PLAY,
    );

    it(
        'lifts the rock off the chest, has the bellows, and blows up three toads',
        async () => {
            await entersCave();
            expect(said(await walker.talk('Bugs', [], 'Talk'))).toContain('da locked box');
            for (let tries = 0; tries < 20 && stage() < Stage.movedRock; tries++) {
                await walker.go(...BY_CHEST, 1);
                await walker.use(CHEST.shut, 'Unlock');
            }
            expect(stage()).toBe(Stage.movedRock);
            expect(said(await walker.use(CHEST.open, 'Search'))).toContain('find a pair of ogre bellows');
            await leavesCave();
            await walker.go(...BY_SWAMP, 2);
            await walker.useOn('rs:ogre_bellows', 'Swamp toad', 'npc');
            expect(heard('The air seems too thin to stay in the toad.')).toHaveLength(1);
            await fetchesToads();
            expect([walker.count(TOAD), walker.count('rs:ogre_bellows')]).toEqual([3, 1]);
        },
        PLAY,
    );

    it(
        'is shown the clearing, lays a toad, and sees Rantz miss the bird it draws',
        async () => {
            await walker.go(...BY_RANTZ, 1);
            await walker.item(TOAD, 'Drop');
            expect(said(await walker.hearOut())).toContain('not sure where Rantz told you');
            expect(said(await walker.talk('Rantz'))).toContain('The ogre points to a clearing to the south.');
            expect(stage()).toBe(Stage.knowsClearing);
            await walker.item(TOAD, 'Drop');
            await walker.step(2);
            expect(heard('This is too far away for Rantz to shoot the chompy bird.')).toHaveLength(1);
            await hunts(IN_CLEARING, () => stage() === Stage.rantzHasMissed);
            expect(heard('Rantz keeps missing the chompy bird...').length).toBeGreaterThanOrEqual(1);
            expect(await page()).toContain(`doesn't seem to be a very good shot`);
        },
        PLAY,
    );

    it(
        'is lent the bow, and shoots, plucks and shows him a bird of their own',
        async () => {
            await walker.go(...BY_RANTZ, 1);
            await walker.talk('Rantz', ['Come on, let me have a go...', `I'm actually quite strong... please let me try.`]);
            expect([stage(), walker.count(BOW)]).toEqual([Stage.hasBow, 1]);
            await walker.item(BOW, 'Wield');
            await walker.item(ARROW, 'Wield');
            await walker.step(2);
            const seen = jest.spyOn(walker.me, 'playGraphics');
            await hunts(IN_CLEARING, () => stage() === Stage.hasShotOne, shoots);
            // The ogre bow's arrow sets off lower than any other's (CB-134)
            const launches = seen.mock.calls.filter(([{ id }]) => id === 243).map(([{ height }]) => height);
            seen.mockRestore();
            expect([...new Set(launches)]).toEqual([50]);
            await walker.useNpc('Chompy bird', 'Pluck');
            await walker.take(RAW);
            expect(await page()).toContain('raw chompy');
            await walker.go(...BY_RANTZ, 1);
            expect(said(await walker.talk('Rantz'))).toContain('you musta got a lucky shot');
            expect(stage()).toBe(Stage.isToCook);
        },
        PLAY,
    );

    it(
        'asks the children what they want on it, cooks it, and is thanked',
        async () => {
            await walker.go(...BY_SPIT, 1);
            expect(said(await walker.useOn(RAW, 'Ogre spit-roast', 'object'))).toContain('You need to find what Bugs wants');
            await entersCave();
            await walker.talk('Fycie', [], 'Talk');
            await walker.talk('Bugs', [], 'Talk');
            await leavesCave();
            const { wishes } = stateOf(walker.me);
            expect(Object.keys(wishes!).sort()).toEqual(['bugs', 'fycie', 'rantz']);
            await walker.go(...BY_SPIT, 1);
            expect(said(await walker.useOn(RAW, 'Ogre spit-roast', 'object'))).toContain('to make a seasoned chompy');
            expect([walker.count(SEASONED), SEASONINGS.filter(key => walker.count(key)).length, stage()]).toEqual([1, 3, Stage.hasCooked]);
            await walker.go(...BY_RANTZ, 1);
            journal.splice(0);
            expect(said(await walker.talk('Rantz'))).toContain('Fycie an Bugs like very much da chompy yumms!');
            const screen = (await walker.screen()).join(' / ');
            for (const line of [
                'You have completed the Chompy Bird Quest!',
                '2 Quest Points, 262 Fletching',
                'Ability to make Ogre Arrows',
            ]) {
                expect(screen).toContain(line);
            }
            await walker.closeScreen();
            expect([isDone(walker.me), walker.count(SEASONED)]).toEqual([true, 0]);
            expect(['fletching', 'cooking', 'ranged'].map(skill => ticksOf(journal, 'experience', skill).length)).toEqual([1, 1, 1]);
            expect(await page()).toContain('QUEST COMPLETE!');
        },
        PLAY,
    );

    it(
        'hunts on elsewhere, a notch for each bird, and sees the hats',
        async () => {
            await fetchesToads();
            await walker.go(...IN_CLEARING, 1);
            await walker.item(TOAD, 'Drop');
            await walker.step(2);
            expect(heard(`Rantz doesn't like it when you chompy hunt on his turf.`)).toHaveLength(1);
            await hunts([2622, 2972], () => (stateOf(walker.me).kills ?? 0) >= 1, shoots);
            expect(heard('You scratch a notch on your bow for the chompy bird kill.')).toHaveLength(1);
            expect(scene.world.findNpcsByKey(DEAD_BIRD).length).toBeGreaterThanOrEqual(1);
            await walker.go(...BY_RANTZ, 1);
            const hats = await walker.talk('Rantz', [
                'Can you show me the hats please?',
                'Ogre Bowman Hat.',
                '-- Hat Menu 2 --',
                '-- Hat Menu 3 --',
                '-- Hat Menu 4 --',
                '-- Hat Menu 5 --',
                '-- Close Hat Menu --',
                'Can I have a hat please?',
            ]);
            expect(said(hats)).toContain('Ogre Bowman hat. 1 Feather Plain. Kills : 30');
            expect(said(hats)).toContain('needs to hunt more chompies');
        },
        PLAY,
    );
});
