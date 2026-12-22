/**
 * Every loc the 435 cache gives a "Smelt" option: Furnace 2781, 4304, 4305, 6189, 11010, 11666, 12100, 12809, 18497,
 * the Lava forge 9390 and the Small furnace 14921.
 */
export const furnaceIds: number[] = [2781, 4304, 4305, 6189, 9390, 11010, 11666, 12100, 12809, 14921, 18497];

/**
 * What an ore, a bar or a glassmaker's sand can be used on: those, and the furnaces without an option of their own that
 * Lost City 377 counts as one (`smithing_furnace`): 2785, the Underground Pass's 3294 and Tirannwn's 3994. The Legends'
 * Quest furnace and Tutorial Island's have their own rules and are not here.
 */
export const furnacesToUse: number[] = [...furnaceIds, 2785, 3294, 3994];
