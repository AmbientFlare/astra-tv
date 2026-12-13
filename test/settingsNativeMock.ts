/* eslint-env jest */
import {act, type RenderResult} from '@testing-library/react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
type Screen = Pick<RenderResult, 'getByTestId'>;
export const settingsProps = (screen: Screen) =>
  screen.getByTestId('native-host').props;
export type SettingsRecord = string[];
export const settingsRecords = (model: string): SettingsRecord[] =>
  model.split('\n').map((line) => line.split('\t'));
export const settingRows = (model: string) =>
  settingsRecords(model).filter((record) => record[0] === 'row');

export async function dispatchTV(screen: Screen, key: string) {
  settingsProps(screen);
  const callback = (useTVEventHandler as jest.Mock).mock.calls.at(-1)![0];
  await act(async () => {
    callback({eventType: key, eventKeyAction: 0});
  });
}

export async function openSettingsSection(screen: Screen, index: number) {
  if (settingsProps(screen).focusRow >= 0) await dispatchTV(screen, 'left');
  let current = Number(settingsProps(screen).section ?? 0);
  while (current !== index) {
    await dispatchTV(screen, current < index ? 'down' : 'up');
    current += current < index ? 1 : -1;
  }
  await dispatchTV(screen, 'select');
  return settingsProps(screen);
}

export async function focusSetting(screen: Screen, title: string) {
  screen.getByTestId('native-host');
  const rows = settingRows(settingsProps(screen).model ?? '');
  const index = rows.findIndex((record) => record[2] === title);
  if (index < 0) throw new Error(`Settings row not found: ${title}`);
  let current = Number(settingsProps(screen).focusRow ?? -1);
  if (current < 0) {
    await dispatchTV(screen, 'select');
    current = Number(settingsProps(screen).focusRow ?? 0);
  }
  for (
    let attempts = 0;
    current !== index && attempts < rows.length + 2;
    attempts++
  ) {
    await dispatchTV(screen, current < index ? 'down' : 'up');
    current = Number(settingsProps(screen).focusRow);
  }
  if (current !== index)
    throw new Error(`Unable to focus ${title}; focused row is ${current}`);
  return settingsProps(screen);
}

export async function selectSetting(screen: Screen, title: string) {
  await focusSetting(screen, title);
  await dispatchTV(screen, 'select');
}

export async function chooseSettingsValue(
  screen: Screen,
  title: string,
  value: string,
) {
  await focusSetting(screen, title);
  const rows = settingRows(settingsProps(screen).model ?? '');
  const source = rows.find((record) => record[2] === title);
  if (source?.[4] === 'step') {
    for (let i = 0; i < 12; i++) {
      if (
        settingRows(settingsProps(screen).model ?? '').find(
          (record) => record[2] === title,
        )?.[3] === value
      )
        return;
      await dispatchTV(screen, 'right');
    }
    throw new Error(
      `Settings choice not reached: ${value}; current=${
        settingRows(settingsProps(screen).model ?? '').find(
          (record) => record[2] === title,
        )?.[3]
      }, focus=${settingsProps(screen).focusRow}`,
    );
  }
  await dispatchTV(screen, 'select');
  await selectSetting(screen, value);
}
export const chooseVisibleSettingsValue = selectSetting;
