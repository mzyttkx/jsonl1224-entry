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
// occurs inside a multi-byte sequence, and Buffer.indexOf finds
// each LF natively instead of scanning byte by byte in JS, which
// keeps a 20 MB / 100,000-line file well inside the time limit.
// A line can only be an object when its first non-whitespace byte
// (JSON whitespace is space, tab and CR here, LF being the line
// end) is '{', so other lines are dropped without parsing;
// candidate lines go to JSON.parse, which accepts exactly the
// RFC 8259 grammar (duplicate and "__proto__" keys, lone-surrogate
// escapes such as \ud800, and numbers judged by form such as 1e400
// all parse; 01, +1, 1., raw control characters in strings, bad
// escapes and trailing junk do not), and the parsed value must be
// a non-null, non-array object. Kept line slices are collected and
// concatenated once with their LF terminators.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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
  for (;;) {
    const i = data.indexOf(LF, start);
    if (i === -1) {
      break;
    }
    const line = data.subarray(start, i);
    if (passes(line)) {
      kept.push(line, newline);
    }
    start = i + 1;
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
  // The input directory holds exactly one <id>.in file; prefer a
  // ".in" name (sorted, so the choice is deterministic) over any
  // stray entry, and fall back to the first entry if none matches.
  const entries = readdirSync(inDir).sort();
  const name = entries.find((entry) => entry.endsWith(".in")) ?? entries[0];
  const data = readFileSync(join(inDir, name));
  const outName = name.endsWith(".in") ? `${name.slice(0, -3)}.out` : `${name}.out`;
  mkdirSync(outDir, { recursive: true });
  // Written unconditionally: no passing line still means an (empty)
  // output file, and falling off the end exits with code 0.
  writeFileSync(join(outDir, outName), filter(data));
}

main();
