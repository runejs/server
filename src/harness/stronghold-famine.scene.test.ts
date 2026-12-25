import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { doorOpenOffset } from '@plugins/objects/doors/walk-through-door';
import { FAMINE, betweenDoors } from '@plugins/world/stronghold/doors';
import { filestore } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { answer, asked, whereDoorsAsk } from './util/door-questions';

/**
 * The Stronghold of Security's second floor: asked before the way down, its doors, the ropes and the ladder up, the portal, the Grain of
 * Plenty, and the flesh crawlers.
 */
describe('the Stronghold of Security, Catacomb of Famine', () => {
    const START = '2042,5245';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;

    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y}`;
    const goTo = async (x: number, y: number) => {
        self().teleport(new Position(x, y));
        await time.advance(3);
    };
    const lines = async () => (await player.look()).chat.map(({ text }) => text);
    const coins = () => self().inventory.amount(gameId('rs:coins'));
    const climbDown = async (choice: string) => {
        await goTo(1903, 5222);
        await player.click('object:16149@1902,5222', 'Climb-down');
        await chat.until('Are you sure you want to climb down?');
        await time.advance(1);
        await chat.click(choice);
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105 });
        scene.placePlayer({ at: { x: 1903, y: 5222 } });
        ({ player, time } = await scene.begin());
        self().inventory.clear();
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has every door of the floor between a room and a passage', () => {
        const doors = filestore.regionStore
            .getLandscapeFile(31, 81)!
            .landscapeObjects.filter(({ objectId }) => FAMINE.doors.includes(objectId));
        expect(doors).toHaveLength(FAMINE.gaps.length * 4);
        for (const door of doors) {
            const [dx, dy] = doorOpenOffset(door);
            const sides = [betweenDoors(FAMINE, door.x, door.y), betweenDoors(FAMINE, door.x + dx, door.y + dy)];
            expect([door.x, door.y, ...sides.sort()]).toEqual([door.x, door.y, false, true]);
        }
    });

    it('is not gone down to by who would rather not', async () => {
        await climbDown("No thanks, I don't want to die!");
        expect(at()).toBe('1903,5222');
    });

    it('is gone down to by who would', async () => {
        await climbDown('Yes, I know that it may be dangerous down there!');
        expect(at()).toBe(START);
        expect(await lines()).toContain('You climb down the ladder to the next level.');
    });

    it(
        'has a Rickety Door that asks',
        whereDoorsAsk(async () => {
            await goTo(2037, 5245);
            await player.click('object:16066@2037,5245', 'Open');
            await answer(chat, time, await asked(chat), true);
            expect(await chat.text()).toContain('Rickety Door');
            await chat.click('Click here to continue');
            await time.advance(3);
            expect(at()).toBe('2036,5245');
        }),
    );

    it('rewards who searches the Grain of Plenty, and opens its portal to them', async () => {
        await goTo(2040, 5240);
        await player.click('object:16082@2039,5240', 'Use');
        await time.advance(5);
        expect(await lines()).toContain('You are not of sufficient experience to take the shortcut through this level.');
        await goTo(2021, 5217);
        await player.click('object:16077@2021,5215', 'Search');
        const said = await talkThrough(player, time);
        expect(said).toContain('The grain shifts in the sack, sighing audible words....');
        expect(said).toContain('You have also unlocked the Slap Head emote!');
        expect(coins()).toBe(3000);
        expect(self().savedMetadata.unlockedEmotes).toContain('FACEPALM');
        await goTo(2040, 5240);
        await player.click('object:16082@2039,5240', 'Use');
        await time.advance(5);
        expect(at()).toBe('2021,5223');
    });

    it('is left by its ropes for its start, and by its ladder for the Vault of War', async () => {
        await goTo(2041, 5208);
        await player.click('object:16078@2040,5208', 'Climb-up');
        await time.advance(5);
        expect(at()).toBe(START);
        await player.click('object:16080@2042,5246', 'Climb-up');
        await time.advance(5);
        expect(at()).toBe('1859,5243');
        expect(await lines()).toContain('You climb up the ladder to the level above.');
    });

    it('has flesh crawlers that go for anybody', async () => {
        self().skills.setExp('hitpoints', self().skills.getExpForLevel(99));
        self().skills.setLevel('hitpoints', 99);
        self().skills.setLevel('attack', 99);
        self().skills.setExp('strength', self().skills.getExpForLevel(99));
        const crawler = scene.world.npcList.find((npc): npc is Npc => npc?.key === 'rs:flesh_crawler:4390' && npc.exists && !isDying(npc))!;
        await goTo(crawler.position.x, crawler.position.y);
        for (let tick = 0; tick < 40 && combatStateOf(crawler).target !== self(); tick++) {
            await time.advance(1);
        }
        expect(combatStateOf(crawler).target).toBe(self());
    });
});
