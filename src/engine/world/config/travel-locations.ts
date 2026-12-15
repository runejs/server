import { readFileSync } from 'fs';
import { Position } from '@engine/world/position';
import { JSON_SCHEMA, load } from 'js-yaml';
import { dataPath } from '@engine/config/data-dir';

interface RawTravelLocation {
    name: string;
    x: number;
    y: number;
}

export interface TravelLocation {
    name: string;
    key: string;
    position: Position;
}

const readLocations = (): TravelLocation[] => {
    const locationData = load(readFileSync(dataPath('config', 'travel-locations-data.yaml'), 'utf8'), {
        schema: JSON_SCHEMA,
    }) as RawTravelLocation[];
    return locationData.map(location => {
        return {
            name: location.name,
            key: location.name.toLowerCase(),
            position: new Position(location.x, location.y, 0),
        };
    }) as TravelLocation[];
};

export class TravelLocations {
    public readonly locations: TravelLocation[];

    public constructor() {
        this.locations = readLocations();
    }

    public find(search: string): TravelLocation | null {
        search = search.toLowerCase().trim().replace(/_/g, ' ');
        for (const location of this.locations) {
            if (location.key.toLowerCase() === search) {
                return location;
            }
        }
        return null;
    }
}
