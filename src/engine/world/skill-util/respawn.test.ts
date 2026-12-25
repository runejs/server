import { activeWorld } from '@engine/world';
import { serverConfig } from '@server/game/game-server';
import { playersOnline, respawnTicks } from './respawn';

jest.mock('@server/game/game-server', () => ({ serverConfig: {} }));
// A player list has empty slots
jest.mock('@engine/world', () => ({ activeWorld: { playerList: [null, {}, null, {}, {}] } }));

describe('the players that respawns count', () => {
    afterEach(() => {
        delete serverConfig.respawnsAsWith;
    });

    it('are those who are on, unless the server says otherwise', () => {
        expect(playersOnline()).toBe(3);
        serverConfig.respawnsAsWith = 0;
        expect(playersOnline()).toBe(3);
    });

    it('are never fewer than the server says, and more when more are on', () => {
        serverConfig.respawnsAsWith = 2000;
        expect(playersOnline()).toBe(2000);
        serverConfig.respawnsAsWith = 2;
        expect(playersOnline()).toBe(activeWorld.playerList.filter(Boolean).length);
    });

    it("have a hill giant back in 60 ticks or, at OSRS's pace for monsters, in 30: seen gone for one less", () => {
        expect(respawnTicks(60, playersOnline())).toBe(59);
        serverConfig.respawnsAsWith = 2000;
        expect(respawnTicks(60, playersOnline())).toBe(29);
    });
});
