import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { CELL_KEYS, LAW_TALISMAN, PRISON_KEY, Stage, hasMark, isDone, stageOf } from '@plugins/quests/troll-stronghold/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { questAt } from './util/quest-at';
import { FROM_THE_BACK, UP, type Way } from './util/trollheim-ways';
import { Walker } from './util/walker/walker';

/**
 * Troll Stronghold whole, on foot and by the client: Denulth's bad news, over the rocks and into the arena, Dad, who will not let the player by
 * until he is beaten; the stronghold, a general's key, the prison, the two pockets and the two cells; and home by the back to Dunstan.
 * plans/server/review/quest-troll-stronghold.md.
 *
 * Whoever strikes the player is struck back by the scene: these fights have scenes of their own (troll-stronghold-2006, imported-npc-combat).
 */
describe('Troll Stronghold', () => {
    const PLAY = 1_200_000;
    const SOUND = { prisonLock: 1631, door: 62, pick: 2581 };
    const REACHES_IN = 881;
    const PRISON_DOOR = { x: 2848, y: 10107 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const stage = async () => [stageOf(walker.me), (await player.varp(317)).value >>> 0];
    const heard = (what: Entry['what'], detail: Entry['detail']): number[] => ticksOf(journal, what, detail);
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Troll Stronghold');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    /** On foot from one of these ways to the next, and over each, however often a foot slips. */
    const over = async (ways: Way[]): Promise<void> => {
        for (const { id, option, from, to } of ways) {
            const isOver = () => walker.at.x === to[0] && walker.at.y === to[1];
            for (let tries = 0; tries < 20 && !isOver(); tries++) {
                await walker.go(...from);
                await walker.use(id, option, { near: { x: from[0], y: from[1] } });
            }
            expect([id, walker.at.x, walker.at.y]).toEqual([id, ...to]);
        }
    };
    const TO_THE_ARENA = UP.findIndex(({ option }) => option === 'Open');
    const npcOf = (key: string): Npc => scene.world.npcList.find((npc): npc is Npc => npc?.key === key && npc.exists)!;
    /** Out of the reach of a guard who has woken and is after them, until he has dozed off again. */
    const getsAwayFrom = async (asleep: string): Promise<void> => {
        if (npcOf(asleep)) {
            return;
        }
        await walker.go(2824, 10054, 2);
        for (let tick = 0; tick < 60 && !npcOf(asleep); tick++) {
            await walker.step();
        }
        expect([asleep, npcOf(asleep)?.key]).toEqual([asleep, asleep]);
    };
    const falls = async (npc: Npc): Promise<void> => {
        setHitpoints(npc, 1);
        dealDamage(npc, { source: walker.me, damage: 1 });
        await walker.step(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 317, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2899, y: 3531 },
            skills: { agility: 99, thieving: 99, hitpoints: 99, defence: 99, attack: 99, strength: 99, prayer: 99 },
            equipment: { feet: gameId('rs:climbing_boots') },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        questAt(walker.me, 'rs:death_plateau', 'complete');
        // The trolls of these heights are many, and this scene is not about who is the stronger
        walker.me.skills.setLevel('hitpoints', 2000);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is told by Denulth what became of his attack, and promises to bring Godric back',
        async () => {
            await walker.go(2896, 3529, 2);
            const news = said(
                await walker.talk('Denulth', [
                    'How goes your fight with the trolls?',
                    'Is there anything I can do to help?',
                    "I'll get Godric back!",
                ]),
            );
            expect(news).toContain('We made our attack as planned,');
            expect(news).toContain("They captured Dunstan's son, Godric, who we enlisted");
            expect(news).toContain('God speed friend!');
            expect(await stage()).toEqual([Stage.started, 10]);
            expect(await page()).toContain('I promised Denulth that I would rescue Godric');
            expect(said(await walker.talk('Denulth'))).toContain("I've got some climbing boots.");
        },
        PLAY,
    );

    it(
        'comes over the mountain to the arena, whose far door is shut to whoever has not beaten Dad',
        async () => {
            await over(UP.slice(0, TO_THE_ARENA));
            await walker.go(2895, 3619, 1);
            const told = said(await walker.use('Arena Entrance', 'Open', { near: { x: 2897, y: 3619 }, quiet: 5 }));
            expect(told).toContain('No human pass through arena without defeating Dad!');
            expect(hasMark(walker.me, 'wasToldByDad')).toBe(true);
            const dad = npcOf('rs:dad');
            expect(said(await walker.talk('Dad', ['Why are you called Dad?']))).toContain('Troll named after first thing try to eat!');
            expect(said(await walker.talk('Dad', ['I accept your challenge!']))).toContain('Tiny human brave. Dad squish!');
            await walker.step(4);
            setHitpoints(dad, 19);
            dealDamage(dad, { source: walker.me, damage: 5 });
            expect(said(await walker.outcome(["I'll be going now."], 4))).toContain('Stop! You win. Not hurt Dad.');
            expect(await stage()).toEqual([Stage.beatDad, 20]);
            expect(await page()).toContain('I have defeated the Troll Champion.');
        },
        PLAY,
    );

    it(
        'walks through the pass to the stronghold, and has the key to its prison of a general',
        async () => {
            // In the arena already
            await over(UP.slice(TO_THE_ARENA + 1));
            await walker.go(2842, 3691, 1);
            await walker.use('Stronghold', 'Enter');
            expect(walker.at.level).toBe(2);
            expect(hasMark(walker.me, 'enteredStronghold')).toBe(true);
            const general = npcOf('rs:troll_general');
            await walker.go(general.position.x, general.position.y, 3);
            await falls(general);
            await walker.take(PRISON_KEY);
            expect(walker.count(PRISON_KEY)).toBe(1);
            expect(await page()).toContain('I have the prison key.');
        },
        PLAY,
    );

    it(
        'unlocks the prison with it, once',
        async () => {
            await walker.go(2845, 10108, 1);
            await walker.climb('Climb-down', { x: 2843, y: 10108 });
            await walker.go(2846, 10107, 1);
            journal.splice(0);
            await walker.use('Prison Door', 'Unlock', { near: PRISON_DOOR, quiet: 4 });
            expect(heard('line', 'You unlock the prison door.')).toHaveLength(1);
            // Its lock and the door itself in one tick, as recorded (OSRS 740 t1471)
            expect(heard('sound', SOUND.prisonLock)).toEqual(heard('sound', SOUND.door));
            expect([walker.count(PRISON_KEY), ...(await stage())]).toEqual([0, Stage.enteredPrison, 30]);
            expect(walker.at.x).toBeGreaterThanOrEqual(PRISON_DOOR.x);
        },
        PLAY,
    );

    it(
        'speaks to both prisoners through the bars, and finds their cells locked',
        async () => {
            await walker.climb('Climb-down', { x: 2852, y: 10107 });
            await walker.go(2834, 10080, 1);
            expect(said(await walker.talk('Godric'))).toContain('One of the guards is bound to have it.');
            expect(said(await walker.talk('Eadgar'))).toContain("It's on the guard's belt, silly.");
            await walker.go(2834, 10080, 1);
            journal.splice(0);
            await walker.use('Cell Door', 'Unlock', { near: { x: 2832, y: 10078 } });
            expect(heard('line', 'You need a key to unlock this door.')).toHaveLength(1);
        },
        PLAY,
    );

    it.each([
        ['Twig', 'rs:twig:1128', 'Godric', CELL_KEYS.godric, { x: 2832, y: 10078 }, 'Thank you, my friend.'],
        ['Berry', 'rs:berry:1129', 'Eadgar', CELL_KEYS.eadgar, { x: 2832, y: 10082 }, "Thanks! I'm off back home!"],
    ])(
        "picks %s's pocket as he sleeps (%s), and lets %s out",
        async (guard, asleep, prisoner, key, cell, thanks) => {
            // No better a thief than the quest asks for: nearly every other try wakes him
            walker.me.skills.setLevel('thieving', 30);
            for (let tries = 0; tries < 20 && !walker.count(key); tries++) {
                await getsAwayFrom(asleep);
                journal.splice(0);
                await walker.go(2834, 10080, 1);
                await walker.useNpc(guard, 'Pickpocket', { quiet: 3 });
            }
            const [tried] = heard('line', "You attempt to pick the guard's pocket.");
            expect(heard('line', "You pick the guard's pocket and find a key.")).toEqual([tried + 1]);
            expect(heard('gesture', REACHES_IN)).toEqual([tried + 1]);
            expect(heard('sound', SOUND.pick)).toEqual([tried + 1]);

            const captive = npcOf(prisoner === 'Godric' ? 'rs:godric' : 'rs:eadgar');
            await walker.go(2834, 10080, 1);
            const freed = said(await walker.use('Cell Door', 'Unlock', { near: cell, quiet: 4 }));
            expect(freed).toContain(thanks);
            expect(heard('line', 'You unlock the cell door.')).toHaveLength(1);
            expect(walker.count(key)).toBe(0);
            for (let tick = 0; tick < 60 && captive.exists; tick++) {
                await walker.step();
            }
            // Through the door and off to the south, on his own feet
            expect([captive.exists, captive.position.y < 10060]).toEqual([false, true]);
        },
        PLAY,
    );

    it(
        'leaves by the back, and tells Dunstan, who has nothing to give but an heirloom',
        async () => {
            expect(await stage()).toEqual([Stage.freedGodric, 40]);
            expect(await page()).toContain("I've rescued Godric and Mad Eadgar.");
            await walker.go(2824, 10051, 1);
            await walker.use('Exit', 'Open');
            expect(walker.at.y).toBeLessThan(4000);
            await over(FROM_THE_BACK);
            await walker.go(2896, 3529, 2);
            expect(said(await walker.talk('Denulth'))).toContain('You should hurry to tell Dunstan, he will be overjoyed!');
            await walker.go(2920, 3573, 2);
            expect(said(await walker.talk('Dunstan'))).toContain('perhaps you will accept this family heirloom.');
            await walker.window();
            expect((await walker.screen()).join(' ')).toContain('Troll Stronghold!');
            await walker.closeScreen();
            expect([isDone(walker.me), walker.count(LAW_TALISMAN)]).toEqual([true, 1]);
            expect(await page()).toContain('QUEST COMPLETE!');
        },
        PLAY,
    );

    it(
        'gives another talisman to whoever has lost theirs, and none to whoever has it',
        async () => {
            expect(said(await walker.talk('Dunstan', ['How is your son getting on?', 'Nothing, thanks.']))).toContain(
                'He has just been promoted to Sergeant!',
            );
            walker.me.inventory.clear();
            expect(said(await walker.talk('Dunstan', ['Can I have another law talisman?']))).toContain('Dunstan hands you a law talisman.');
            expect(walker.count(LAW_TALISMAN)).toBe(1);
        },
        PLAY,
    );
});
