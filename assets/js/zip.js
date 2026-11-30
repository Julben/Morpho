// Archive ZIP sans compression (les JPEG sont déjà compressés).
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

// files : [{ name: 'photos/x/a.jpg', data: Uint8Array }]
export function zip(files) {
  const enc = new TextEncoder();
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const day = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const common = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x0800], [4, 0], [6, time], [8, day]].forEach(([o, v]) => common.setUint16(o, v, true));
    common.setUint32(10, crc32(f.data), true);
    common.setUint32(14, f.data.length, true);
    common.setUint32(18, f.data.length, true);
    common.setUint16(22, name.length, true);
    const local = [new Uint8Array([0x50, 0x4b, 3, 4]), new Uint8Array(common.buffer), name, f.data];
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), new Uint8Array(common.buffer), new Uint8Array(tail.buffer), name);
    parts.push(...local);
    offset += local.reduce((n, p) => n + p.length, 0);
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
