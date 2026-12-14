// Simulation and video constants shared by the bake, the renderer and the scripts.
export const GRAVITY = 40; // units/s^2 (1 unit = 5 cm, so this is a 0.2x slow-motion of real gravity)
export const PHYS_HZ = 240; // fixed Rapier step
export const SAMPLE_HZ = 120; // transforms recorded at this rate
export const FPS = 30;
export const DURATION = 45; // seconds of video
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FRICTION = 0.4;
export const RESTITUTION = 0.05;
