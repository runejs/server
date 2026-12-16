import { ByteBuffer } from '@runejs/common';
import { ObjectConfig } from '@runejs/filestore';

/*
 * The 435 object definition codec (config group 6), mirroring the client's GameObjectDefinitionLoader opcode for opcode.
 */

/**
 * What the client knows of one object (a loc). A field is set only when the object's file carries the opcode for it;
 * the client's defaults apply otherwise. `encodeObjectFile` writes only the fields that are set, so a file decodes,
 * encodes and decodes to the same definition.
 */
export class ObjectDefinition {
    gameId: number;
    /** Opcode 1: models with the location type each is for. */
    typedModels?: [number, number][];
    /** Opcode 5: models for every location type. */
    models?: number[];
    name?: string;
    sizeX?: number;
    sizeY?: number;
    /** Opcode 17: nothing walks into it, nor does a projectile pass. */
    notSolid?: boolean;
    /** Opcode 18: its tiles stay walkable. */
    notBlocking?: boolean;
    /** Opcode 19: whether it can be interacted with (1) or not (0), overriding what its options say. */
    interactive?: number;
    adjustToTerrain?: boolean;
    nonFlatShading?: boolean;
    /** Opcode 23. */
    wall?: boolean;
    /** Opcode 24: its idle animation, as stored (65535 for none). */
    animation?: number;
    decorDisplacement?: number;
    /** Signed bytes, as stored (the client multiplies contrast by 5). */
    ambient?: number;
    contrast?: number;
    /** The five right-click options, as written ("Hidden" kept; the client reads it as none). */
    options?: (string | null)[];
    /** [colour the model has, colour drawn]. */
    colours?: [number, number][];
    /** Opcode 60: its minimap icon. */
    mapIcon?: number;
    /** Opcode 62: its models mirrored. */
    mirrored?: boolean;
    /** Opcode 64: casts no shadow. */
    noShadow?: boolean;
    scaleX?: number;
    scaleHeight?: number;
    scaleY?: number;
    /** Opcode 68: its minimap scene. */
    mapScene?: number;
    /** Opcode 69: which sides block an approach. */
    blockingMask?: number;
    /** Signed shorts. */
    offsetX?: number;
    offsetHeight?: number;
    offsetY?: number;
    obstructsGround?: boolean;
    hollow?: boolean;
    /** Opcode 75: whether items can be put on it (1) or not (0). */
    supportsItems?: number;
    /** Opcode 77: what it turns into for a player, by a varbit or a varp (-1 for none); -1 children show nothing. */
    transforms?: { varbit: number; varp: number; children: number[] };
    /** Opcode 78: a sound it makes, and how far it is heard. */
    ambientSound?: { sound: number; distance: number };
    /** Opcode 79: sounds it makes at random, between two delays, heard so far. */
    randomSounds?: { minDelay: number; maxDelay: number; distance: number; sounds: number[] };
}

/** Signed byte, as the client reads opcodes 29 and 39. */
const signedByte = (value: number): number => (value > 127 ? value - 256 : value);
/** Signed short, as the client reads opcodes 70 to 72. */
const signedShort = (value: number): number => (value > 32767 ? value - 65536 : value);

