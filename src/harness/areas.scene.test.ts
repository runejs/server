import type { AreaEnterAction, AreaEnterActionHook } from '@engine/action/pipe/area-enter.action';
import type { AreaLeaveAction, AreaLeaveActionHook } from '@engine/action/pipe/area-leave.action';
import { actionHookMap } from '@engine/plugins/loader';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Area hooks fire on the step that crosses an area's edge: a one-tile strip is caught even when a running player
 * crosses it on the walk step of a two-tile move, a teleport counts as a step, and stepping back out fires leave.
 */
describe('area hooks', () => {
    // Open ground south of Lumbridge castle, running north-south
    const START = { x: 3222, y: 3214 };
    const STRIP = { x: 3221, y: 3215, w: 3, h: 1, level: 0 };
    const BEYOND = { x: 3222, y: 3218 };
    const ROOM = { x: 3230, y: 3230, w: 2, h: 2 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const entered: AreaEnterAction[] = [];
    const left: AreaLeaveAction[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 6 });
        const enterHook: AreaEnterActionHook = { type: 'area_enter', areas: [STRIP, ROOM], handler: action => void entered.push(action) };
        const leaveHook: AreaLeaveActionHook = { type: 'area_leave', areas: STRIP, handler: action => void left.push(action) };
        actionHookMap.area_enter = [enterHook];
        actionHookMap.area_leave = [leaveHook];

        scene.placePlayer({ at: START, settings: { runEnabled: true } });
        ({ player, time } = await scene.begin());

        await player.walkTo(BEYOND.x, BEYOND.y);
        await time.advance(4);
        scene.world.findPlayer(scene.username)!.teleport(new Position(ROOM.x + 1, ROOM.y, 0));
        await time.advance(2);
    });

    afterAll(async () => {
        delete actionHookMap.area_enter;
        delete actionHookMap.area_leave;
        await scene.destroy();
    });

    it('catches a one-tile strip crossed at a run', () => {
        const strip = entered.filter(action => action.area === STRIP);
        expect(strip).toHaveLength(1);
        expect(strip[0].to.y).toBe(STRIP.y);
        expect(strip[0].teleporting).toBe(false);
    });

    it('fires leave on the step out of it', () => {
        expect(left).toHaveLength(1);
        expect(left[0].from.y).toBe(STRIP.y);
        expect(left[0].to.y).toBe(STRIP.y + 1);
    });

    it('counts a teleport into an area as entering it', () => {
        const room = entered.filter(action => action.area === ROOM);
        expect(room).toHaveLength(1);
        expect(room[0].teleporting).toBe(true);
        expect(room[0].player.position.x).toBe(ROOM.x + 1);
    });
});
