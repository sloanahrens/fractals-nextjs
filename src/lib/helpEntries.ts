/**
 * What the help overlay says, and the one rule about its shortcut.
 *
 * The text is data rather than markup so it can be checked without a browser:
 * `src/lib/__tests__/helpEntries.test.ts` holds the shape of it, and
 * `src/__tests__/help-overlay-panel.test.ts` checks the key names it gives for
 * the canvas against the keys `src/lib/canvasNavigation.ts` really handles.
 * A section here that names a key the canvas does not read is stale help.
 *
 * The fractal row's help names the buttons off `FRACTAL_TYPES` itself, so the
 * order the help gives is the order the picker draws.
 */
import { FRACTAL_TYPES } from "./fractalTypes";

/** The dialog's heading, which the dialog element points `aria-labelledby` at. */
export const HELP_DIALOG_TITLE = "How to use the explorer";

/** One way to drive the explorer: the control, and what it does. */
export interface HelpEntry {
  /** The key, button or control the user reaches for, as it is written on it. */
  keys: string;
  /** What that control does. */
  action: string;
}

/** A group of entries under one heading in the dialog. */
export interface HelpSection {
  title: string;
  entries: HelpEntry[];
}

/**
 * The fractals the buttons name, in the row's own order, as one phrase.
 *
 * Read off `FRACTAL_TYPES` rather than written down again, so a fractal added
 * to the picker arrives in the help with it, and the help and the row cannot
 * disagree about the order of the buttons.
 */
