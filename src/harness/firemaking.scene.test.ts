import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import * as statRandom from '@engine/world/skill-util/stat-random';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Firemaking as the review's checklist has it (review firemaking FM-6..FM-21; Lost City 377 where OSRS is silent): the
 * attempt, the roll three ticks on, the step off the logs on the catch and the fire, its line and fire_lit a tick
 * after (recorded order); the level line by the log's name; no fire in a bank.
 */
describe('firemaking', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const chat = async () => (await player.look(1)).chat.map(line => line.text);
    const xp = () => self().skills.firemaking.exp;

    const give = (...keys: string[]) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        for (const key of keys) {
            self().giveItem(gameId(key));
        }
    };

    const put = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
    };

    const tinderboxOnLogs = async (logs: string) => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:tinderbox'))}`, 'Use');
        await time.advance(1);
        const target = `item:${self().inventory.findIndex(gameId(logs))}`;
        await player.click(target, (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!.option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 23 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { firemaking: 20 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lights logs in the order recorded: the attempt, the roll three ticks on, the step, then the fire', async () => {
        await put(3222, 3218);
        give('rs:tinderbox', 'rs:logs');
        const events: [number, string, unknown][] = [];
        const at = () => scene.world.currentTick;
        const anim = jest.spyOn(self(), 'playAnimation');
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        const message = jest.spyOn(self(), 'sendMessage');
        const roll = jest.spyOn(statRandom, 'statRandom');
        const { skills } = self();
        const addExp = skills.addExp.bind(skills);
        const gained = jest.spyOn(skills, 'addExp').mockImplementation((skill, amount) => {
            events.push([at(), 'xp', amount]);
            addExp(skill, amount);
        });
        anim.mockImplementation(function (this: unknown, id) {
            events.push([at(), 'anim', id]);
        });
        sound.mockImplementation(id => {
            events.push([at(), 'sound', id]);
        });
        message.mockImplementation(text => {
            events.push([at(), 'message', text]);
            return Promise.resolve(true);
        });
        roll.mockImplementation(() => {
            events.push([at(), 'roll', null]);
            return true;
        });
        const before = xp();
        try {
            await tinderboxOnLogs('rs:logs');
            for (
                let tick = 0;
                tick < 12 && !events.some(([, kind, what]) => kind === 'message' && String(what).startsWith('The fire'));
                tick++
            ) {
                await time.advance(1);
            }
        } finally {
            anim.mockRestore();
            sound.mockRestore();
            message.mockRestore();
            roll.mockRestore();
            gained.mockRestore();
        }
        const tickOf = (kind: string, what?: unknown) => events.find(([, k, w]) => k === kind && (what === undefined || w === what))?.[0];
        const attempt = tickOf('message', 'You attempt to light the logs.')!;
        expect(tickOf('anim', 733)).toBe(attempt);
        expect(tickOf('sound', 2599)).toBe(attempt);
        expect(tickOf('roll')).toBe(attempt + 3);
        // The fire, its line, fire_lit and the XP a tick after the catch
        expect(tickOf('xp', 40)).toBe(attempt + 4);
        expect(tickOf('message', 'The fire catches and the logs begin to burn.')).toBe(attempt + 4);
        expect(tickOf('sound', 2596)).toBe(attempt + 4);
        expect(xp() - before).toBe(40);
        // Stepped off west; the fire on the logs' tile
        expect(self().position.x).toBe(3221);
        // The client draws the fire on the next update
        await time.advance(2);
        expect((await player.look(2)).entities.some(entity => entity.type === 'object' && entity.id === 2732 && entity.at.x === 3222)).toBe(
            true,
        );
    });

    it('needs the level, named by the logs', async () => {
        await put(3224, 3229);
        give('rs:tinderbox', 'rs:willow_logs');
        await tinderboxOnLogs('rs:willow_logs');
        await time.advance(2);
        expect(await chat()).toContain('You need a Firemaking level of 30 to burn Willow logs.');
        expect(self().inventory.has(gameId('rs:willow_logs'))).toBe(true);
    });

    it('lights no fire in a bank', async () => {
        // Draynor's bank, in Lost City's bank_zones
        await put(3092, 3243);
        give('rs:tinderbox', 'rs:logs');
        await tinderboxOnLogs('rs:logs');
        await time.advance(2);
        expect(await chat()).toContain("You can't light a fire here.");
        expect(self().inventory.has(gameId('rs:logs'))).toBe(true);
    });
});
