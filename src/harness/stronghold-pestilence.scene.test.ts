import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { isDying, underAttackBy } from '@plugins/combat/core/combat-state';
import { doorOpenOffset } from '@plugins/objects/doors/walk-through-door';
import { PESTILENCE, betweenDoors } from '@plugins/world/stronghold/doors';
import { filestore } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { answer, asked, whereDoorsAsk } from './util/door-questions';

/**
 * The Stronghold of Security's third floor: the way down to it, its doors, its two vines up, the Box of Health and the portal to it, and a
 * catablepon's weakening magic.
 */
describe('the Stronghold of Security, Pit of Pestilence', () => {
    const START = '2123,5252';
    const FAMINES_START = '2042,5245';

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
    const usePortal = async () => {
        await goTo(2121, 5258);
        await player.click('object:16116@2120,5258', 'Use');
        await time.advance(5);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105 });
        scene.placePlayer({ at: { x: 2026, y: 5217 } });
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
            .getLandscapeFile(33, 82)!
            .landscapeObjects.filter(({ objectId }) => PESTILENCE.doors.includes(objectId));
        expect(doors).toHaveLength(PESTILENCE.gaps.length * 4);
        for (const door of doors) {
            const [dx, dy] = doorOpenOffset(door);
            const sides = [betweenDoors(PESTILENCE, door.x, door.y), betweenDoors(PESTILENCE, door.x + dx, door.y + dy)];
            expect([door.x, door.y, ...sides.sort()]).toEqual([door.x, door.y, false, true]);
        }
    });

    it('is gone down to from the Catacomb of Famine', async () => {
        await player.click('object:16081@2026,5218', 'Climb-down');
        await chat.until('Are you sure you want to climb down?');
        await time.advance(1);
        await chat.click('Yes, I know that it may be dangerous down there!');
        await time.advance(3);
        expect(at()).toBe(START);
    });

    it(
        'has an Oozing Barrier that asks',
        whereDoorsAsk(async () => {
            await goTo(2125, 5288);
            await player.click('object:16089@2124,5288', 'Open');
            await answer(chat, time, await asked(chat), true);
            expect(await chat.text()).toContain('Oozing Barrier');
            await chat.click('Click here to continue');
            await time.advance(3);
            expect(at()).toBe('2123,5288');
        }),
    );

    it('heals and rewards who opens the Box of Health, and opens its portal to them', async () => {
        await usePortal();
        expect(await lines()).toContain('You are not of sufficient experience to take the shortcut through this level.');
        await goTo(2144, 5281);
        const coins = self().inventory.amount(gameId('rs:coins'));
        const [hitpoints, strength] = [self().skills.getLevel('hitpoints'), self().skills.getLevel('strength')];
        self().skills.setLevel('hitpoints', 3);
        self().skills.setLevel('strength', 0);
        await player.click('object:16118@2144,5280', 'Open');
        expect(await talkThrough(player, time)).toContain('You have also unlocked the Idea emote!');
        expect(await lines()).toContain('You feel refreshed and renewed.');
        expect(self().skills.getLevel('hitpoints')).toBe(hitpoints);
        expect(self().skills.getLevel('strength')).toBe(strength);
        expect(self().inventory.amount(gameId('rs:coins')) - coins).toBe(5000);
        expect(self().savedMetadata.unlockedEmotes).toContain('IDEA');
        await usePortal();
        expect(at()).toBe('2146,5287');
    });

    it.each([
        ['the vine at its start', [2123, 5252], 'object:16114@2123,5251', 'You climb up the ladder to the level above.'],
        [
            'the vine by the box',
            [2150, 5279],
            'object:16112@2150,5278',
            'You climb up the ladder which seems to twist and wind in all directions.',
        ],
    ] as const)('is left for the Catacomb of Famine by %s', async (_, [x, y], ref, line) => {
        await goTo(x, y);
        await player.click(ref, 'Climb-up');
        await time.advance(5);
        expect(at()).toBe(FAMINES_START);
        expect(await lines()).toContain(line);
    });

    it('has catablepons that weaken whom they go for', async () => {
        self().skills.setExp('hitpoints', self().skills.getExpForLevel(70));
        self().skills.setExp('strength', self().skills.getExpForLevel(40));
        self().skills.setLevel('hitpoints', 70);
        self().skills.setLevel('strength', 40);
        const catablepon = scene.world.npcList
            .filter((npc): npc is Npc => npc?.key === 'rs:catablepon:4398' && npc.exists && !isDying(npc))
            .sort((one, other) => one.position.y - other.position.y)[0];
        // Heard from before they come: whom it has weakened already it does not curse again
        const told = jest.spyOn(self(), 'sendMessage');
        await goTo(catablepon.position.x, catablepon.position.y);
        for (let tick = 0; tick < 80 && !told.mock.calls.some(([line]) => line === 'You feel weakened.'); tick++) {
            await time.advance(1);
            if (self().skills.getLevel('hitpoints') < 30) {
                self().skills.setLevel('hitpoints', 70);
            }
        }
        expect(told).toHaveBeenCalledWith('You feel weakened.');
        // Which of the room's is chance: the first to set upon a player keeps the others off
        expect(new Set(underAttackBy(self()).map(attacker => (attacker as Npc).key))).toEqual(new Set(['rs:catablepon:4398']));
        expect(self().skills.getLevel('strength')).toBeLessThan(40);
    });
});
