import { findObject } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from '../player';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';

/** How far from the player an object may stand to be clicked. */
const IN_VIEW = 12;
/** From how many places the mouse looks for an option before it is given up. */
const TRIES = 3;

/**
 * Clicks an option of the object on this tile, as the client shows it. Rejects when the client offers it from no angle. An object with no
 * name (the arch over a door) is missing from what the client tells of its surroundings, and is pointed at by its tile all the same.
 */
export const clickObject = async (
    player: PlayerChannel,
    time: Lockstep,
    { objectId, x, y }: Pick<LandscapeObject, 'objectId' | 'x' | 'y'>,
    option: string,
): Promise<void> => {
    const { entities } = await player.look(IN_VIEW);
    const shown = entities.find(({ type, id, at }) => type === 'object' && id === objectId && at.x === x && at.y === y);
    const options = shown?.options ?? findObject(objectId)?.options ?? [];
    const offered = options.find(each => each?.toLowerCase() === option.toLowerCase());
    if (!offered) {
        throw new Error(`${objectId} at ${x},${y} has no ${option}: ${options}`);
    }
    await clickInView(player, time, shown?.ref ?? `object:${objectId}@${x},${y}`, offered);
};

/**
 * Uses many objects of a few kinds. The first of each kind and option is clicked with the mouse, which shows that the client
 * offers it and that the server reads the click as that option. The rest go straight to the server as such a click would:
 * turning the camera to each of some hundred doors would take the scene past its time.
 */
export class ObjectUser {
    private readonly tries = new Map<string, number>();
    private readonly clicked = new Set<string>();

    public constructor(
        private readonly scene: Scene,
        private readonly player: PlayerChannel,
        private readonly time: Lockstep,
    ) {}

    /** What was used and could not be clicked with the mouse from anywhere it was tried: a scene ends with none. */
    public get neverClicked(): string[] {
        return [...this.tries.keys()].filter(kind => !this.clicked.has(kind));
    }

    public async use(object: LandscapeObject, option: string): Promise<void> {
        const kind = `${object.objectId} ${option.toLowerCase()}`;
        const tries = this.tries.get(kind) ?? 0;
        if (!this.clicked.has(kind) && tries < TRIES) {
            this.tries.set(kind, tries + 1);
            const done = await clickObject(this.player, this.time, object, option).then(
                () => true,
                () => false,
            );
            if (done) {
                this.clicked.add(kind);
                // The server hears the click on its next tick
                await this.time.advance(1);
                return;
            }
        }
        const self = this.scene.world.findPlayer(this.scene.username)!;
        const at = new Position(object.x, object.y, object.level);
        const { cacheOriginal } = this.scene.world.findObjectAtLocation(self, object.objectId, at);
        await self.actionPipeline.call('object_interaction', self, object, findObject(object.objectId), at, option, cacheOriginal);
    }
}