function fractalButtonNames(): string {
  const names = FRACTAL_TYPES.map((type) => type.label);

  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Every gesture, key and control the explorer answers to, grouped as the
 * dialog lists them.
 *
 * Only what the app really does belongs here — a row for a control that does
 * not exist is worse than a missing row, because a user trusts it.
 */
export const HELP_SECTIONS: HelpSection[] = [
  {
    title: "Mouse and touch",
    entries: [
      {
        keys: "Wheel",
        action: "Zoom in and out at the pointer",
      },
      {
        keys: "Drag",
        action: "Pan the view",
      },
      {
        keys: "One-finger drag",
        action: "Pan the view on a touch screen",
      },
      {
        keys: "Two-finger pinch",
        action:
          "Zoom in and out about the point between your fingers on a touch screen; move both fingers together to pan as well",
      },
    ],
  },
  {
    title: "Keyboard",
    entries: [
      {
        keys: "ArrowLeft / ArrowRight / ArrowUp / ArrowDown",
        action:
          "Pan the view a tenth of its own width or height, from anywhere on the page: focus does not have to be on the image first",
      },
      {
        keys: "+ / -",
        action: "Zoom in and out about the centre, from anywhere on the page",
      },
      {
        keys: "R",
        action:
          "Put the view back on the fractal's own default frame, exactly as the Reset View button does, from anywhere on the page",
      },
    ],
  },
  {
    title: "Nearby places",
    entries: [
      {
        keys: "Fractal buttons",
        action:
          `${fractalButtonNames()}, top left of the picture (it scrolls sideways on a narrow screen), the current one lit: a click flies to that fractal's showpiece place. A fractal with a setting gets chips under the buttons, and Custom opens Settings at the Real box`,
      },
      {
        keys: "Julia map",
        action:
          "In Settings, under the Julia constant, the Mandelbrot set drawn small as the map of its constants: point at it, or drag along it, and the constant becomes the point under your pointer, so the picture on the canvas turns into that Julia set as you move. One Back returns to the constant you started from. Focus it and the arrow keys move the constant a step at a time instead",
      },
      {
        keys: "Nearby tile",
        action:
          "Click a picture in the strip along the bottom, or Tab to it and press Enter, to fly to that place; hover or focus a tile to read its name",
      },
      {
        keys: "More",
        action: "Show the next suggestions in the strip",
      },
      {
        keys: "Surprise me",
        action:
          "Button in the top bar that flies to one of the nearby places at random, never the one you are on; press it again for another",
      },
      {
        keys: "Back / Forward",
        action:
          "Buttons in the top bar that retrace the places you jumped to, as the browser's own do; each is disabled when there is nowhere to go",
      },
      {
        keys: "Blank picture",
        action:
          "If a zoom lands on a picture of one colour, a small note says there is nothing to see, with a Back button; it never moves the view, and goes when the view changes",
      },
    ],
  },
  {
    title: "Tour",
    entries: [
      {
        keys: "Tour",
        action:
          "Button in the top bar that starts a tour: every control hides and the picture drifts from place to place, about 8 seconds at each, fading between them. Any key, touch, click or mouse movement stops it and brings everything back on the place it was showing; Back returns to where you were before",
      },
      {
        keys: "20 seconds of quiet",
        action:
          "Leave the page alone for 20 seconds, with this window in front and the Settings drawer and this help shut, and a tour starts by itself; after you stop one, 15 seconds is enough for the next",
      },
      {
        keys: "#tour",
        action:
          "Open the page with #tour on the end of its address, or add &tour=1 to a view link, and the tour starts as soon as the picture is drawn",
      },
    ],
  },
  {
    title: "Auto-wander",
    entries: [
      {
        keys: "Auto-wander",
        action:
          "Press the Auto-wander pill at the bottom right of the picture, or tick Auto-wander in the Settings drawer, and the view flies on by itself: a flight drifts through nearby views, then hops to a place from the catalogue and flies on from there. The hops take turns through every fractal in every Look (Normal and the three orbit traps): each fractal is shown in each Look once before any pair comes round again, and a hop dissolves into the next place and Look rather than cutting. An orbit trap takes longer to draw, and the flight waits for each frame to draw before it moves on. If a flight cannot draw, the walk falls back to stepping. While it is on the pill says Wandering; press it again to stop. With reduced motion the walk steps instead: every few seconds, three small steps nearby and then a hop, with the seconds to the next step on the pill",
      },
      {
        keys: "Slow, Medium, Fast",
        action:
          "In Settings, under Auto-wander, with motion allowed: how fast a flight flies, Medium by default. Pressing one changes a flight already under way from its next move. The speed is not remembered between visits",
      },
      {
        keys: "Flight link",
        action:
          "Open a link copied with Copy flight link and the same flight replays from that view, with the same seed and speed, as long as the app's path rules are unchanged",
      },
      {
        keys: "Seconds between steps",
        action:
          "In Settings, under Auto-wander, with reduced motion or after a flight cannot draw: how long Auto-wander waits between steps, from 1 to 120, 5 by default. With motion allowed the walk flies and this box is not shown",
      },
    ],
  },
  {
    title: "Views and links",
    entries: [
      {
        keys: "Settings",
        action:
          "Open the drawer that holds every other control; Escape, Close or a click outside it shuts it",
      },
      {
        keys: "Reverse / Shift",
        action:
          "In Settings, under Color Scheme: Reverse walks the palette backwards and Shift slides it a fraction of a turn round, 0 to 100 percent, with Reset colours to put both back. Either repaints the picture at once from iteration counts already computed, so it is instant however deep the view, and both travel in a link, so Copy link, Back and a saved view carry them. A tour or Surprise me puts both back by itself, so neither is tinted by a setting left over from before",
      },
      {
        keys: "Look",
        action:
          "The Look button at the bottom right of the picture, beside the Auto-wander pill, shows the look that is on — Normal, or the orbit trap in use — and opens a short menu of the four looks, the same four the Look select in Settings offers (above the Shift slider, the same setting). An orbit trap colours each point by how close its orbit comes to a fixed point, line or circle instead of by how long it took to escape. An orbit trap renders more slowly than Normal. Switching between Normal and a trap draws the view again to measure those distances, and the page stays usable while it draws; after that moving between Orbit Trap: Point, Line and Circle, and Color Scheme, Reverse, Shift and Cycle colours, repaint at once and add no history entry. Reset colours puts the look back to Normal. The look travels in a link, Copy tour link and a saved view, but the preview a chat shows for a shared link is always the Normal picture of that place. A tour or Surprise me goes back to Normal by itself, and the button hides while a tour plays",
      },
      {
        keys: "Cycle colours",
        action:
          "In Settings, under the Shift slider: the palette flows slowly round a turn and the picture is repainted from iteration counts already computed, so it costs no new work however deep the view. Slow, Medium or Fast sets how long a loop takes; the animation pauses while you drag the picture or the slider, while the Help is up, while a tour plays and while the tab is hidden, and is not offered at all if your system asks for reduced motion. Switching it off leaves the Shift where it stopped",
      },
      {
        keys: "Presets",
        action:
          "Pick a built-in view for the fractal on the canvas from the Presets dropdown in Settings, or save and load your own",
      },
      {
        keys: "Copy link",
        action:
          "Copy a link to the view on screen to share: it opens on the same view and previews as that view in a chat. The address bar already follows the view, so it can be bookmarked as it is",
      },
      {
        keys: "Share",
        action:
          "Where your browser has a share sheet — phones, and Safari or Chrome — Share beside Copy link hands it the same link under the view's own title, so it goes to a chat or an app in one tap. The button is not there where the browser has no sheet, and Copy link is the whole story there. Dismissing the sheet shares nothing and leaves everything as it was",
      },
      {
        keys: "Copy tour link",
        action:
          "Copy the places you have just visited, up to the last eight of them, as a walk to share: whoever opens the link sees the first place and is then taken through the rest, about 8 seconds at each, and is carried on wandering from the last one. It needs at least two places, so it stays off until you have been somewhere. Any key, touch or click stops the walk for good",
      },
      {
        keys: "Download PNG",
        action:
          "Save the canvas at its full resolution, or pick a Shape and an Export size — 2x, 4x or the largest whole multiple that fits, or a wallpaper shape (Desktop 16:9, Phone 9:19.5, Square 1:1) at one of its own pixel sizes — to draw the same view again off-screen, framed for that shape, and save that, with the size in the file name. The card shows how far along the export is and offers a Cancel button; the picture on screen is untouched",
      },
      {
        keys: "Math",
        action:
          "The mathematics of the picture sits on a card under the fractal buttons, shown from the first visit: the rule repeated for every point and the fractal's setting with its real value, on one line. More adds where each point starts, what the setting means, the view's centre, width, zoom, iteration cap and colours, how a point is coloured and a few plain sentences, and names the place when you are on one. Expanded, it also follows the pointer: hover the picture and it names the number under the pointer, whether that point escaped and on which step (or which root Newton's method settles on), with a swatch of the colour it is painted and a small plot of the path that point's orbit took, so you can watch a point inside the set spiral in and one outside it fly off; Play walks that path a step at a time. The numbers follow the view as you zoom and pan. The Math button in the top bar hides and shows the card, and so does Escape while the card or the button has focus; the card is also hidden during a tour. The browser remembers whether it is shown and whether it is expanded",
      },
      {
        keys: "Help / ?",
        action: "Open this help, from the button or the ? key",
      },
    ],
  },
];

/** The elements whose own keystrokes belong to them rather than to the page. */
const TEXT_ENTRY_TAGS = new Set(["INPUT", "SELECT", "TEXTAREA"]);

/** The parts of a `keydown` the `?` shortcut is decided by. */
export interface HelpShortcutEvent {
  /** `KeyboardEvent.key` of the press. */
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** Tag name of the focused element, upper case, as the DOM reports it. */
  targetTagName: string;
  /** Whether the focused element is an editable region of its own. */
  targetIsContentEditable: boolean;
}

/**
 * Whether a keypress should open the help overlay
 *
 * `?` on most layouts is Shift and `/`, so Shift is how the character is
 * typed and is not a modifier that disqualifies the shortcut; Control, Meta
 * and Alt mean a different command and leave the `?` to it. A press inside a
 * field is the field's — a `?` typed into a coordinate box has to reach the
 * box, and the arrow keys the canvas reads are the same story.
 *
 * @param event - The parts of the keydown this decision needs
 * @returns True when the help overlay should open
 */
export function opensHelpShortcut(event: HelpShortcutEvent): boolean {
  if (event.key !== "?") return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.targetIsContentEditable) return false;

  return !TEXT_ENTRY_TAGS.has(event.targetTagName);
}
