import fs from 'fs';
import path from 'path';

const rootDir = path.resolve(__dirname, '../..');
const packageJson = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
) as {
  version: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const appJson = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'app.json'), 'utf8')
) as {
  expo: { version: string };
};

describe('package.json hygiene', () => {
  it('does not list any package in both dependencies and devDependencies', () => {
    const deps = new Set(Object.keys(packageJson.dependencies));
    const duplicates = Object.keys(packageJson.devDependencies).filter((pkg) =>
      deps.has(pkg)
    );
    expect(duplicates).toEqual([]);
  });

  it('keeps test and dev tooling out of runtime dependencies', () => {
    const devOnlyPackages = [
      '@expo/ngrok',
      '@types/jest',
      '@types/react',
      'babel-preset-expo',
      'jest',
      'ts-jest',
      'typescript',
    ];
    for (const pkg of devOnlyPackages) {
      expect(packageJson.dependencies).not.toHaveProperty(pkg);
      expect(packageJson.devDependencies).toHaveProperty(pkg);
    }
  });

  it('matches app.json expo.version', () => {
    expect(packageJson.version).toBe(appJson.expo.version);
  });
});
