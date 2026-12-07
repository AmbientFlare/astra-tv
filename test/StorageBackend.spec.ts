import fs from 'fs';
import path from 'path';

// On RN 0.83 the AsyncStorage exported by @amazon-devices/react-native-kepler
// keeps nothing between launches, and it can't see what RN 0.72 builds saved.
// Saved data has to go through the async-storage package, which reaches the
// system store every Astra version has used.
const sourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });

describe('storage backend', () => {
  it('never takes AsyncStorage from react-native-kepler', () => {
    const offenders = sourceFiles(path.join(__dirname, '..', 'src')).filter(
      (file) =>
        /import\s*{[^}]*\bAsyncStorage\b[^}]*}\s*from\s*'@amazon-devices\/react-native-kepler'/.test(
          fs.readFileSync(file, 'utf8'),
        ),
    );
    expect(offenders).toEqual([]);
  });
});
