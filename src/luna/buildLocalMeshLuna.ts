import {
  createLocalMeshCharacterModel,
  type LocalMeshCharacterBuiltModel,
  type LocalMeshCharacterOptions,
} from '../shared/buildLocalMeshCharacter.ts';
import { modelAssetPaths } from '../shared/modelAssetPaths.ts';

export type LocalMeshLunaOptions = LocalMeshCharacterOptions;
export type LocalMeshLunaBuiltModel = LocalMeshCharacterBuiltModel;
export const lunaModelPath = modelAssetPaths.luna;

/**
 * Loads Luna's authored skeleton and the four glTF motion clips.
 */
export function createLocalMeshLunaModel(
  opts: LocalMeshLunaOptions = {},
): LocalMeshLunaBuiltModel {
  return createLocalMeshCharacterModel(
    {
      idPrefix: 'luna',
      displayName: 'Luna',
      modelRelPath: lunaModelPath,
      targetHeight: 0.96,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.28,
      colliderScale: [0.16, 0.96, 0.14],
      useAssetAnimations: true,
    },
    opts,
  );
}
