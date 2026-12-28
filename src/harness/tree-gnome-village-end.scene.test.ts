import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import {
    AMULET,
    BOLREN,
    LOCAL_GNOME,
    ORB,
    ORBS,
    QUEST_ID,
    Stage,
    WARLORD,
    isFriendOfGnomes,
    stageOf,
} from '@plugins/quests/tree-gnome-village/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Tree Gnome Village from the first orb to its end, on foot and by the client: the King's news, the warlord in the hills, the ceremony tick by
 * tick, the scroll, the amulet lost and given again, and the spirit trees.
 */
describe('Tree Gnome Village, from the first orb to the end', () => {
    const PLAY = 1_200_000;
    const BY_RAILING = { x: 2515, y: 3160 };
    const BY_BOLREN = [2541, 3170] as const;
    const KING = 'King Bolren';
    const NORTHERN = ['2541,3171', '2542,3172'];
    const SOUTHERN = ['2541,3168', '2542,3167'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (id: number): Promise<number> => (await player.varp(id)).value >>> 0;
    /** The quest's stage, varp 111, and how many of the orbs the King has got back, out of varp 279. */
    const at = async () => [stageOf(walker.me), await varp(111), ((await varp(279)) >>> 10) & 3];
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Tree Gnome Village');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const intoVillage = async () => {
        await walker.use('Loose Railing', 'Squeeze-through', { near: { x: 2515, y: 3161 } });
        expect(walker.at.y).toBe(3161);
        await walker.go(...BY_BOLREN, 1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 112, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const worn = (key: string) => ({ itemId: gameId(key), amount: 1 });
        scene.placePlayer({
            at: BY_RAILING,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
            equipment: {
                main_hand: worn('rs:abyssal_whip'),
                off_hand: worn('rs:rune_kiteshield'),
                head: worn('rs:rune_full_helm'),
                torso: worn('rs:rune_platebody'),
                legs: worn('rs:rune_platelegs'),
            },
            inventory: [worn(ORB)],
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        walker.me.setQuestProgress(QUEST_ID, Stage.foundOrb);
        await walker.step(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'brings the King his orb, and hears that the other two are gone',
        async () => {
            await intoVillage();
            const told = said(await walker.talk(KING, ['I will find the warlord and bring back the orbs.']));
            expect(told).toContain('They came in the night.');
            expect(told).toContain('My assistant will guide you out. / Elkoy Good luck friend.');
            expect(walker.at).toEqual({ x: 2504, y: 3192, level: 0 });
            expect([walker.count(ORB), ...(await at())]).toEqual([0, Stage.returnedOrb, 7, 1]);
            expect(await page()).toContain('warlord');
        },
        PLAY,
    );

    it(
        'beats the warlord in the hills, and has the orbs out of his satchel',
        async () => {
            await walker.go(2457, 3299, 3);
            const dared = said(await walker.talk('Khazard warlord'));
            expect(dared).toContain('These orbs are part of a much larger picture.');
            await walker.fight('Khazard warlord');
            // Gone at once, whether the box is read or not
            expect(scene.world.findNpcsByKey(WARLORD).some(({ exists }) => exists)).toBe(false);
            expect(said(await walker.outcome())).toContain('You search his satchel and find the orbs of protection.');
            expect([walker.count(ORBS), ...(await at())]).toEqual([1, Stage.beatWarlord, 8, 1]);
        },
        PLAY,
    );

    it(
        'sees the orbs back into the tree, tick by tick as on the picture of it, and has done the quest',
        async () => {
            await walker.go(2504, 3194, 1);
            expect(said(await walker.talk('Elkoy', ['Yes please.']))).toContain('You truly are a hero.');
            await intoVillage();
            const attack = walker.me.skills.attack.exp;
            const seen: { tick: number; what: string }[] = [];
            const { tickQueue, camera, outgoingPackets } = walker.me;
            const note = (what: string): void => void seen.push({ tick: tickQueue.currentTick, what });
            const king = scene.world.findNpcsByKey(BOLREN)[0];
            for (const gnome of scene.world.findNpcsByKey(LOCAL_GNOME)) {
                const say = gnome.say.bind(gnome);
                gnome.say = words => {
                    note(`${words} ${gnome.position.x},${gnome.position.y}`);
                    return say(words);
                };
            }
            let kingLooksAt = '';
            const looks = king.face.bind(king);
            king.face = (at, ...how) => {
                kingLooksAt = at instanceof Position ? `${at.x - king.position.x},${at.y - king.position.y}` : '';
                looks(at, ...how);
            };
            const raises = king.playGraphics.bind(king);
            king.playGraphics = graphics => {
                note(`orbs ${typeof graphics === 'number' ? graphics : graphics.id} to ${kingLooksAt}`);
                raises(graphics);
            };
            const moves = outgoingPackets.animateLocationObject.bind(outgoingPackets);
            outgoingPackets.animateLocationObject = (object, position, animation, offset) => {
                note(`tree ${animation}`);
                moves(object, position, animation, offset);
            };
            const swings = camera.moveTo.bind(camera);
            camera.moveTo = (target, speed) => {
                note('camera');
                swings(target, speed);
            };
            journal.splice(0);
            const talked = said(await walker.talk(KING));
            const [{ tick: begins }] = seen;
            const ticks = seen.map(({ tick, what }) => [tick - begins, what]);
            const both = (tick: number, words: string, places: string[]) => places.map(place => [tick, `${words} ${place}`]);
            expect(ticks).toEqual([
                [0, 'camera'],
                ...both(0, 'Su tana.', NORTHERN),
                ...both(2, 'En tania.', SOUTHERN),
                ...both(4, 'Su tana.', NORTHERN),
                ...both(6, 'En tania.', SOUTHERN),
                [8, 'orbs 79 to 8,-8'],
                [11, 'tree 333'],
                [15, 'tree 332'],
            ]);
            expect(talked).toContain('The orbs of protection come to rest gently');
            expect(talked).toContain('teleport to other trees grown from related seeds.');
            await walker.window();
            const scroll = said(await walker.screen());
            expect(scroll).toContain('You have completed the Tree Gnome Village Quest!');
            expect(scroll).toContain('Gnome Amulet of Protection');
            await walker.closeScreen();
            expect([walker.count(ORBS), walker.count(AMULET), walker.me.skills.attack.exp - attack]).toEqual([0, 1, 11_450]);
            expect([isFriendOfGnomes(walker.me), ...(await at()).slice(1)]).toEqual([true, 9, 2]);
            expect(await page()).toContain('QUEST COMPLETE!');
        },
        PLAY,
    );

    it(
        'is given another amulet for a lost one, and none for one that is there',
        async () => {
            expect(said(await walker.talk(KING))).not.toContain("I've lost my amulet.");
            walker.me.removeFirstItem(gameId(AMULET));
            expect(said(await walker.talk(KING))).toContain('We truly are indebted to you.');
            expect(walker.count(AMULET)).toBe(1);
        },
        PLAY,
    );

    it(
        'goes by the village’s tree to the battlefield, and by the young one back',
        async () => {
            const talked = said(
                await walker.use('Spirit tree', 'Talk-to', { choices: ['Where can I go?', 'Battlefield of Khazard.'], quiet: 5 }),
            );
            expect(talked).toContain('You friend of gnome people, you friend of mine.');
            expect(walker.at).toEqual({ x: 2555, y: 3259, level: 0 });
            const young = said(await walker.use('Spirit tree', 'Talk-to', { choices: ['Yes please.'], quiet: 5 }));
            expect(young).toContain('The young spirit tree talks...');
            expect(walker.at).toEqual({ x: 2542, y: 3170, level: 0 });
        },
        PLAY,
    );
});
