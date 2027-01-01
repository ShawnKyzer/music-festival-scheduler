import React from 'react';

const { renderToStaticMarkup } = require('react-dom/server') as {
  renderToStaticMarkup: (element: React.ReactElement) => string;
};

const mockPlatform = { OS: 'android' as string };

jest.mock('react-native', () => {
  const MockReact = require('react') as typeof import('react');
  const createHost = (tag: string) => {
    const Component = ({ children }: { children?: React.ReactNode }) =>
      MockReact.createElement(tag, null, children);
    return Component;
  };

  return {
    Platform: mockPlatform,
    View: createHost('div'),
    Text: createHost('span'),
    Pressable: createHost('button'),
    ActivityIndicator: createHost('span'),
    StyleSheet: {
      create: <T,>(styles: T) => styles,
    },
  };
});

jest.mock('@expo/vector-icons', () => ({
  Ionicons: () => null,
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.1.0' } },
}));

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  createDownloadResumable: jest.fn(),
  getContentUriAsync: jest.fn(),
}));

jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn(),
}));

import SettingsScreen from '../../app/(tabs)/settings';

describe('SettingsScreen', () => {
  it('shows About with app version and the Updates section on Android', () => {
    mockPlatform.OS = 'android';
    const html = renderToStaticMarkup(React.createElement(SettingsScreen));

    expect(html).toContain('About');
    expect(html).toContain('Version 1.1.0');
    expect(html).toContain('Updates');
    expect(html).toContain('Check for Updates');
  });

  it('shows About with app version and hides the Updates section on iOS', () => {
    mockPlatform.OS = 'ios';
    const html = renderToStaticMarkup(React.createElement(SettingsScreen));

    expect(html).toContain('About');
    expect(html).toContain('Version 1.1.0');
    expect(html).not.toContain('Updates');
    expect(html).not.toContain('Check for Updates');
  });

  it('hides the Updates section on non-Android platforms such as web', () => {
    mockPlatform.OS = 'web';
    const html = renderToStaticMarkup(React.createElement(SettingsScreen));

    expect(html).toContain('About');
    expect(html).toContain('Version 1.1.0');
    expect(html).not.toContain('Updates');
    expect(html).not.toContain('Check for Updates');
  });
});
