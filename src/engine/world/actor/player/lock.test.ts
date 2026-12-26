import { Position } from '@engine/world/position';
import { type InboundRequest, PlayerLock } from './lock';

const request = (opcode: number, extra: Partial<InboundRequest> = {}): InboundRequest => ({
    opcode,
    admin: false,
    chatboxWidgetId: null,
    ...extra,
});

describe('PlayerLock', () => {
    const WALK = 73;
    const OBJECT_OPTION = 30;
    const NPC_OPTION = 63;
    const BUTTON = 64;
    const WIDGET = 132;
    const COMMAND = 246;
    const KEEPALIVE = 234;
    const CLOSE_INTERFACES = 176;

    it('lets everything through while nothing holds the player', () => {
        const lock = new PlayerLock();
        expect(lock.locked).toBe(false);
        expect(lock.accepts(request(WALK))).toBe(true);
        expect(lock.logoutRefusal()).toBeNull();
        expect(lock.untouchable).toBe(false);
    });

    it('drops the player’s own input during a cutscene, but not the dialogue it shows', () => {
        const lock = new PlayerLock();
        lock.hold('cutscene');
        expect(lock.accepts(request(WALK))).toBe(false);
        expect(lock.accepts(request(OBJECT_OPTION))).toBe(false);
        expect(lock.accepts(request(NPC_OPTION))).toBe(false);
        expect(lock.accepts(request(BUTTON))).toBe(false);
        expect(lock.accepts(request(KEEPALIVE))).toBe(true);
        expect(lock.accepts(request(CLOSE_INTERFACES))).toBe(true);
        expect(lock.accepts(request(WIDGET, { widgetId: 241, chatboxWidgetId: 241 }))).toBe(true);
        expect(lock.accepts(request(WIDGET, { widgetId: 387, chatboxWidgetId: 241 }))).toBe(false);
        expect(lock.accepts(request(WIDGET, { widgetId: 241, chatboxWidgetId: null }))).toBe(false);
    });

    it('lets an admin use commands during a cutscene, and nobody else', () => {
        const lock = new PlayerLock();
        lock.hold('cutscene');
        expect(lock.accepts(request(COMMAND, { admin: true }))).toBe(true);
        expect(lock.accepts(request(COMMAND))).toBe(false);
    });

    it('refuses logging out during a cutscene or an encounter, and is untouchable only in a cutscene', () => {
        const lock = new PlayerLock();
        const encounter = lock.hold('encounter', { message: 'Sir Mordred blocks the way.' });
        expect(lock.logoutRefusal()).toBe('Sir Mordred blocks the way.');
        expect(lock.untouchable).toBe(false);
        expect(lock.accepts(request(WALK))).toBe(true);

        const cutscene = lock.hold('cutscene');
        expect(lock.logoutRefusal()).toBe("You can't log out during a cutscene.");
        expect(lock.untouchable).toBe(true);

        cutscene.release();
        encounter.release();
        expect(lock.locked).toBe(false);
        expect(lock.logoutRefusal()).toBeNull();
    });

    it('keeps an encounter’s player inside its bounds', () => {
        const lock = new PlayerLock();
        const hold = lock.hold('encounter', { bounds: { x: 100, y: 200, w: 10, h: 10, level: 0 } });
        expect(lock.mayStandOn(new Position(105, 205, 0))).toBe(true);
        expect(lock.mayStandOn(new Position(110, 205, 0))).toBe(false);
        expect(lock.mayStandOn(new Position(105, 205, 1))).toBe(false);
        hold.release();
        expect(lock.mayStandOn(new Position(110, 205, 0))).toBe(true);
    });

    it('takes no click on an item from one who is dying, and lets them pray and speak', () => {
        const lock = new PlayerLock();
        const [EAT, DROP, USE_ON_ITEM, CHAT] = [38, 29, 40, 75];
        const dying = lock.hold('death');
        for (const opcode of [EAT, DROP, USE_ON_ITEM]) {
            expect(lock.accepts(request(opcode))).toBe(false);
        }
        for (const opcode of [BUTTON, CHAT, KEEPALIVE]) {
            expect(lock.accepts(request(opcode))).toBe(true);
        }
        dying.release();
        expect(lock.accepts(request(EAT))).toBe(true);
    });

    it('releases each hold once, and only its own', () => {
        const lock = new PlayerLock();
        const first = lock.hold('cutscene');
        const second = lock.hold('cutscene');
        first.release();
        first.release();
        expect(first.held).toBe(false);
        expect(second.held).toBe(true);
        expect(lock.has('cutscene')).toBe(true);
        second.release();
        expect(lock.has('cutscene')).toBe(false);
    });

    it('tells each hold once when it is broken, and not after it was released', () => {
        const lock = new PlayerLock();
        const broken: string[] = [];
        const cutscene = lock.hold('cutscene');
        cutscene.onBroken(reason => broken.push(`cutscene:${reason}`));
        const released = lock.hold('encounter');
        released.onBroken(reason => broken.push(`encounter:${reason}`));
        released.release();

        lock.breakAll('death');
        lock.breakAll('logout');

        expect(broken).toEqual(['cutscene:death']);
        expect(cutscene.held).toBe(false);
        expect(lock.locked).toBe(false);
    });

    it('keeps a player in a room, but lets them log out of it', () => {
        const lock = new PlayerLock();
        const room = lock.hold('room', { bounds: { x: 10, y: 10, w: 5, h: 5, level: 0 } });
        expect(lock.mayStandOn(new Position(12, 12, 0))).toBe(true);
        expect(lock.mayStandOn(new Position(15, 12, 0))).toBe(false);
        expect(lock.mayStandOn(new Position(12, 12, 1))).toBe(false);
        expect(lock.logoutRefusal()).toBeNull();
        expect(lock.confined).toBe(true);
        expect(lock.untouchable).toBe(false);
        expect(lock.accepts(request(WALK))).toBe(true);
        room.release();
        expect(lock.confined).toBe(false);
        expect(lock.mayStandOn(new Position(15, 12, 0))).toBe(true);
    });

    it("keeps a death waiting for the last cutscene's hold, but for one that stops by itself", async () => {
        const lock = new PlayerLock();
        const [first, second] = [lock.hold('cutscene'), lock.hold('cutscene')];
        const waited = jest.fn();
        void lock.whenDeathMay().then(waited);
        first.release();
        await Promise.resolve();
        expect([lock.holdsOffDeath, waited.mock.calls.length]).toEqual([true, 0]);
        second.release();
        await Promise.resolve();
        expect([lock.holdsOffDeath, waited.mock.calls.length]).toEqual([false, 1]);
        lock.hold('cutscene', { deathWaits: false });
        lock.hold('encounter');
        lock.hold('room');
        expect(lock.holdsOffDeath).toBe(false);
    });

    it('lets go of what waits as the player leaves the world', async () => {
        const lock = new PlayerLock();
        lock.hold('cutscene');
        const waited = jest.fn();
        void lock.whenDeathMay().then(waited);
        lock.breakAll('logout');
        await Promise.resolve();
        expect(waited).toHaveBeenCalledTimes(1);
    });
});
