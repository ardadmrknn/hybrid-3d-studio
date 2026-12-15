// Metres between the wheel pivots in the Blender asset.
const WHEELBASE = 2.723;
const FRONT_TRACK = 1.636;

/** The steering control sets the inside wheel angle. The outside wheel follows a wider arc. */
export function frontWheelYaw(command: number, side: 1 | -1): number {
  if (side * command >= 0) return command;
  const tangent = Math.tan(Math.abs(command));
  return Math.sign(command) * Math.atan(tangent / (1 + FRONT_TRACK / WHEELBASE * tangent));
}
