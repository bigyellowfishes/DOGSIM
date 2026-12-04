// All the knobs in one place.

/**
 * The level is built at full size (2 m tiles) and then shrunk by this factor into a tabletop model.
 * Decentraland switches a custom camera off if it leaves the parcel, so the model has to be small
 * enough for the camera to stand well back from it without leaving the 16 m parcel.
 */
export const MODEL_SCALE = 0.1
/** Height of the model's base above the ground. */
export const MODEL_BASE_Y = 3
/** Height of the flat backdrop that hides the ground. Must be above the hidden avatar's head. */
export const BACKDROP_Y = 2.4

/** Camera elevation above the horizon. 35.264 is the true isometric angle. */
export const CAM_ELEVATION_DEG = 35.264
/** Narrow field of view = nearly parallel (isometric-looking) projection. Lower it to zoom in. */
export const CAM_FOV_DEG = 16
/** Horizontal distance from the middle of the parcel. Must stay under 7.5 to remain inside the parcel. */
export const CAM_ORBIT_RADIUS = 7.3
export const CAM_START_YAW_DEG = 225
/** Degrees of rotation per pixel of drag. */
export const DRAG_SENSITIVITY = 0.35
/** A press that moves less than this many pixels counts as a click, not a drag. */
export const CLICK_MAX_PIXELS = 6

/** Walking speed in full-size metres per second (one tile is 2 m). */
export const WALK_SPEED = 4
/** Seconds to wait on the goal before the next layout is built. */
export const GOAL_PAUSE = 1.5

/**
 * The stairs model rises towards +Z in the .glb file. If the stairs appear to face the wrong way
 * in the preview, set this to 180.
 */
export const STAIRS_YAW_OFFSET_DEG = 0

/** Flat backdrop colour behind the model, per theme. */
export const BACKDROP_COLOR: Record<string, string> = {
  dawn: '#8ECDC6',
  lagoon: '#F4E3CF',
  dusk: '#2B2550'
}

/** Height of the boss above the model's base, in full-size metres (the tallest towers reach about 9). */
export const BOSS_HEIGHT = 12.5

/** Seconds between the boss's changes to the level, and before its first one. */
export const REARRANGE_INTERVAL = 3.5
export const REARRANGE_FIRST_DELAY = 2.5
/** Seconds a tile hovers as a warning before it changes, and seconds it takes to settle afterwards. */
export const REARRANGE_WARN = 1.3
export const REARRANGE_SETTLE = 0.45
/** How high a tile is lifted while the boss moves it, in full-size metres. */
export const REARRANGE_LIFT = 1.2
/** Times the traveller must reach the goal to defeat the boss. */
export const BOSS_HITS = 3

/** What the boss does to the level: 'crumble' drops tiles away, 'rearrange' moves them around. */
export const BOSS_MODE: 'crumble' | 'rearrange' = 'crumble'

/** Crumble mode: seconds between tiles being marked, and before the first one. */
export const CRUMBLE_INTERVAL = 2.2
export const CRUMBLE_FIRST_DELAY = 3
/** Seconds a marked tile trembles before it drops. */
export const CRUMBLE_WARN = 1.6
/** Seconds before a dropped tile grows back. */
export const CRUMBLE_REGROW = 8
/** Falls the traveller can take before the boss wins. */
export const HEARTS = 3
