import { create } from '@bufbuild/protobuf'
import { Config, ModuleConfig } from '@meshtastic/protobufs'
import { utf8Length } from '../bytes'
import { MeshtasticError } from './client'
import type { AdminInit } from './codec'

export interface RadioSections {
  device?: Config.Config_DeviceConfig
  power?: Config.Config_PowerConfig
  network?: Config.Config_NetworkConfig
  bluetooth?: Config.Config_BluetoothConfig
  telemetry?: ModuleConfig.ModuleConfig_TelemetryConfig
}

export type SettingChange =
  | { kind: 'device'; role: number }
  | { kind: 'power'; saving: boolean }
  | { kind: 'network'; enabled: boolean; ssid: string; password: string }
  | { kind: 'bluetooth'; pin: string }
  | {
      kind: 'telemetry'
      enabled: boolean
      seconds: number
      environment: boolean
      environmentSeconds: number
    }

export function settingsView(s: RadioSections) {
  return {
    role: s.device?.role,
    saving: s.power?.isPowerSaving,
    wifi: s.network && { enabled: s.network.wifiEnabled, ssid: s.network.wifiSsid },
    pinMode: s.bluetooth?.mode,
    telemetry: s.telemetry && {
      enabled: s.telemetry.deviceTelemetryEnabled,
      seconds: s.telemetry.deviceUpdateInterval,
      environment: s.telemetry.environmentMeasurementEnabled,
      environmentSeconds: s.telemetry.environmentUpdateInterval,
    },
  }
}

export function checkSetting(ok: boolean): void {
  if (!ok) throw new MeshtasticError('rejected', 'invalid_setting')
}

export function changeSection(
  s: RadioSections,
  change: SettingChange
): { message: AdminInit; patch: RadioSections } {
  if (!s[change.kind]) throw new MeshtasticError('rejected', 'no_config')
  switch (change.kind) {
    case 'device': {
      checkSetting(Number.isInteger(change.role) && !!Config.Config_DeviceConfig_Role[change.role])
      const device = create(Config.Config_DeviceConfigSchema, { ...s.device!, role: change.role })
      return {
        patch: { device },
        message: {
          payloadVariant: {
            case: 'setConfig',
            value: { payloadVariant: { case: 'device', value: device } },
          },
        },
      }
    }
    case 'power': {
      const power = create(Config.Config_PowerConfigSchema, {
        ...s.power!,
        isPowerSaving: change.saving,
      })
      return {
        patch: { power },
        message: {
          payloadVariant: {
            case: 'setConfig',
            value: { payloadVariant: { case: 'power', value: power } },
          },
        },
      }
    }
    case 'bluetooth': {
      checkSetting(/^[1-9]\d{5}$/.test(change.pin))
      const bluetooth = create(Config.Config_BluetoothConfigSchema, {
        ...s.bluetooth!,
        mode: Config.Config_BluetoothConfig_PairingMode.FIXED_PIN,
        fixedPin: Number(change.pin),
      })
      return {
        patch: { bluetooth: { ...bluetooth, fixedPin: 0 } },
        message: {
          payloadVariant: {
            case: 'setConfig',
            value: { payloadVariant: { case: 'bluetooth', value: bluetooth } },
          },
        },
      }
    }
    case 'network': {
      if (change.enabled) {
        checkSetting(
          !!change.ssid.trim() && utf8Length(change.ssid) <= 32 && !change.ssid.includes('\0')
        )
        checkSetting(
          utf8Length(change.password) >= 8 &&
            utf8Length(change.password) <= 63 &&
            !change.password.includes('\0')
        )
      }
      // A device may return a masked PSK. Never write it back. Disabling forgets the credentials.
      const network = create(Config.Config_NetworkConfigSchema, {
        ...s.network!,
        wifiEnabled: change.enabled,
        wifiSsid: change.enabled ? change.ssid : '',
        wifiPsk: change.enabled ? change.password : '',
      })
      return {
        patch: { network: { ...network, wifiPsk: '' } },
        message: {
          payloadVariant: {
            case: 'setConfig',
            value: { payloadVariant: { case: 'network', value: network } },
          },
        },
      }
    }
    case 'telemetry': {
      for (const n of [change.seconds, change.environmentSeconds])
        checkSetting(Number.isInteger(n) && (n === 0 || (n >= 60 && n <= 0xffffffff)))
      const telemetry = create(ModuleConfig.ModuleConfig_TelemetryConfigSchema, {
        ...s.telemetry!,
        deviceTelemetryEnabled: change.enabled,
        deviceUpdateInterval: change.seconds,
        environmentMeasurementEnabled: change.environment,
        environmentUpdateInterval: change.environmentSeconds,
      })
      return {
        patch: { telemetry },
        message: {
          payloadVariant: {
            case: 'setModuleConfig',
            value: { payloadVariant: { case: 'telemetry', value: telemetry } },
          },
        },
      }
    }
  }
}
