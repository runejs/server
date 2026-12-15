import type { commandActionHandler } from '@engine/action/pipe/player-command.action';

const moveCameraAction: commandActionHandler = ({ player, args }) => {
    const { x, y, height, speed, acceleration } = args;
    player.camera.moveTo(
        { x: x as number, y: y as number, height: height as number },
        { base: speed as number, scale: acceleration as number },
    );
};

const turnCameraAction: commandActionHandler = ({ player, args }) => {
    const { x, y, height, speed, acceleration } = args;
    player.camera.lookAt(
        { x: x as number, y: y as number, height: height as number },
        { base: speed as number, scale: acceleration as number },
    );
};

const lookCameraAction: commandActionHandler = ({ player, args }) => {
    const { cameraX, cameraY, cameraHeight, lookX, lookY, lookHeight, speed, acceleration } = args;
    const pace = { base: speed as number, scale: acceleration as number };
    player.camera.moveTo({ x: cameraX as number, y: cameraY as number, height: cameraHeight as number }, pace);
    player.camera.lookAt({ x: lookX as number, y: lookY as number, height: lookHeight as number }, pace);
};

export default {
    pluginId: 'rs:camera_commands',
    hooks: [
        {
            type: 'player_command',
            commands: ['cameralook'],
            args: [
                {
                    name: 'cameraX',
                    type: 'number',
                },
                {
                    name: 'cameraY',
                    type: 'number',
                },
                {
                    name: 'cameraHeight',
                    type: 'number',
                },
                {
                    name: 'lookX',
                    type: 'number',
                },
                {
                    name: 'lookY',
                    type: 'number',
                },
                {
                    name: 'lookHeight',
                    type: 'number',
                },
                {
                    name: 'speed',
                    type: 'number',
                    defaultValue: 0,
                },
                {
                    name: 'acceleration',
                    type: 'number',
                    defaultValue: 100,
                },
            ],
            handler: lookCameraAction,
        },
        {
            type: 'player_command',
            commands: ['mcam', 'movecamera', 'move_camera', 'setcam', 'setcamera', 'set_camera'],
            args: [
                {
                    name: 'x',
                    type: 'number',
                },
                {
                    name: 'y',
                    type: 'number',
                },
                {
                    name: 'height',
                    type: 'number',
                },
                {
                    name: 'speed',
                    type: 'number',
                    defaultValue: 0,
                },
                {
                    name: 'acceleration',
                    type: 'number',
                    defaultValue: 100,
                },
            ],
            handler: moveCameraAction,
        },
        {
            type: 'player_command',
            commands: ['tcam', 'turncamera', 'turn_camera'],
            args: [
                {
                    name: 'x',
                    type: 'number',
                },
                {
                    name: 'y',
                    type: 'number',
                },
                {
                    name: 'height',
                    type: 'number',
                },
                {
                    name: 'speed',
                    type: 'number',
                    defaultValue: 0,
                },
                {
                    name: 'acceleration',
                    type: 'number',
                    defaultValue: 100,
                },
            ],
            handler: turnCameraAction,
        },
    ],
};
