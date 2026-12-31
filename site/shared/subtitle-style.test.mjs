import { expect, test } from "bun:test";
import { assDialogueText, defaultStyle, styleMergedAss } from "./subtitle-style.ts";

test("converts inline SRT emphasis without displaying font markup", () => {
  expect(assDialogueText("<i>He left an hour ago.</i>")).toBe("{\\i1}He left an hour ago.{\\i0}");
  expect(assDialogueText('<FONT color="#abc"><B>中<u>文</u></B></FONT>')).toBe(
    "{\\b1}中{\\u1}文{\\u0}{\\b0}",
  );
});

test("restores the effective style after nested emphasis", () => {
  expect(assDialogueText("<b>A<b>B</b>C</b>D")).toBe("{\\b1}ABC{\\b0}D");
  const master = { ...defaultStyle, italic: true };
  expect(assDialogueText("<i>one</i> two", {}, undefined, undefined, undefined, 0, master)).toBe("one two");
  expect(assDialogueText("<i>one</i> two", { italic: false }, undefined, undefined, undefined, 0, master)).toBe(
    "{\\i0}{\\i1}one{\\i0} two",
  );
});

test("keeps literal angle brackets, escaped braces, line breaks and cue positioning", () => {
  expect(assDialogueText("2 < 3 > 1 {x}\r\n<i>Hi</i> <item>", {}, 50, 50)).toBe(
    "{\\pos(960,540)}2 < 3 > 1 \\{x\\}\\N{\\i1}Hi{\\i0} <item>",
  );
});

test("keeps the first merged track on top whichever edge the text hangs from", () => {
  const written = (margin) =>
    `Style: Track${margin},Arial,54,&H00FFFFFF,&H000000FF,&H00101010,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,40,40,${margin},1`;
  const merged = [184, 112, 40].map(written).join("\n");
  const styled = (alignment) =>
    styleMergedAss(merged, { ...defaultStyle, alignment })
      .split("\n")
      .map((line) => line.split(","))
      .map((fields) => [Number(fields[18]), Number(fields[21])]);
  // Measured from the bottom edge, the first track needs the largest margin to be the top line.
  expect(styled("bottom-center")).toEqual([[2, 184], [2, 112], [2, 40]]);
  // Measured from the top edge, it needs the smallest.
  expect(styled("top-center")).toEqual([[8, 40], [8, 112], [8, 184]]);
  expect(styleMergedAss(written(40), { ...defaultStyle, alignment: "top-left" })).toContain(",7,40,40,40,1");
});
