// Narrow ZIP32 profile for prebuilt A1 artifacts. Stored entries, fixed DOS time,
// regular files only, no extras/comments/descriptors/ZIP64 or duplicate names.
import {crc32} from 'node:zlib';
import {safePath} from './azure-candidate-server.mjs';

export const ZIP_LIMIT = 1_000_000_000;
const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;

function zipParts(entries) {
  const ordered = [...entries].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  if (!ordered.length || ordered.length >= 0xffff) throw new Error('invalid ZIP entry count');
  const body = [], directory = [];
  let last = '', offset = 0, directoryBytes = 0;
  for (const [path, data] of ordered) {
    if (!safePath(path) || path === last || !Buffer.isBuffer(data) || data.length > ZIP_LIMIT)
      throw new Error('invalid or duplicate ZIP entry');
    last = path;
    const name = Buffer.from(path, 'ascii');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL, 0);
    central.writeUInt16LE(0x314, 4); // ZIP 2.0 on Unix
    local.copy(central, 6, 4, 30);
    central.writeUInt32LE(0o100644 * 65536, 38);
    central.writeUInt32LE(offset, 42);
    body.push(local, name, data);
    directory.push(central, name);
    offset += local.length + name.length + data.length;
    directoryBytes += central.length + name.length;
    if (offset + directoryBytes + 22 > ZIP_LIMIT) throw new Error('ZIP exceeds the local F1 storage ceiling');
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END, 0);
  end.writeUInt16LE(ordered.length, 8);
  end.writeUInt16LE(ordered.length, 10);
  end.writeUInt32LE(directoryBytes, 12);
  end.writeUInt32LE(offset, 16);
  return {parts: [...body, ...directory, end], bytes: offset + directoryBytes + end.length};
}

export function makeZip(entries) {
  const {parts, bytes} = zipParts(entries);
  return Buffer.concat(parts, bytes);
}

// Read local records without extracting. Re-encoding and comparing the canonical
// parts verifies CRCs, the full central directory, offsets and EOF independently.
export function readZip(data) {
  if (!Buffer.isBuffer(data) || data.length > ZIP_LIMIT || data.length < 22) throw new Error('invalid ZIP size');
  const entries = [];
  let offset = 0;
  while (offset + 30 <= data.length && data.readUInt32LE(offset) === LOCAL) {
    const nameLength = data.readUInt16LE(offset + 26);
    const start = offset + 30 + nameLength;
    const end = start + data.readUInt32LE(offset + 18);
    if (!nameLength || nameLength > 512 || end > data.length || entries.length >= 0xfffe) throw new Error('malformed ZIP local record');
    entries.push([data.toString('latin1', offset + 30, start), data.subarray(start, end)]);
    offset = end;
  }
  const {parts, bytes} = zipParts(entries);
  if (bytes !== data.length) throw new Error('malformed ZIP directory or trailing data');
  offset = 0;
  for (const part of parts) {
    if (!part.equals(data.subarray(offset, offset + part.length))) throw new Error('ZIP differs from the canonical archive');
    offset += part.length;
  }
  return new Map(entries);
}
