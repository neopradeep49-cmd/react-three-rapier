import vo from "./vo.json";

/** On-screen captions and voice-over lines (the VO also goes to the .srt file). */

export interface Cue {
  from: number;
  to: number;
  text: string;
}

export const CAPTIONS: Cue[] = [
  { from: 0.4, to: 5, text: "WHY DIDN'T 50 Hz FALL?" },
  { from: 5.4, to: 15, text: "MORE LOAD = SLOWER TURBINE = LOWER Hz" },
  { from: 15.5, to: 30, text: "SPEED SENSOR → PILOT VALVE MOVES" },
  { from: 30.4, to: 45, text: "OIL PUSHES PISTON → GATE RING → GATES OPEN" },
  { from: 45.4, to: 55, text: "FEEDBACK RE-CENTRES THE VALVE" }
];

export const VO: Cue[] = vo;
