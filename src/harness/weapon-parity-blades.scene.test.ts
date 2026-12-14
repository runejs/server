import { describeStaffAndShield, describeWeaponParity, weaponCases } from './weapon-parity';

/**
 * The weapon parity matrix (blades and blunt weapons, fists to the granite maul); see `weapon-parity.ts`.
 */
describeWeaponParity(weaponCases.slice(0, 15));
