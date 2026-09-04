import type { Player } from '@engine/world/actor/player/player';
import { AUTOSAVE_INTERVAL_TICKS, AutosaveTask } from './autosave.plugin';

describe('the autosave task', () => {
    let save: jest.Mock;
    let player: Player;
    let online: boolean;
    let task: AutosaveTask;

    const tick = (ticks: number) => {
        for (let i = 0; i < ticks; i++) {
            task.tick();
        }
    };

    beforeEach(() => {
        save = jest.fn();
        player = { username: 'harness', save } as unknown as Player;
        online = true;
        task = new AutosaveTask(player, () => online);
    });

    describe('while the player stays online', () => {
        beforeEach(() => {
            tick(AUTOSAVE_INTERVAL_TICKS * 3);
        });

        it('saves once per interval', () => {
            expect(save).toHaveBeenCalledTimes(3);
        });

        it('keeps running', () => {
            expect(task.isActive).toBe(true);
        });
    });

    describe('one tick short of the interval', () => {
        beforeEach(() => {
            tick(AUTOSAVE_INTERVAL_TICKS - 1);
        });

        it('has not saved yet', () => {
            expect(save).not.toHaveBeenCalled();
        });
    });

    describe('after the player has logged out', () => {
        beforeEach(() => {
            tick(AUTOSAVE_INTERVAL_TICKS);
            online = false;
            tick(AUTOSAVE_INTERVAL_TICKS);
        });

        it('does not write the stale player again', () => {
            expect(save).toHaveBeenCalledTimes(1);
        });

        it('stops itself', () => {
            expect(task.isActive).toBe(false);
        });
    });
});
