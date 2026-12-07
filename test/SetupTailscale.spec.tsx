/**
 * A server reachable only over Tailscale cannot answer until the TV has
 * signed in to the tailnet, and a new viewer has no Settings to get there.
 * The setup wizard must offer the sign-in itself.
 */
import {Keyboard} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import React from 'react';

import {SetupScreen} from '../src/screens/SetupScreen';
import {connect} from '../src/services/jellyfin';

const mockTunnel = {state: 0};

// Not in the test preset's Keyboard; the wizard calls it on every step change.
Keyboard.dismiss = jest.fn();

jest.mock('@astra/tailnet', () => ({
  hasRoute: () => -1,
  isAvailable: () => true,
  setTarget: () => 0,
  signOut: () => 0,
  start: () => {
    mockTunnel.state = 3;
    return 0;
  },
  status: () => ({state: mockTunnel.state, authUrl: 'https://login.example'}),
  stop: () => {
    mockTunnel.state = 0;
    return true;
  },
}));

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {TextInput, View} = require('react-native');
  return {
    AsyncStorage: {
      getItem: async () => null,
      setItem: async () => undefined,
      multiRemove: async () => undefined,
    },
    TextInput,
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
    useTVEventHandler: jest.fn(),
  };
});

jest.mock('../src/components/FocusableItem', () => {
  const MockReact = require('react');
  const {Pressable} = require('react-native');
  return {
    FocusableItem: ({
      children,
      focusedStyle: _focusedStyle,
      hasTVPreferredFocus: _preferred,
      ...props
    }: Record<string, unknown>) =>
      MockReact.createElement(Pressable, props, children),
  };
});

jest.mock('../src/components/TVTextInput', () => {
  const MockReact = require('react');
  const {TextInput} = require('react-native');
  return {
    TVTextInput: MockReact.forwardRef(
      (props: Record<string, unknown>, ref: unknown) =>
        MockReact.createElement(TextInput, {...props, ref}),
    ),
  };
});

jest.mock('../src/components/QrCode', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    QrCode: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
  };
});

jest.mock('../src/services/jellyfin', () => ({
  connect: jest.fn(async (url: string) => ({
    baseUrl: url,
    id: 'server',
    name: 'Server',
  })),
  discoverServers: jest.fn(async () => []),
  isQuickConnectEnabled: jest.fn(async () => false),
}));

jest.mock('../src/services/network', () => ({
  getLocalSubnetPrefixes: async () => [],
}));

jest.mock('../src/services/telemetry/playbackStats', () => ({
  countUsage: jest.fn(),
  setupFailKind: () => 'unreachable',
}));

const toServerStep = async () => {
  const screen = render(<SetupScreen />);
  await act(async () => {
    fireEvent.press(screen.getByTestId('setup-server-type-jellyfin'));
  });
  return screen;
};

beforeEach(() => {
  mockTunnel.state = 0;
  (connect as jest.Mock).mockClear();
});

it('offers Connect with Tailscale on the server step', async () => {
  const screen = await toServerStep();
  await act(async () => {
    fireEvent.press(screen.getByTestId('setup-tailscale-button'));
  });
  expect(screen.getByTestId('tailscale-qr')).toBeTruthy();
  screen.unmount();
});

it('signs in first when the typed server is on the tailnet, then connects', async () => {
  jest.useFakeTimers();
  try {
    const screen = await toServerStep();
    fireEvent.changeText(
      screen.getByTestId('setup-server-url-input'),
      'http://100.100.1.2:8096',
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('setup-connect-button'));
    });
    expect(connect).not.toHaveBeenCalled();
    expect(screen.getByTestId('tailscale-qr')).toBeTruthy();

    // The viewer approves the TV on their phone.
    mockTunnel.state = 2;
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(connect).toHaveBeenCalledWith('http://100.100.1.2:8096');
    screen.unmount();
  } finally {
    jest.useRealTimers();
  }
});
