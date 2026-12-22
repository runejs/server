import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { prayerStateOf } from '../prayer/prayers';
import {
    TELEBLOCK_TICKS,
    countDownTeleblock,
    endTeleblock,
    isTeleblocked,
    teleblock,
    teleblockTicksLeft,
    teleportBlocked,
} from './teleblock';

/**
 * Tele Block as OSRS's wiki gives it from before its later changes: five minutes, half under Protect from Magic, no
 * second block while one lasts, and the ticks left kept in the save.
 */
describe('Tele Block', () => {
    const playerNamed = (username: string) => {
        const messages: string[] = [];
        const player = {
            username,
            savedMetadata: {},
            metadata: {},
            position: new Position(3090, 3530),
            sendMessage: (text: string) => messages.push(text),
        };
        return { player: player as unknown as Player, messages };
    };
    const caster = playerNamed('Caster').player;

    it('blocks for five minutes, telling the target who cast it', () => {
        const { player, messages } = playerNamed('target');
        expect(teleblock(player, caster)).toBe(true);
        expect(teleblockTicksLeft(player)).toBe(TELEBLOCK_TICKS);
        expect(messages).toEqual(['A teleport block has been cast on you!']);
    });

    it('lasts half as long against Protect from Magic', () => {
        const { player, messages } = playerNamed('target');
        prayerStateOf(player).active.add('protect_from_magic');
        teleblock(player, caster);
        expect(teleblockTicksLeft(player)).toBe(TELEBLOCK_TICKS / 2);
        expect(messages[0]).toBe('A teleport block has been cast on you!');
    });

    it('takes no second block while the first lasts', () => {
        const { player } = playerNamed('target');
        teleblock(player, caster);
        countDownTeleblock(player);
        expect(teleblock(player, caster)).toBe(false);
        expect(teleblockTicksLeft(player)).toBe(TELEBLOCK_TICKS - 1);
    });

    it('stops teleports until the last tick is counted off, then lets them be', () => {
        const { player, messages } = playerNamed('target');
        teleblock(player, caster);
        for (let tick = 1; tick < TELEBLOCK_TICKS; tick++) {
            countDownTeleblock(player);
        }
        expect(teleportBlocked(player)).toBe(true);
        expect(messages[messages.length - 1]).toBe('A magical force stops you from teleporting.');
        countDownTeleblock(player);
        expect(isTeleblocked(player)).toBe(false);
        expect(teleportBlocked(player)).toBe(false);
        expect('teleblock' in (player.savedMetadata as object)).toBe(false);
    });

    it('ends on leaving the Wilderness', () => {
        const { player } = playerNamed('target');
        teleblock(player, caster);
        countDownTeleblock(player);
        expect(isTeleblocked(player)).toBe(true);
        player.position = new Position(3090, 3500);
        countDownTeleblock(player);
        expect(isTeleblocked(player)).toBe(false);
    });

    it('is kept in the save, so a logout does not end it', () => {
        const { player } = playerNamed('target');
        teleblock(player, caster);
        const relogged = playerNamed('target').player;
        relogged.savedMetadata = JSON.parse(JSON.stringify(player.savedMetadata));
        expect(isTeleblocked(relogged)).toBe(true);
    });

    it('ends when asked, as on death', () => {
        const { player } = playerNamed('target');
        teleblock(player, caster);
        endTeleblock(player);
        expect(isTeleblocked(player)).toBe(false);
    });
});