export const encodeObjectFile = (object: ObjectDefinition): Buffer => {
    const buffer = new ByteBuffer(5000);
    const byte = (value: number) => buffer.put(value & 0xff, 'BYTE');
    const short = (value: number) => buffer.put(value & 0xffff, 'SHORT');
    const flag = (opcode: number, set: boolean | undefined) => set && byte(opcode);
    const byteField = (opcode: number, value: number | undefined) => {
        if (value !== undefined) {
            byte(opcode);
            byte(value);
        }
    };
    const shortField = (opcode: number, value: number | undefined) => {
        if (value !== undefined) {
            byte(opcode);
            short(value);
        }
    };

    if (object.typedModels) {
        byte(1);
        byte(object.typedModels.length);
        for (const [model, type] of object.typedModels) {
            short(model);
            byte(type);
        }
    }
    if (object.name !== undefined) {
        byte(2);
        buffer.putString(object.name);
    }
    if (object.models) {
        byte(5);
        byte(object.models.length);
        object.models.forEach(short);
    }
    byteField(14, object.sizeX);
    byteField(15, object.sizeY);
    flag(17, object.notSolid);
    flag(18, object.notBlocking);
    byteField(19, object.interactive);
    flag(21, object.adjustToTerrain);
    flag(22, object.nonFlatShading);
    flag(23, object.wall);
    shortField(24, object.animation);
    byteField(28, object.decorDisplacement);
    byteField(29, object.ambient);
    object.options?.forEach((option, slot) => {
        if (option !== null && option !== undefined) {
            byte(30 + slot);
            buffer.putString(option);
        }
    });
    byteField(39, object.contrast);
    if (object.colours) {
        byte(40);
        byte(object.colours.length);
        for (const [from, to] of object.colours) {
            short(from);
            short(to);
        }
    }
    shortField(60, object.mapIcon);
    flag(62, object.mirrored);
    flag(64, object.noShadow);
    shortField(65, object.scaleX);
    shortField(66, object.scaleHeight);
    shortField(67, object.scaleY);
    shortField(68, object.mapScene);
    byteField(69, object.blockingMask);
    shortField(70, object.offsetX);
    shortField(71, object.offsetHeight);
    shortField(72, object.offsetY);
    flag(73, object.obstructsGround);
    flag(74, object.hollow);
    byteField(75, object.supportsItems);
    if (object.transforms) {
        byte(77);
        short(object.transforms.varbit);
        short(object.transforms.varp);
        byte(object.transforms.children.length - 1);
        object.transforms.children.forEach(short);
    }
    if (object.ambientSound) {
        byte(78);
        short(object.ambientSound.sound);
        byte(object.ambientSound.distance);
    }
    if (object.randomSounds) {
        byte(79);
        short(object.randomSounds.minDelay);
        short(object.randomSounds.maxDelay);
        byte(object.randomSounds.distance);
        byte(object.randomSounds.sounds.length);
        object.randomSounds.sounds.forEach(short);
    }
    byte(0);
    return Buffer.from(buffer.flipWriter());
};

export const decodeObjectFile = (gameId: number, file: Buffer): ObjectDefinition => {
    const object = new ObjectDefinition();
    object.gameId = gameId;
    const buffer = ByteBuffer.fromNodeBuffer(Buffer.from(file));
    const byte = () => buffer.get('BYTE', 'UNSIGNED');
    const short = () => buffer.get('SHORT', 'UNSIGNED');
    const id = () => {
        const value = short();
        return value === 0xffff ? -1 : value;
    };
    while (buffer.readable > 0) {
        const opcode = byte();
        if (opcode === 0) {
            break;
        }
        if (opcode === 1 || opcode === 5) {
            // The client keeps the first models an object's file gives and skips any later ones.
            const length = byte();
            const read = Array.from({ length }, () => (opcode === 1 ? ([short(), byte()] as [number, number]) : short()));
            if (length > 0 && !object.typedModels && !object.models) {
                if (opcode === 1) {
                    object.typedModels = read as [number, number][];
                } else {
                    object.models = read as number[];
                }
            }
        } else if (opcode === 2) {
            object.name = buffer.getString();
        } else if (opcode === 14) {
            object.sizeX = byte();
        } else if (opcode === 15) {
            object.sizeY = byte();
        } else if (opcode === 17) {
            object.notSolid = true;
        } else if (opcode === 18) {
            object.notBlocking = true;
        } else if (opcode === 19) {
            object.interactive = byte();
        } else if (opcode === 21) {
            object.adjustToTerrain = true;
        } else if (opcode === 22) {
            object.nonFlatShading = true;
        } else if (opcode === 23) {
            object.wall = true;
        } else if (opcode === 24) {
            object.animation = short();
        } else if (opcode === 28) {
            object.decorDisplacement = byte();
        } else if (opcode === 29) {
            object.ambient = signedByte(byte());
        } else if (opcode === 39) {
            object.contrast = signedByte(byte());
        } else if (opcode >= 30 && opcode < 35) {
            object.options ??= [null, null, null, null, null];
            object.options[opcode - 30] = buffer.getString();
        } else if (opcode === 40) {
            object.colours = Array.from({ length: byte() }, () => [short(), short()] as [number, number]);
        } else if (opcode === 60) {
            object.mapIcon = short();
        } else if (opcode === 62) {
            object.mirrored = true;
        } else if (opcode === 64) {
            object.noShadow = true;
        } else if (opcode === 65) {
            object.scaleX = short();
        } else if (opcode === 66) {
            object.scaleHeight = short();
        } else if (opcode === 67) {
            object.scaleY = short();
        } else if (opcode === 68) {
            object.mapScene = short();
        } else if (opcode === 69) {
            object.blockingMask = byte();
        } else if (opcode === 70) {
            object.offsetX = signedShort(short());
        } else if (opcode === 71) {
            object.offsetHeight = signedShort(short());
        } else if (opcode === 72) {
            object.offsetY = signedShort(short());
        } else if (opcode === 73) {
            object.obstructsGround = true;
        } else if (opcode === 74) {
            object.hollow = true;
        } else if (opcode === 75) {
            object.supportsItems = byte();
        } else if (opcode === 77) {
            const varbit = id();
            const varp = id();
            const children = Array.from({ length: byte() + 1 }, id);
            object.transforms = { varbit, varp, children };
        } else if (opcode === 78) {
            object.ambientSound = { sound: short(), distance: byte() };
        } else if (opcode === 79) {
            const minDelay = short();
            const maxDelay = short();
            const distance = byte();
            const sounds = Array.from({ length: byte() }, short);
            object.randomSounds = { minDelay, maxDelay, distance, sounds };
        } else {
            throw new Error(`Object ${gameId} has opcode ${opcode}, which the 435 client does not read.`);
        }
    }
    return object;
};

