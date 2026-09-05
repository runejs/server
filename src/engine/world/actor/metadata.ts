import type { ConstructedRegion } from '@engine/world/map/region';
import type { CombatState } from '@plugins/combat/core/combat-state';
import type { RegenerationState } from '@plugins/combat/core/regeneration';
import type { Position } from '../position';
import type { Actor } from './actor';

/**
 * The definition of the metadata available on an {@link Actor}.
 *
 * You cannot guarantee that all of these properties will be present on an actor,
 * so you should always check for their existence before using them.
 *
 * @author jameskmonger
 */
export type ActorMetadata = {
    /**
     * The custom constructed map region for this actor.
     *
     * TODO (jameskmonger) Should this live on Actor rather than on {@link Player}? I don't think NPCs can have a custom map.
     */
    customMap: ConstructedRegion;

    /**
     * The actor currently being followed by this actor.
     */
    following: Actor;

    /**
     * The actor which the local actor is facing towards.
     */
    faceActor: Actor;

    /**
     * Whether a walk action has cleared the actor which the local actor is facing towards.
     *
     * TODO (jameskmonger) does this belong on this metadata?
     */
    faceActorClearedByWalking: boolean;

    /**
     * The actor's last position before teleporting.
     */
    lastPosition: Position;

    /**
     * Set to true if the actor is currently teleporting.
     */
    teleporting: boolean;

    /**
     * Who the actor is fighting, when they may next swing, who has hit them and how hard. Owned by the combat
     * plugins; the engine only names the shape.
     */
    combat: CombatState;

    /**
     * The runs of the actor's regeneration timers. Owned by the combat plugins.
     */
    regeneration: RegenerationState;
};
