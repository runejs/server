import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { turnClock } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { LADDER, LADDER_AT } from '@plugins/quests/monks-friend/ladder';
import { CEDRIC, MONK, OMAD, Stage, isDone, stageOf } from '@plugins/quests/monks-friend/stages';
import { PARTY_BALLOONS } from '@plugins/world/party-room/balloons';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Monk's Friend from Brother Omad's sleepless week to the party, on foot and by the client: the ring of stones and its ladder, the thieves'
 * cave, Brother Cedric's water and wood, a dance among balloons, and the scroll.
 */
describe("Monk's Friend", () => {
    const PLAY = 900_000;
    const DANCE = 866;
    const LIQUID = 2401;
    const WITH_OMAD = [2604, 3210] as const;
    const BESIDE_THEM = [2607, 3210, 0] as const;
    const WITH_CEDRIC = [2611, 3258] as const;
    /** South of the ladder, the one side it is climbed from. */
    const IN_THE_RING = [2561, 3221] as const;
    const NORTH_OF_IT = [2561, 3223] as const;
    /** Three tiles from the ladder's: too far for it to come. */
    const BY_THE_RING = [2561, 3225] as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    let words: { tick: number; who: string; says: string; dances: boolean }[];

    const stage = (): number => stageOf(walker.me);
    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (): Promise<number> => (await player.varp(30)).value >>> 0;
    const at = async () => [stage(), await varp()];
    const spawnedOn = (x: number, y: number): LandscapeObject[] =>
        walker.me.instance.getTileModifications(new Position(x, y, 0)).mods.spawnedObjects;
    const ladder = () => spawnedOn(LADDER_AT.x, LADDER_AT.y).find(({ objectId }) => objectId === LADDER);
    const balloons = (): LandscapeObject[] => {
        const lying: LandscapeObject[] = [];
        for (let x = 2598; x <= 2614; x++) {
            for (let y = 3203; y <= 3222; y++) {
                lying.push(...spawnedOn(x, y).filter(({ objectId }) => PARTY_BALLOONS.includes(`rs:object/${objectId}`)));
            }
        }
        return lying;
    };
    /** The nearest that can be clicked: one in the corner behind an altar is hidden from every side. */
    const burstsOne = async (): Promise<void> => {
        const away = ({ x, y }: LandscapeObject) => Math.hypot(x - walker.at.x, y - walker.at.y);
        for (const { x, y } of balloons().sort((one, other) => away(one) - away(other))) {
            const isBurst = await walker.use('Party Balloon', 'Burst', { near: { x, y } }).then(
                () => true,
                (error: Error) => {
                    if (!error.message.includes('is not offered')) {
                        throw error;
                    }
                    return false;
                },
            );
            if (isBurst) {
                return;
            }
        }
        throw new Error('No balloon could be clicked');
    };
    /** Writes down what somebody says over their head, and whether they dance to it. */
    const hearsOverhead = (who: string, actor: Player | Npc) => {
        // By the journal's clock
        const now = () => walker.me.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1);
        let danced = -1;
        const plays = actor.playAnimation.bind(actor);
        actor.playAnimation = animation => {
            danced = animation === DANCE ? now() : danced;
            plays(animation);
        };
        const hears = (speaks: (says: string) => void) => (says: string) => {
            words.push({ tick: now(), who, says, dances: danced === now() });
            speaks(says);
        };
        // An NPC's overhead is its say
        if ('say' in actor) {
            actor.say = hears(actor.say.bind(actor));
        } else {
            actor.overhead = hears(actor.overhead.bind(actor));
        }
    };
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, "Monk's Friend");
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 30, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2563, y: 3230 },
            skills: { woodcutting: 40, hitpoints: 90, defence: 90 },
            settings: { runEnabled: true },
            inventory: ['rs:jug_of_water', 'rs:bronze_axe'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        words = [];
        hearsOverhead('player', walker.me);
        for (const [who, key] of Object.entries({ omad: OMAD, cedric: CEDRIC, monk: MONK })) {
            scene.world.findNpcsByKey(key).forEach(npc => hearsOverhead(who, npc));
        }
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'finds nothing in the ring of stones, a drunk monk by a cart and peace in the monastery before it is asked for help',
        async () => {
            await walker.go(...IN_THE_RING);
            await walker.step(5);
            expect([ladder(), ticksOf(journal, 'line', 'ladder')]).toEqual([undefined, []]);

            await walker.go(...WITH_OMAD, 1);
            words.splice(0);
            await walker.useNpc('Monk', 'Talk-to');
            expect(words.map(({ who, says }) => [who, says])).toEqual([['monk', 'Peace brother']]);

            await walker.go(...WITH_CEDRIC, 1);
            const drunk = said(await walker.talk('Brother Cedric'));
            expect(drunk).toContain('Honey, money, woman and wine!');
            expect(ticksOf(journal, 'line', 'The old monk has had too much to drink.')).toHaveLength(1);
            expect(await at()).toEqual([0, 0]);
            expect(await page()).toContain('I can start this quest by speaking to Brother Omad in the');
        },
        PLAY,
    );

    it(
        'is asked by Omad for the blanket',
        async () => {
            await walker.go(...WITH_OMAD, 1);
            const busy = said(await walker.talk('Brother Omad', ["Sorry! I'm too busy to hear your problems!"]));
            expect(busy).toContain("I haven't slept in a week!");
            expect(stage()).toBe(0);
            const asked = said(await walker.talk('Brother Omad', ["Why can't you sleep, what's wrong?", 'Can I help at all?']));
            expect(asked).toContain("It's hidden under a ring of stones.");
            expect(await at()).toEqual([Stage.looksForBlanket, 10]);
            expect(said(await walker.talk('Brother Omad'))).toContain('I need some sleep!');
            words.splice(0);
            await walker.useNpc('Monk', 'Talk-to');
            expect(words.map(({ who, says }) => [who, says])).toEqual([['monk', '*yawn*']]);
        },
        PLAY,
    );

    it(
        'has a ladder appear in the ring, for 200 ticks, and again for whoever is there when it has gone',
        async () => {
            await walker.go(...BY_THE_RING);
            await walker.step(4);
            expect(ladder()).toBeUndefined();
            await walker.go(...IN_THE_RING);
            await walker.step(2);
            const [first] = ticksOf(journal, 'line', 'A ladder mysteriously appears.');
            expect(ladder()).toMatchObject({ orientation: 1 });
            expect(await walker.seen('Ladder', 'object', { near: LADDER_AT })).toMatchObject({ id: LADDER, at: { x: 2561, y: 3222 } });
            for (let tick = 0; tick < 210 && ticksOf(journal, 'line', 'A ladder mysteriously appears.').length < 2; tick++) {
                await walker.step();
            }
            const [, second] = ticksOf(journal, 'line', 'A ladder mysteriously appears.');
            expect([199, 200]).toContain(second - first);
        },
        PLAY,
    );

    it(
        'brings the blanket out of the cave and is thanked for it',
        async () => {
            await walker.go(...NORTH_OF_IT);
            const steps = journal.length;
            await walker.climb('Climb-down', LADDER_AT);
            const above = journal.slice(steps).filter(({ what, detail }) => what === 'step' && String(detail).split(',')[1].length === 4);
            expect(above.at(-1)?.detail).toBe(IN_THE_RING.join());
            expect(walker.at).toEqual({ x: 2561, y: 9621, level: 0 });
            await walker.go(2570, 9603);
            await walker.take('rs:child_s_blanket');
            await walker.go(2561, 9621);
            await walker.climb('Climb-up', { x: 2561, y: 9622 });
            expect(walker.at).toEqual({ x: 2561, y: 3221, level: 0 });
            await walker.go(...WITH_OMAD, 1);
            const given = said(await walker.talk('Brother Omad'));
            expect(given).toContain('You hand the monk the childs blanket.');
            expect([walker.count('rs:child_s_blanket'), ...(await at())]).toEqual([0, Stage.returnedBlanket, 20]);
            expect(said(await walker.talk('Monk'))).toContain("Can't wait for the party!");
        },
        PLAY,
    );

    it(
        'is sent after Cedric and the wine',
        async () => {
            const refused = said(await walker.talk('Brother Omad', ["Who's Brother Cedric?", 'Can I come to the party?']));
            expect(refused).toContain('Of course, but we need the wine first.');
            expect(stage()).toBe(Stage.returnedBlanket);
            await walker.talk('Brother Omad', ["Who's Brother Cedric?", 'Where should I look?']);
            expect(await at()).toEqual([Stage.looksForCedric, 30]);
            expect(said(await walker.talk('Brother Omad'))).toContain('Well, keep looking, we need that wine!');
            expect(await page()).toContain('I agreed to find Brother Cedric.');
        },
        PLAY,
    );

    it(
        'sobers Cedric up and mends his cart',
        async () => {
            await walker.go(...WITH_CEDRIC, 1);
            expect(said(await walker.talk('Brother Cedric'))).toContain('Pleashhh, find me a jug of water.');
            expect(await at()).toEqual([Stage.findsWater, 40]);
            journal.splice(0);
            words.splice(0);
            const sober = said(await walker.talk('Brother Cedric', ["No, I've helped enough monks today!"]));
            expect(sober).toContain("Aah! That's better!");
            expect(sober).toContain("In that case I'd better drink more wine!");
            const [gulp] = words;
            expect(gulp).toMatchObject({ who: 'cedric', says: 'Gulp...gulp!' });
            expect(ticksOf(journal, 'sound', LIQUID)).toEqual([gulp.tick]);
            expect([walker.count('rs:jug_of_water'), ...(await at())]).toEqual([0, Stage.gaveWater, 50]);
            await walker.talk('Brother Cedric', ["Yes, I'd be happy to!"]);
            expect(await at()).toEqual([Stage.findsWood, 60]);
            expect(said(await walker.talk('Brother Cedric'))).toContain("Not yet, I'm afraid.");
            for (let tries = 0; tries < 10 && !walker.count('rs:logs'); tries++) {
                await walker.use('Tree', 'Chop down');
            }
            const logs = walker.count('rs:logs');
            expect(logs).toBeGreaterThan(0);
            await walker.go(...WITH_CEDRIC, 1);
            expect(said(await walker.talk('Brother Cedric'))).toContain('You hand Cedric some logs.');
            expect([walker.count('rs:logs'), ...(await at())]).toEqual([logs - 1, Stage.cartIsMended, 70]);
            expect(said(await walker.talk('Brother Cedric'))).toContain('Could you tell Omad that I');
        },
        PLAY,
    );

    it(
        'dances with the monks among the balloons, and is paid when it is over',
        async () => {
            await walker.go(...WITH_OMAD, 1);
            // A monk speaks if one is near and in sight as his turn comes: they stroll, and with none there his word goes unsaid, as in Lost City
            const [guest] = scene.world.findNpcsByKey(MONK).filter(({ position: { level } }) => level === 0);
            guest.haltRandomMovement();
            guest.teleport(new Position(...BESIDE_THEM));
            const { woodcutting } = walker.me.skills;
            const before = woodcutting.exp;
            journal.splice(0);
            words.splice(0);
            const invited = said(await walker.talk('Brother Omad'));
            expect(invited).toContain('Brother Omad gives you 8 Law Runes.');
            for (let tick = 0; tick < 60 && !isDone(walker.me); tick++) {
                await walker.step();
            }
            await walker.step();
            guest.resumeWandering();
            const [{ tick: began }] = words;
            const [scroll] = ticksOf(journal, 'opens', 277);
            expect(words.map(({ tick, who, says }) => `${tick - began} ${who}: ${says}`)).toEqual([
                '0 omad: Party!',
                '3 player: Woop!',
                "6 omad: Let's boogie!",
                '9 player: Oh baby!',
                '12 monk: GO!',
                '15 omad: Get down!',
                '18 player: Feel the rhythm!',
                '21 monk: Dance!',
                '24 omad: Oh my!',
                '27 player: Watch me go!',
                '30 monk: You go!',
            ]);
            expect(words.every(({ dances }) => dances)).toBe(true);
            expect(scroll - began).toBe(33);
            const lying = balloons();
            expect(lying.length).toBeGreaterThan(5);
            expect(lying.length).toBeLessThanOrEqual(20);
            expect([isDone(walker.me), walker.count('rs:law_rune'), woodcutting.exp - before]).toEqual([true, 8, 2000]);
            const lines = said(await walker.screen());
            expect(lines).toContain("You have completed the Monk's Friend Quest!");
            expect(lines).toContain('2000 Woodcutting XP');
            await walker.closeScreen();
            expect(await varp()).toBe(80);
        },
        PLAY,
    );

    it(
        'bursts a balloon that has nothing in it, and hears of the party from everybody',
        async () => {
            const before = balloons().length;
            await burstsOne();
            expect(balloons().length).toBeLessThan(before);
            // Stamped on where the player stands now
            const here = ({ at }: { at: { x: number; y: number } }) => at.x === walker.at.x && at.y === walker.at.y;
            expect((await player.look(2)).groundItems.filter(here)).toEqual([]);
            expect(said(await walker.talk('Brother Omad'))).toContain('That was some party!');
            expect(said(await walker.talk('Monk'))).toContain('*hic* What a party! Wow!');
            expect(await page()).toContain('and we danced the night away!');
            await walker.go(...WITH_CEDRIC, 1);
            expect(said(await walker.talk('Brother Cedric'))).toContain('Brother Omad sends you his thanks!');
            // They lie for 200 ticks
            for (let tick = 0; tick < 200 && balloons().length; tick++) {
                await walker.step();
            }
            expect(balloons()).toEqual([]);
            // The ring opens for them ever after
            await walker.go(...IN_THE_RING);
            await walker.step(2);
            expect(ladder()).toBeDefined();
        },
        PLAY,
    );
});
