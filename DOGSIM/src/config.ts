// All the knobs in one place.

/** Top of the vet room's floor. The real avatar is hidden on the ground underneath a backdrop. */
export const FLOOR_Y = 3
/** Height of the flat backdrop that hides the ground. Must be above the hidden avatar's head. */
export const BACKDROP_Y = 2.4
export const BACKDROP_COLOR = '#F3E9FF'

/** The room is a square diorama centred on the parcel. */
export const ROOM_SIZE = 3.2
export const ROOM_MIN = 8 - ROOM_SIZE / 2
export const ROOM_MAX = 8 + ROOM_SIZE / 2
export const WALL_HEIGHT = 1.45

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
/**
 * Horizontal distance from the middle of the room. The rooms sit off-centre round the building, so
 * this has to stay small enough that the camera never leaves the 16 m parcel while orbiting.
 */
export const CAM_ORBIT_RADIUS = 6.0
/** Seconds the camera takes to swing round to the next room. */
export const ROOM_TURN_SECONDS = 1.2
/** 225 puts the camera at the open front corner, looking at the two papered walls. */
export const CAM_YAW_DEG = 225

/** Walking speeds in metres per second. */
export const VET_SPEED = 1.05
export const DOG_SPEED = 0.7
export const DOG_TROT_SPEED = 1.1
/** How close the vet stands to the pup when giving pets. */
export const PET_DISTANCE = 0.36
/** Seconds one round of pets lasts. */
export const PET_TIME = 2.6
/** Maximum happiness hearts shown in the UI. */
export const MAX_HAPPY = 5
