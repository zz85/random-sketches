// The WSF international singles court, in metres (World Squash Federation, Specifications for Squash Courts).
// Frame: x across the court from the left wall (0) to the right wall (6.4) as you face the front wall,
// y from the front wall (0) to the back wall (9.75), z up from the floor.

export const W = 6.4;            // width between the side walls
export const L = 9.75;           // length between the front and back walls (diagonal 11.665)
export const LINE = 0.05;        // every line, and the board on top of the tin, is 50 mm wide
export const FRONT_OUT = 4.57;   // lower edge of the front-wall line
export const BACK_OUT = 2.13;    // lower edge of the back-wall line
export const SERVICE = 1.78;     // lower edge of the service line on the front wall (its top edge is 1.83, six feet)
export const TIN_WSF = 0.48;     // top of the tin
export const TIN_PSA = 0.43;     // the 17 inch tin of the professional tour
export const SHORT = L - 4.26;   // back edge of the short line, 4.26 from the back wall (the line spans 5.44 to 5.49)
export const BOX = 1.6;          // service boxes, inside dimension
export const CEIL = 5.64;        // minimum clear height above the floor

// The ball (WSF ball specification, double yellow dot): 40 mm, 24 g.
export const BALL_R = 0.02;
export const BALL_M = 0.024;

export const T = { x: W / 2, y: SHORT };

// Height of the lower edge of the side-wall line, which falls in a straight line from the front to the back.
export const sideOut = (y) => FRONT_OUT - (FRONT_OUT - BACK_OUT) * Math.min(1, Math.max(0, y / L));

// Inside of a service box, 'L' or 'R' as you face the front wall.
export const boxRect = (box) => (box === 'L'
  ? { x0: 0, x1: BOX, y0: SHORT, y1: SHORT + BOX }
  : { x0: W - BOX, x1: W, y0: SHORT, y1: SHORT + BOX });

// Painted lines as rectangles on their surface, for drawing. Floor rects are [x0, y0, x1, y1].
export function floorLines() {
  const h = LINE / 2;
  return [
    [0, SHORT - LINE, W, SHORT],                              // short line
    [W / 2 - h, SHORT, W / 2 + h, L],                         // half-court line
    [BOX, SHORT, BOX + LINE, SHORT + BOX + LINE],             // left box, side
    [0, SHORT + BOX, BOX + LINE, SHORT + BOX + LINE],         // left box, back
    [W - BOX - LINE, SHORT, W - BOX, SHORT + BOX + LINE],     // right box, side
    [W - BOX - LINE, SHORT + BOX, W, SHORT + BOX + LINE],     // right box, back
  ];
}