/**
 * What the server has always read of an object (@runejs/filestore's ObjectConfig), from a definition: the same fields,
 * names and quirks, so nothing that reads an object changes when its definition comes from config. Opcode 18 sets
 * `walkable` false (and leaves `nonWalkable` as it was); opcodes 19 and 75 are true for a 1; the decor displacement
 * and the sounds are not kept; contrast is multiplied by 5; a "Hidden" option is none.
 */
export const objectConfigFromDefinition = (object: ObjectDefinition): ObjectConfig => {
    const config = new ObjectConfig();
    const rendering = config.rendering as ObjectConfig['rendering'] & Record<string, unknown>;
    config.gameId = object.gameId;
    if (object.typedModels) {
        rendering.objectModels = object.typedModels.map(([model]) => model);
        rendering.objectModelTypes = object.typedModels.map(([, type]) => type);
    } else if (object.models) {
        rendering.objectModels = [...object.models];
        // ObjectConfig types the model types as a list, but has always held null for models of every type
        (rendering as Record<string, unknown>).objectModelTypes = null;
    }
    if (object.name !== undefined) {
        config.name = object.name;
    }
    if (object.sizeX !== undefined) {
        rendering.sizeX = object.sizeX;
    }
    if (object.sizeY !== undefined) {
        rendering.sizeY = object.sizeY;
    }
    if (object.notSolid) {
        config.solid = false;
    }
    if (object.notBlocking) {
        config.walkable = false;
    }
    if (object.interactive !== undefined) {
        config.hasOptions = object.interactive === 1;
    }
    if (object.adjustToTerrain) {
        rendering.adjustToTerrain = true;
    }
    if (object.nonFlatShading) {
        rendering.nonFlatShading = true;
    }
    if (object.wall) {
        config.wall = true;
    }
    if (object.animation !== undefined) {
        rendering.animationId = object.animation === 0xffff ? -1 : object.animation;
    }
    if (object.ambient !== undefined) {
        rendering.ambient = object.ambient;
    }
    if (object.contrast !== undefined) {
        rendering.contrast = 5 * object.contrast;
    }
    if (object.options) {
        // ObjectConfig types its options as strings, but has always held null for a slot with none
        config.options = object.options.map(option => (option === null || option.toLowerCase() === 'hidden' ? null : option)) as string[];
    }
    if (object.colours) {
        rendering.recolorToFind = object.colours.map(([from]) => from);
        rendering.recolorToReplace = object.colours.map(([, to]) => to);
    }
    if (object.mapIcon !== undefined) {
        config.icon = object.mapIcon;
    }
    if (object.mirrored) {
        rendering.rotated = true;
    }
    if (object.noShadow) {
        rendering.castsShadow = false;
    }
    if (object.scaleX !== undefined) {
        rendering.modelSizeX = object.scaleX;
    }
    if (object.scaleHeight !== undefined) {
        rendering.modelSizeHeight = object.scaleHeight;
    }
    if (object.scaleY !== undefined) {
        rendering.modelSizeY = object.scaleY;
    }
    if (object.mapScene !== undefined) {
        rendering.mapSceneID = object.mapScene;
    }
    if (object.blockingMask !== undefined) {
        rendering.face = object.blockingMask;
    }
    if (object.offsetX !== undefined) {
        rendering.translateX = object.offsetX;
    }
    if (object.offsetHeight !== undefined) {
        rendering.translateY = object.offsetHeight;
    }
    if (object.offsetY !== undefined) {
        rendering.translateLevel = object.offsetY;
    }
    if (object.obstructsGround) {
        rendering.obstructsGround = true;
    }
    if (object.hollow) {
        rendering.hollow = true;
    }
    if (object.supportsItems !== undefined) {
        config.supportsItems = object.supportsItems === 1;
    }
    if (object.transforms) {
        config.varbitId = object.transforms.varbit;
        config.configId = object.transforms.varp;
        config.configChangeDest = [...object.transforms.children];
    }
    return config;
};
