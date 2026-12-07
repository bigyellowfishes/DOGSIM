// All the knobs in one place.

/** Top of the vet room's floor. The real avatar is hidden on the ground underneath a backdrop. */
export const FLOOR_Y = 3
/** Height of the flat backdrop that hides the ground. Must be above the hidden avatar's head. */
export const BACKDROP_Y = 2.4
export const BACKDROP_COLOR = '#F3E9FF'

/**
 * Every room is a 4 m square diorama. Its near corner (ROOM_MIN, ROOM_MIN) is pinned to the building
 * centre and it grows away from there, so the far walls are at ROOM_MAX.
 */
export const ROOM_SIZE = 4.0
export const ROOM_MIN = 6.4
export const ROOM_MAX = ROOM_MIN + ROOM_SIZE
/**
 * The main room, bathroom and school were first laid out for 3.2 m rooms, with their furniture
 * against the back walls. In the bigger rooms that furniture sits this much further back, with the
 * walls, and the new space is open floor at the front.
 */
export const SHIFT = ROOM_SIZE - 3.2
export const WALL_HEIGHT = 1.45
/** The Agility Course (its run is spread out over the whole floor). */
export const AGILITY_SIZE = ROOM_SIZE
/** Each room's size: main room, bathroom, school, agility. (They can differ; the camera copes.) */
export const ROOM_SIZES = [ROOM_SIZE, ROOM_SIZE, ROOM_SIZE, AGILITY_SIZE]
/** The far edge of room i (its near corner is always ROOM_MIN, ROOM_MIN, at the building centre). */
export function roomMax(i: number) {
  return ROOM_MIN + (ROOM_SIZES[i] ?? ROOM_SIZE)
}

/** Camera elevation above the horizon. 35.264 is the true isometric angle. */
export const CAM_ELEVATION_DEG = 35.264
/**
 * Zoom levels as fields of view, from most zoomed in to most zoomed out. Each level is its own
 * virtual camera (the explorer only reads a camera's FOV when it switches to it).
 */
export const ZOOM_FOVS = [17, 21, 26, 32, 39, 47, 56]
/** Index into ZOOM_FOVS that the scene starts on. */
export const ZOOM_DEFAULT = 3
/** Seconds the explorer takes to blend from one zoom level to the next. */
export const ZOOM_BLEND_SECONDS = 0.3
/** Pixels of up/down mouse drag per zoom level (drag up = zoom in). */
export const ZOOM_DRAG_PIXELS = 45
/** Degrees per rotate button press, per second of holding a key, and per pixel of mouse drag. */
export const ROTATE_STEP = 45
export const ROTATE_KEY_SPEED = 90
export const DRAG_SENSITIVITY = 0.35
/** A press that moves less than this many pixels counts as a click, not a drag. */
export const CLICK_MAX_PIXELS = 6
/** The same on a touch screen: fingers wobble more than a mouse, so a tap can move further. */
export const CLICK_MAX_PIXELS_TOUCH = 18
/**
 * Horizontal distance from the middle of the room. The rooms sit off-centre round the building, so
 * this has to stay small enough that the camera never leaves the 16 m parcel while orbiting.
 */
export const CAM_ORBIT_RADIUS = 6.0
/** Seconds the camera takes to swing round to the next room. */
export const ROOM_TURN_SECONDS = 1.2
/** 225 puts the camera at the open front corner, looking at the two papered walls. */
export const CAM_YAW_DEG = 225

/**
 * The carer is a small copy of your own Decentraland avatar (your outfit, read from your profile).
 * Set to false to bring back the chibi carer built from primitives.
 */
export const USE_PLAYER_AVATAR = true
/** How big that avatar copy is: a 1.8 m avatar at 0.375 stands about 68 cm. */
export const AVATAR_SCALE = 0.375

/** Walking speeds in metres per second. */
export const VET_SPEED = 1.05
export const DOG_SPEED = 0.7
/** The pup's brisker walk (arriving, following, fetching). Following adds 10%, just enough to keep up with the carer. */
export const DOG_TROT_SPEED = 0.95
/** How close the vet stands to the pup when giving pets. */
export const PET_DISTANCE = 0.36
/** Seconds one round of pets lasts. */
export const PET_TIME = 2.6
/** Maximum happiness hearts shown in the UI. */
export const MAX_HAPPY = 5
