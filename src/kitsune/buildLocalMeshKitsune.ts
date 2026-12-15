import {
  createLocalMeshCharacterModel,
  type LocalMeshCharacterBuiltModel,
  type LocalMeshCharacterOptions,
} from '../shared/buildLocalMeshCharacter.ts';
import { modelAssetPaths } from '../shared/modelAssetPaths.ts';

export const kitsuneModelPath = modelAssetPaths.kitsune;

export type LocalMeshKitsuneOptions = LocalMeshCharacterOptions;
export type LocalMeshKitsuneBuiltModel = LocalMeshCharacterBuiltModel;

/**
 * Loads the 4-view Google Flow + LocalMesh Engine Kitsune-09 Cyber-Ronin model
 * (`public/models/kitsune-localmesh.glb`) via the shared LocalMesh character loader.
 */
export function createLocalMeshKitsuneModel(
  opts: LocalMeshKitsuneOptions = {},
): LocalMeshKitsuneBuiltModel {
  return createLocalMeshCharacterModel(
    {
      idPrefix: 'kitsune',
      displayName: 'Kitsune-09',
      modelRelPath: kitsuneModelPath,
      targetHeight: 0.96,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.34,
      colliderScale: [0.17, 0.96, 0.15],
    },
    opts,
  );
}
