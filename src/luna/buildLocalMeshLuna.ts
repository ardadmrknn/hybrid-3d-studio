import {
  createLocalMeshCharacterModel,
  type LocalMeshCharacterBuiltModel,
  type LocalMeshCharacterOptions,
} from '../shared/buildLocalMeshCharacter.ts';

export type LocalMeshLunaOptions = LocalMeshCharacterOptions;
export type LocalMeshLunaBuiltModel = LocalMeshCharacterBuiltModel;

/**
 * Loads the 4-view LocalMesh Engine Luna model (`public/models/luna-localmesh.glb`)
 * via the shared LocalMesh character loader with matte porcelain/fabric PBR tuning.
 */
export function createLocalMeshLunaModel(
  opts: LocalMeshLunaOptions = {},
): LocalMeshLunaBuiltModel {
  return createLocalMeshCharacterModel(
    {
      idPrefix: 'luna',
      displayName: 'Luna',
      modelRelPath: 'models/luna-localmesh.glb',
      targetHeight: 0.96,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.28,
      colliderScale: [0.16, 0.96, 0.14],
    },
    opts,
  );
}
