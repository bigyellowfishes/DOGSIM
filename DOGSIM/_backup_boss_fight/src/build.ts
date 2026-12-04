import {
  AvatarModifierArea,
  AvatarModifierType,
  engine,
  Entity,
  GltfContainer,
  InputAction,
  Material,
  MeshCollider,
  MeshRenderer,
  pointerEventsSystem,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { BACKDROP_COLOR, BACKDROP_Y, MODEL_BASE_Y, MODEL_SCALE, STAIRS_YAW_OFFSET_DEG } from './config'
import { CELL, Level, MARGIN } from './level'

/** Yaw that turns a model built facing +Z towards direction 0..3 (+X, +Z, -X, -Z). */
const DIR_YAW = [90, 0, 270, 180]

/** World position of the level's (0, 0, 0) corner. The 16 m level is centred on the parcel. */
export const MODEL_ORIGIN = Vector3.create(8 - 8 * MODEL_SCALE, MODEL_BASE_Y, 8 - 8 * MODEL_SCALE)

let root: Entity
let backdrop: Entity
let spawned: Entity[] = []

/** One-off scene dressing that stays for every layout. */
export function setupStage() {
  // Everything in the level is a child of this entity, in full-size coordinates (0..16 m).
  root = engine.addEntity()
  Transform.create(root, { position: MODEL_ORIGIN, scale: Vector3.create(MODEL_SCALE, MODEL_SCALE, MODEL_SCALE) })

  // Flat, unlit backdrop under the model. The camera always looks down, so this fills the whole view
  // and hides the ground, grass and anything else below it.
  backdrop = engine.addEntity()
  Transform.create(backdrop, { position: Vector3.create(8, BACKDROP_Y, 8), scale: Vector3.create(15.9, 0.05, 15.9) })
  MeshRenderer.setBox(backdrop)

  // A floor for the real (hidden) avatar to stand on, underneath the backdrop.
  const floor = engine.addEntity()
  Transform.create(floor, { position: Vector3.create(8, -0.05, 8), scale: Vector3.create(15.9, 0.1, 15.9) })
  MeshCollider.setBox(floor)

  // The player is represented by the small traveller on the model, so hide real avatars.
  const hide = engine.addEntity()
  Transform.create(hide, { position: Vector3.create(8, 5, 8) })
  AvatarModifierArea.create(hide, {
    area: Vector3.create(16, 12, 16),
    modifiers: [AvatarModifierType.AMT_HIDE_AVATARS],
    excludeIds: []
  })
}

/** Adds a kit piece to the current level. Position is in full-size level coordinates. */
export function addPiece(theme: string, name: string, position: Vector3, yaw = 0, scaleY = 1): Entity {
  const e = engine.addEntity()
  Transform.create(e, {
    parent: root,
    position,
    rotation: Quaternion.fromEulerDegrees(0, yaw, 0),
    scale: Vector3.create(1, scaleY, 1)
  })
  GltfContainer.create(e, { src: `assets/kit/${theme}/${name}.glb` })
  spawned.push(e)
  return e
}

/** Removes the current level from the scene. */
export function clearLevel() {
  for (const e of spawned) engine.removeEntity(e)
  spawned = []
  cellGroups.forEach((g) => engine.removeEntityWithChildren(g))
  cellGroups.clear()
}

// Each grid cell's pieces hang off one group entity, so a cell can be lifted or rebuilt on its own.
const cellGroups = new Map<number, Entity>()
let onPick: (cell: number) => void = () => {}

/** Raises a cell's pieces by `lift` full-size metres (used while the boss is moving it). */
export function setCellLift(cell: number, lift: number) {
  const g = cellGroups.get(cell)
  if (g !== undefined) Transform.getMutable(g).position = Vector3.create(0, lift, 0)
}

/** Builds (or rebuilds) the pieces for one grid cell from the level data. */
export function buildCell(level: Level, i: number, lift = 0) {
  const old = cellGroups.get(i)
  if (old !== undefined) {
    engine.removeEntityWithChildren(old)
    cellGroups.delete(i)
  }
  const c = level.cells[i]
  if (!c || c.gone) return
  const group = engine.addEntity()
  Transform.create(group, { parent: root, position: Vector3.create(0, lift, 0) })
  cellGroups.set(i, group)

  const piece = (name: string, y: number, yaw = 0, scaleY = 1): Entity => {
    const e = engine.addEntity()
    Transform.create(e, {
      parent: group,
      position: Vector3.create(MARGIN + (c.x + 0.5) * CELL, y, MARGIN + (c.z + 0.5) * CELL),
      rotation: Quaternion.fromEulerDegrees(0, yaw, 0),
      scale: Vector3.create(1, scaleY, 1)
    })
    GltfContainer.create(e, { src: `assets/kit/${level.theme}/${name}.glb` })
    return e
  }

  let surface: Entity
  if (c.kind === 'stairs') {
    if (c.h > 0) piece('block', 0, 0, c.h)
    surface = piece('stairs', c.h, DIR_YAW[c.dir] + STAIRS_YAW_OFFSET_DEG)
  } else if (c.bridge) {
    surface = piece('slab', c.h)
  } else {
    surface = piece('block', 0, 0, c.h)
  }
  if (c.walk) {
    pointerEventsSystem.onPointerDown(
      {
        entity: surface,
        opts: {
          button: InputAction.IA_POINTER,
          hoverText: 'Go',
          maxDistance: 500,
          maxCameraDistance: 500,
          showHighlight: false
        }
      },
      () => onPick(i)
    )
  }
  if (c.deco === 'arch') piece('arch', c.h, c.decoAlongX ? 90 : 0)
  if (c.deco === 'pillar') piece('pillar', c.h)
  if (i === level.goal) piece('goal', c.h)
}

/**
 * Assembles a level out of the kit pieces in assets/kit/<theme>/.
 * `pick` is called with the cell index when the player presses on a walkable piece.
 */
export function buildLevel(level: Level, pick: (cell: number) => void) {
  clearLevel()
  onPick = pick
  Material.setBasicMaterial(backdrop, {
    diffuseColor: Color4.fromHexString(BACKDROP_COLOR[level.theme] ?? '#DDDDDD'),
    castShadows: false
  })

  for (let i = 0; i < level.cells.length; i++) buildCell(level, i)

  const center = (x: number, z: number, y: number) =>
    Vector3.create(MARGIN + (x + 0.5) * CELL, y, MARGIN + (z + 0.5) * CELL)
  for (const t of level.towers) {
    let y = t.base
    if (y > 0) addPiece(level.theme, 'block', center(t.x, t.z, 0), 0, y)
    for (let s = 0; s < t.storeys; s++) {
      addPiece(level.theme, 'tower', center(t.x, t.z, y))
      y += 2
    }
    addPiece(level.theme, t.cap, center(t.x, t.z, y))
  }
}
