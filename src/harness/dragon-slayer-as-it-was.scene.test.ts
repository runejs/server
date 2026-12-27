import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * Dragon Slayer by tip.it (30 July 2006), the RuneScape wiki (25 November 2006) and films of December 2006 to February 2007 (VPxaojkZOF4,
 * bU8sQbojKH4, tmPf68hogzw), where its own scenes do not show it: another key for the maze, the key of each kind there and its doors, the third piece
 * first and got with arrows, all that Klarense is asked, a captain put off, and the secret wall from either side.
 */
describe('Dragon Slayer as it was', () => {
    const QUEST = 'rs:dragon_slayer';
    const BY_OZIACH = { x: 3068, y: 3516 };
    const BY_KLARENSE = { x: 3047, y: 3203 };
    const OUTSIDE_WORMBRAINS_CELL = { x: 3011, y: 3186 };
    const IN_THE_HOLED_HOLD = { x: 3047, y: 9640, level: 1 };
    const IN_THE_READY_HOLD = { x: 3047, y: 9640, level: 3 };
    const HOLE = { x: 3047, y: 9639 };
    const SECRET_WALL = { x: 2836, y: 9600 };
    const OUTSIDE_ELVARGS_GATE = { x: 2846, y: 9636 };
    const ELVARGS_GATE = { x: 2847, y: 9636 };
    const ORACLE_ASKED = { oracle: 1, knowsAboutShield: true, knowsAboutGoblin: true };
    const [SPOKEN_TO_OZIACH, NED_HAS_THE_MAP, SAILED] = [2, 8, 9];
    /** By the guide's colours: who has the key, the key, and a door of that colour. */
    const KEYS: [kind: string, npc: string, key: string, door: number, at: { x: number; y: number; level?: number }][] = [
        ['a rat, red', 'rs:giant_rat:748', 'rs:key:1543', 2596, { x: 2926, y: 3248 }],
        ['a ghost, orange', 'rs:ghost:749', 'rs:key:1544', 2597, { x: 2931, y: 3250, level: 1 }],
        ['a skeleton, yellow', 'rs:skeleton:750', 'rs:key:1545', 2598, { x: 2928, y: 3249, level: 2 }],
        ['a zombie, blue', 'rs:zombie:751', 'rs:key:1546', 2599, { x: 2931, y: 9643 }],
        ['Melzar, magenta', 'rs:melzar_the_mad', 'rs:key:1547', 2600, { x: 2929, y: 9652 }],
        ['the lesser demon, green', 'rs:lesser_demon:752', 'rs:key:1548', 2601, { x: 2936, y: 9655 }],
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const at = (progress: number, state: object = {}): void => {
        q.me().setQuestProgress(QUEST, progress);
        Object.assign(q.me().getQuest(QUEST).metadata, state);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1745, leaveOutNpcSpawns: [] });
        const best = { attack: 99, strength: 99, defence: 99, hitpoints: 99, ranged: 99 };
        scene.placePlayer({ at: BY_OZIACH, skills: best, settings: { autoRetaliateEnabled: false } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    beforeEach(async () => {
        q.me().inventory.clear();
        q.me().interfaceState.closeAllSlots();
        await time.advance(1);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('4: Oziach has another key for one who has lost theirs', async () => {
        at(SPOKEN_TO_OZIACH, ORACLE_ASKED);
        const asks = [
            'So where can I find this dragon?',
            'Where is the first piece of the map?',
            "Ok I'll try and get everything together.",
        ];
        expect(await q.talksTo('rs:oziach', asks)).toContain('Oziach hands you a key.');
        expect(q.held('rs:maze_key')).toBe(1);
        expect(await q.talksTo('rs:oziach', asks)).not.toContain('Oziach hands you a key.');
        expect(q.held('rs:maze_key')).toBe(1);
    }, 240_000);

    it.each(KEYS)(
        '5: the key of %s, lies where they fell, and opens a door of its colour once',
        async (_, npc, key, door, where) => {
            await q.goTo(where);
            const { x, y, level } = q.me().position;
            const theirs = (await scene.world.spawnNpc(npc, new Position(x, y, level), 'SOUTH', 0, q.me().instance, {
                respawn: false,
            })) as Npc;
            await time.advance(1);
            dealDamage(theirs, { damage: 500, source: q.me() });
            await q.until(() => !theirs.exists, 12);
            await time.advance(2);
            expect(await q.lies(key)).toBe(true);

            q.give({ [key]: 1 });
            await q.goTo(where);
            await q.clicks(door, where, 'Open');
            expect(await q.told(5)).toContain('This door is securely locked.');
            const before = q.me().position.key;
            await q.uses(key, `object:${door}@${where.x},${where.y}`);
            expect(await q.told(6)).toContain('The key disintegrates as it unlocks the door...');
            expect([q.held(key), q.me().position.key === before]).toEqual([0, false]);
        },
        240_000,
    );

    it('8 and 10: the third piece before the others, from a goblin shot through his bars', async () => {
        at(SPOKEN_TO_OZIACH, ORACLE_ASKED);
        await q.goTo(OUTSIDE_WORMBRAINS_CELL);
        q.me().equipment.set(3, { itemId: 841, amount: 1 });
        q.me().equipment.set(13, { itemId: 882, amount: 200 });
        q.me().equipmentChanged();
        await time.advance(1);
        const wormbrain = q.near('rs:wormbrain');
        await clickInView(player, time, `npc:${wormbrain.worldIndex}`, 'Attack');
        await q.until(() => !wormbrain.exists, 150);
        await time.advance(2);
        expect(await q.lies('rs:map_part:1536')).toBe(true);
        expect(q.me().position.x).toBeLessThanOrEqual(OUTSIDE_WORMBRAINS_CELL.x + 1);
        q.me().equipment.clear();
        q.me().equipmentChanged();
    }, 300_000);

    it('11: the four things Klarense is asked, and a price that is turned down', async () => {
        at(SPOKEN_TO_OZIACH);
        q.give({ 'rs:coins': 2000 });
        await q.goTo(BY_KLARENSE);
        const said = await q.talksTo('rs:klarense', ["I don't suppose I could buy it?", "I'm not paying that much for a broken boat!"]);
        for (const line of [
            "You're interested in a trip on the Lady Lumbridge are you?",
            'Do you know when she will be seaworthy?',
            "Would you take me to Crandor Isle when it's ready?",
            'Ah well, nevermind.',
            'How does 2000 gold sound for a price?',
            "I'll even throw in my Cabin boy Jenkins for free!",
            'Yep, sounds good.',
        ]) {
            expect(said).toContain(line);
        }
        expect([q.me().getQuest(QUEST).progress, q.held('rs:coins')]).toEqual([SPOKEN_TO_OZIACH, 2000]);
    }, 240_000);

    it('12: the hole tells what it wants', async () => {
        at(3, { planks: 0 });
        await q.goTo(IN_THE_HOLED_HOLD);
        const hole = (await player.look(5)).entities.find(({ type, name }) => type === 'object' && name === 'Hole')!;
        expect(hole.at).toMatchObject(HOLE);
        await clickInView(player, time, hole.ref, 'Repair');
        expect(await talkThrough(player, time, [], 30)).toContain("You'll need to use wooden planks on this hole to patch it up.");
    }, 180_000);

    it('14: Ned waits for one who is not ready', async () => {
        at(NED_HAS_THE_MAP, { planks: 3, nedHired: true });
        await q.goTo(IN_THE_READY_HOLD);
        const said = await q.talksTo('rs:ned', ["No, I'm not quite ready yet..."]);
        expect(said).toContain('Ah! There you are! Ready to go?');
        expect([q.me().getQuest(QUEST).progress, q.me().position.level]).toEqual([NED_HAS_THE_MAP, 3]);
    }, 180_000);

    it('16: what Klarense is asked once she has been to Crandor', async () => {
        at(SAILED, { planks: 0, nedHired: false });
        await q.goTo(BY_KLARENSE);
        const said = await q.talksTo('rs:klarense', ['Can I board the ship now?']);
        // The semicolon is on film: juRWRm7hrGM, 0:46
        expect(said).toContain('So; what needs fixing on this ship?');
        expect(said).toContain("What are you going to do now you don't have a ship?");
    }, 180_000);

    it('18: the secret wall is nothing from Karamja until it is known, and a way both ways after that', async () => {
        const crandor = { x: SECRET_WALL.x, y: SECRET_WALL.y };
        const karamja = { x: SECRET_WALL.x, y: SECRET_WALL.y - 1 };
        const wall = async (): Promise<string> =>
            (await player.look(4)).entities.find(
                ({ type, options, at: { x, y } }) =>
                    type === 'object' && options.includes('Open') && x === SECRET_WALL.x && y === SECRET_WALL.y,
            )!.ref;
        const heard: number[] = [];
        const opens = async (): Promise<number> => {
            await clickInView(player, time, await wall(), 'Open');
            const { observations } = await time.advance(8);
            heard.push(...observations.filter(({ type }) => type === 'message.PlaySound').map(({ soundId }) => Number(soundId)));
            return q.me().position.y;
        };
        at(SAILED, { knowsTheWall: false });
        await q.goTo(karamja);
        expect(await opens()).toBe(karamja.y);
        await q.goTo(crandor);
        expect(await opens()).toBe(karamja.y);
        expect(await opens()).toBe(crandor.y);
        // It scrapes, and is no door (OSRS 1858 t20852)
        expect(heard.filter(sound => sound === 2410)).toHaveLength(2);
    }, 240_000);

    it("opens Elvarg's gates to nobody but who is sent to her, and the secret wall to whoever has slain her", async () => {
        const gate = async (): Promise<string> =>
            (await player.look(4)).entities.find(
                ({ type, name, at: { x, y } }) => type === 'object' && name === 'Gate' && x === ELVARGS_GATE.x && y === ELVARGS_GATE.y,
            )!.ref;
        const triesTheGate = async (): Promise<void> => {
            await q.goTo(OUTSIDE_ELVARGS_GATE);
            await clickInView(player, time, await gate(), 'Open');
            expect(await q.told(4)).toEqual(['This gate is locked.']);
            expect(q.me().position).toMatchObject(OUTSIDE_ELVARGS_GATE);
        };
        at(NED_HAS_THE_MAP, { knowsTheWall: false });
        await triesTheGate();
        q.me().setQuestProgress(QUEST, 'complete');
        await time.advance(3);
        q.me().interfaceState.closeAllSlots();
        await time.advance(1);
        await triesTheGate();

        // Never found from Crandor's side, and yet it opens from Karamja's
        await q.goTo({ x: SECRET_WALL.x, y: SECRET_WALL.y - 1 });
        const wall = (await player.look(4)).entities.find(
            ({ type, options, at: { x, y } }) =>
                type === 'object' && options.includes('Open') && x === SECRET_WALL.x && y === SECRET_WALL.y,
        )!;
        await clickInView(player, time, wall.ref, 'Open');
        expect(await q.told(8)).toEqual(['You found a secret door!', 'You remember where the secret door is for future reference.']);
        expect(q.me().position.y).toBe(SECRET_WALL.y);
    }, 240_000);
});
