// Run with Sharp available locally or pass the path to its module.
const { readFile, writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const sharp = require(process.argv[2] ? resolve(process.argv[2]) : 'sharp');

async function main() {
  const [svg, small] = await Promise.all(['book.svg', 'book-small.svg'].map((name) =>
    readFile(resolve(__dirname, '../assets', name))));
  const render = (size) => {
    const compact = size <= 20;
    return sharp(compact ? small : svg, { density: 72 * size / (compact ? 16 : 128) })
      .resize(size, size).ensureAlpha().png().toBuffer();
  };
  const sizes = [256, 128, 64, 48, 40, 32, 24, 20, 16];
  const images = await Promise.all(sizes.map(render));
  const directory = Buffer.alloc(6 + sizes.length * 16);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(sizes.length, 4);
  let offset = directory.length;
  for (const [i, size] of sizes.entries()) {
    const start = 6 + i * 16;
    const image = images[i];
    directory[start] = directory[start + 1] = size % 256;
    directory.writeUInt16LE(1, start + 4);
    directory.writeUInt16LE(32, start + 6);
    directory.writeUInt32LE(image.length, start + 8);
    directory.writeUInt32LE(offset, start + 12);
    offset += image.length;
  }
  await Promise.all([
    writeFile(resolve(__dirname, 'windows/icon.ico'), Buffer.concat([directory, ...images])),
    writeFile(resolve(__dirname, 'appicon.png'), images[0]),
    writeFile(resolve(__dirname, '../assets/mdreader-sample.png'), images[0]),
  ]);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
