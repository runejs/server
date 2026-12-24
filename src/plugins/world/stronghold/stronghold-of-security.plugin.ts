import type { ObjectRef } from '@engine/action/hook/hook-refs';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { searchExplorer } from './dead-explorer';
import { FAMINE, WAR, openDoor } from './doors';
import { GIFT_OF_PEACE, GRAIN_OF_PLENTY, claim } from './rewards';
import {
    FAMINE_PORTAL,
    WAR_PORTAL,
    climbChain,
    climbDownToFamine,
    climbRope,
    climbToSurface,
    climbToWar,
    squeezeIn,
    usePortal,
} from './ways';

/** The Stronghold of Security, under the Barbarian Village since 4 July 2006: the way in, the Vault of War and the
 * Catacomb of Famine. */
const use = (ids: number | number[], option: string, handler: objectInteractionActionHandler, scriptArriveDelay = true) => ({
    type: 'object_interaction' as const,
    objectIds: [ids].flat().map((id): ObjectRef => `rs:object/${id}`),
    options: option,
    walkTo: true,
    scriptArriveDelay,
    handler,
});

const plugin: ContentPlugin = {
    pluginId: 'rs:stronghold_of_security',
    hooks: [
        use(16154, 'climb-down', squeezeIn),
        use(WAR.doors, 'open', openDoor(WAR)),
        use(16148, 'climb-up', climbToSurface),
        use(16146, 'climb-up', climbChain),
        use(16150, 'use', usePortal(WAR_PORTAL)),
        // The box answers a tick after the player gets to it, as recorded (OSRS)
        use(16135, 'open', claim(GIFT_OF_PEACE), false),
        use(16152, 'search', searchExplorer, false),
        use(16149, 'climb-down', climbDownToFamine),
        use(FAMINE.doors, 'open', openDoor(FAMINE)),
        use(16080, 'climb-up', climbToWar),
        use(16078, 'climb-up', climbRope),
        use(16082, 'use', usePortal(FAMINE_PORTAL)),
        use(16077, 'search', claim(GRAIN_OF_PLENTY), false),
    ],
};

export default plugin;
