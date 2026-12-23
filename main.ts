// JSONL object filter (Node 22, standard library only).
//
// Reads the one file in $MAKEFUN_INPUT_DIR (default /input), named
// <id>.in, and writes <id>.out in $MAKEFUN_OUTPUT_DIR (default
// /output). A line ends at an LF byte (0x0A) and nowhere else: a CR
// before it, spaces and tabs around a value, and every other byte of
// a kept line are part of that line. Each line that parses per
// RFC 8259 as a single JSON value whose top level is an object is
// written with its original bytes unchanged, followed by one LF.
// Arrays, strings, numbers, booleans, null, malformed lines and
// blank lines are dropped. A last line with no LF still counts; a
// file ending in LF has no line after it; an empty file (or one in
// which nothing passes) yields an empty output file, still written.
//
// Method: work on the raw bytes so nothing is ever reformatted.
// Splitting at LF bytes is safe for UTF-8 text, since 0x0A never
// occurs inside a multi-byte sequence. A line can only be an object
// when its first non-whitespace byte (JSON whitespace is space, tab
// and CR here, LF being the line end) is '{', so other lines are
// dropped without parsing; candidate lines go to JSON.parse, which
// accepts exactly the RFC 8259 grammar, and the parsed value must
// be a non-null, non-array object. Kept line slices are collected
// and concatenated once with their LF terminators.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const LF = 0x0a;
const CR = 0x0d;
const TAB = 0x09;
const SPACE = 0x20;
const OPEN_BRACE = 0x7b; // {

function passes(line: Buffer): boolean {
  // Skip JSON whitespace; only a '{' can start a top-level object.
  let i = 0;
  while (i < line.length) {
    const b = line[i];
    if (b === SPACE || b === TAB || b === CR) {
      i++;
    } else {
      break;
    }
  }
  if (i >= line.length || line[i] !== OPEN_BRACE) {
    return false;
  }
  let value: unknown;
  try {
    value = JSON.parse(line.toString("utf8"));
  } catch {
    return false; // malformed JSON is dropped, never an error
  }
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function filter(data: Buffer): Buffer {
  const kept: Buffer[] = [];
  const newline = Buffer.from([LF]);
  let start = 0;
  for (let i = 0; i < data.length; i++) {
    if (data[i] === LF) {
      const line = data.subarray(start, i);
      if (passes(line)) {
        kept.push(line, newline);
      }
      start = i + 1;
    }
  }
  // A trailing partial line (no final LF) is a line like any other;
  // when the file ends with LF, start === data.length and there is
  // no further line. An empty file likewise has no line at all.
  if (start < data.length) {
    const line = data.subarray(start);
    if (passes(line)) {
      kept.push(line, newline);
    }
  }
  return Buffer.concat(kept);
}

function main(): void {
  const inDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  const name = readdirSync(inDir)[0];
  const data = readFileSync(`${inDir}/${name}`);
  const outName = name.endsWith(".in") ? `${name.slice(0, -3)}.out` : `${name}.out`;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/${outName}`, filter(data));
}

main();
