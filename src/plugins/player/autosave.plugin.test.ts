import { AUTOSAVE_INTERVAL_TICKS, AutosaveTask } from './autosave.plugin';

describe('the autosave task', () => {
    let save: jest.Mock;
    let online: boolean;
    let task: AutosaveTask;

    const tick = (ticks: number) => {
        for (let i = 0; i < ticks; i++) {
            task.tick();
        }
    };

    beforeEach(() => {
        save = jest.fn();
        online = true;
        task = new AutosaveTask({ saveEverybody: save }, () => online);
    });

    describe('while anybody is online', () => {
        beforeEach(() => {
            tick(AUTOSAVE_INTERVAL_TICKS * 3);
        });

        it('saves everybody once per interval', () => {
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

    describe('after the last player has logged out', () => {
        beforeEach(() => {
            tick(AUTOSAVE_INTERVAL_TICKS);
            online = false;
            tick(AUTOSAVE_INTERVAL_TICKS * 3);
        });

        it("saves once more, for the world's own files, and no more", () => {
            expect(save).toHaveBeenCalledTimes(2);
        });

        it('stops itself', () => {
            expect(task.isActive).toBe(false);
        });
    });
});
