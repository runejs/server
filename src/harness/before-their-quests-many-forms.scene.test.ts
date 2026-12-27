import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { talkInPlace } from './util/talk-in-place';
import { Walker } from './util/walker/walker';

/**
 * People who stand in the world as one NPC and are shown as another, by how far their quest is, spoken to by somebody who has begun none of them
 * (src/plugins/npcs/before-their-quests). A click comes in under the form the player sees.
 */
describe('people of several forms whose quests are still to come', () => {
    const PLAY = 240_000;
    const BUSY = 'Come back if you have some business to discuss with us.';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let people: ReturnType<typeof talkInPlace>;

    /** Who stands there, and by which name the client has them. */
    const talk = async (key: string, name: string, choices: string[] = []): Promise<string[]> => {
        await people.aloneWith(key);
        return walker.talk(name, choices, 'Talk-to');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 191, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3355, y: 2970 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        people = talkInPlace(scene, time, walker);
        await walker.step(2);
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:unnamed_1869', 'Ali the Mayor', 5, 'Things are looking dire.'],
        ['rs:unnamed_1879', 'Bandit', 4, BUSY],
        ['rs:unnamed_1882', 'Bandit', 4, BUSY],
        ['rs:unnamed_1903', 'Menaphite Thug', 4, BUSY],
        ['rs:unnamed_1922', 'Eblis', 1, 'We care nothing for the world that betrayed us'],
        ['rs:unnamed_3143', 'Lazim', 11, 'Well, will you help me with my art?'],
        ['rs:unnamed_2020', 'Vanstrom Klause', 9, 'when it comes to this kind of thing!'],
        ['rs:unnamed_2933', 'Melina', 1, 'Leave me be.'],
        ['rs:unnamed_3074', 'Monk', 3, 'And yourself.'],
        ['rs:unnamed_2654', 'Unferth', 3, 'Nothing for you to worry about.'],
        ['rs:unnamed_3638', 'Launa', 14, 'returned for days.'],
    ] as [string, string, number, string][])(
        '%s, seen as %s, has %d boxes to say',
        async (key, name, boxes, last) => {
            const said = await talk(key, name);
            expect(said).toHaveLength(boxes);
            expect(said.at(-1)).toContain(last);
        },
        PLAY,
    );

    it.each([
        ['rs:unnamed_1887', 'Villager'],
        ['rs:unnamed_1891', 'Villager'],
        ['rs:unnamed_1895', 'Villager'],
    ])(
        '%s of Pollnivneach is greeted, and says one thing or another',
        async key => {
            // One of them asks back with a menu, which the walker, told of no choice, gives up at
            await people.aloneWith(key);
            const answers = new Set<string>();
            for (let n = 0; n < 4; n++) {
                const said = await walker.talk('Villager', [], 'Talk-to').catch((error: Error) => [String(error)]);
                expect(said[0]).toMatch(/Hello, how's it going\?|None of/);
                answers.add(said.slice(1).join());
            }
            expect(answers.size).toBeGreaterThan(1);
        },
        PLAY,
    );

    it(
        'Sandy says one of three things',
        async () => {
            expect((await talk('rs:unnamed_3110', 'Sandy'))[0]).toMatch(/Nice day for sand|Sand is yellow|Sandy's Sand Corp/);
        },
        PLAY,
    );

    it.each([
        ['rs:unnamed_2002', 'Wanderer', ['Why do you ask?'], 'Um okay...'],
        ['rs:unnamed_3314', 'Fairy Queen', [`What's so good about this place?`], 'converge here to exchange knowledge and goods.'],
        ['rs:unnamed_2079', 'Sigmund', ['Do you have any quests for me?'], 'Okay, I might just do that.'],
        ['rs:unnamed_2079', 'Sigmund', ['Who are you?'], 'on the other side of the river.'],
    ] as [string, string, string[], string][])(
        '%s, seen as %s, asked %j',
        async (key, name, choices, last) => {
            expect((await talk(key, name, choices)).at(-1)).toContain(last);
        },
        PLAY,
    );

    it(
        'Sigmund has something of his own once the Duke has had his errand done',
        async () => {
            walker.me.setQuestProgress('rs:rune_mysteries', 'complete');
            await walker.step(4);
            walker.me.interfaceState.closeAllSlots();
            const said = await talk('rs:unnamed_2079', 'Sigmund', ['Do you have any quests for me?']);
            expect(said.at(-1)).toContain('I think some kind of monsters are to blame.');
        },
        PLAY,
    );

    it.each([
        ['rs:unnamed_2936', 'Droalak', 'wooo wooo', 'Your loss!'],
        ['rs:unnamed_1667', 'Gardener Ghost', 'prevents him from speaking.', `Oi'm the 'eadless gardener, mate.`],
    ])(
        '%s, seen as %s, is understood with a ghostspeak amulet on',
        async (key, name, without, last) => {
            const { equipment } = walker.me;
            equipment.set(equipmentIndex('neck'), null);
            expect((await talk(key, name)).at(-1)).toContain(without);
            equipment.set(equipmentIndex('neck'), { itemId: gameId('rs:ghostspeak_amulet'), amount: 1 });
            expect((await talk(key, name)).at(-1)).toContain(last);
        },
        PLAY,
    );
});
