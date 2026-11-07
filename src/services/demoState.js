/**
 * Simulatore locale per la Modalità Demo.
 * Riproduce fedelmente la struttura delle risposte JSON della Local Device API v2
 * di un LaMetric TIME pre-2022 (es. modello LM 37X8, firmware 2.2.2) senza inviare alcun pacchetto sulla rete.
 */

class DemoDeviceState {
  constructor() {
    this.reset();
  }

  reset() {
    this.device = {
      id: 'DEMO-LM37X8-PRE2022',
      name: 'LaMetric TIME (Demo Pre-2022)',
      serial_number: 'LM1609DEMO0001',
      os_version: '2.2.2',
      mode: 'auto',
      model: 'LM 37X8',
      audio: {
        volume: 45,
        volume_range: { min: 0, max: 100 },
        volume_limit: { min: 0, max: 100 }
      },
      bluetooth: {
        available: true,
        name: 'LM0001-Demo',
        active: false,
        discoverable: false,
        pairable: true,
        address: 'AA:BB:CC:11:22:33'
      },
      display: {
        brightness: 65,
        brightness_range: { min: 0, max: 100 },
        brightness_limit: { min: 2, max: 100 },
        brightness_mode: 'auto',
        width: 37,
        height: 8,
        type: 'mixed',
        screensaver: {
          enabled: true,
          widget: '08b8eac21074f8f7e5a29f2255ba8060',
          modes: {
            when_dark: { enabled: true },
            time_based: {
              enabled: false,
              start_time: '23:00:00',
              end_time: '07:00:00'
            }
          }
        }
      },
      wifi: {
        active: true,
        address: 'D4:CA:6E:00:11:22',
        available: true,
        encryption: 'WPA2',
        essid: 'Rete-Casa-WiFi',
        ip: '192.168.1.142',
        mode: 'dhcp',
        netmask: '255.255.255.0',
        strength: 86
      }
    };

    this.activeAppIndex = 0;

    this.apps = {
      'com.lametric.clock': {
        package: 'com.lametric.clock',
        vendor: 'LaMetric',
        version: '2.0.14',
        version_code: '44',
        title: 'Clock',
        widgets: {
          '08b8eac21074f8f7e5a29f2255ba8060': {
            index: 0,
            package: 'com.lametric.clock',
            settings: {
              _title: 'Orologio'
            }
          }
        },
        actions: {
          'clock.alarm': {
            enabled: { data_type: 'bool', name: 'enabled', required: false },
            time: { data_type: 'string', format: '[0-9]{2}:[0-9]{2}(:[0-9]{2})?', name: 'time', required: false },
            wake_with_radio: { data_type: 'bool', name: 'wake_with_radio', required: false }
          },
          'clock.clockface': {
            icon: { data_type: 'string', name: 'icon', required: false },
            type: { data_type: 'enum', enum: ['none', 'weather', 'page_a_day'], name: 'type', required: false }
          }
        },
        state: {
          alarm_enabled: false,
          alarm_time: '07:30:00',
          wake_with_radio: false,
          clockface_type: 'weather'
        }
      },
      'com.lametric.weather': {
        package: 'com.lametric.weather',
        vendor: 'LaMetric',
        version: '1.0.9',
        version_code: '23',
        title: 'Weather',
        widgets: {
          '380375c4b12c16e3adafb48355ba8061': {
            index: 1,
            package: 'com.lametric.weather',
            settings: {
              _title: 'Meteo Milano'
            }
          }
        },
        actions: {
          'weather.forecast': {}
        },
        state: {
          last_action: null
        }
      },
      'com.lametric.radio': {
        package: 'com.lametric.radio',
        vendor: 'LaMetric',
        version: '1.0.12',
        version_code: '31',
        title: 'Radio',
        widgets: {
          '589ed1b3fc2518c0bc42264955ba8063': {
            index: 2,
            package: 'com.lametric.radio',
            settings: {
              _title: 'Radio Internet'
            }
          }
        },
        actions: {
          'radio.play': {},
          'radio.stop': {},
          'radio.next': {},
          'radio.prev': {}
        },
        state: {
          playing: false,
          stationIndex: 1,
          stationName: 'Radio Classica Stream'
        }
      },
      'com.lametric.countdown': {
        package: 'com.lametric.countdown',
        vendor: 'LaMetric',
        version: '1.0.7',
        version_code: '19',
        title: 'Timer',
        widgets: {
          'f03219ab780230f1aae9427055ba8064': {
            index: 3,
            package: 'com.lametric.countdown',
            settings: {
              _title: 'Timer Conto alla Rovescia'
            }
          }
        },
        actions: {
          'countdown.configure': {
            duration: { data_type: 'int', name: 'duration', required: true },
            start_now: { data_type: 'bool', name: 'start_now', required: true }
          },
          'countdown.start': {},
          'countdown.pause': {},
          'countdown.reset': {}
        },
        state: {
          duration: 300,
          running: false
        }
      },
      'com.lametric.stopwatch': {
        package: 'com.lametric.stopwatch',
        vendor: 'LaMetric',
        version: '1.0.5',
        version_code: '14',
        title: 'Stopwatch',
        widgets: {
          'b290a8819e4211f0aa91330155ba8065': {
            index: 4,
            package: 'com.lametric.stopwatch',
            settings: {
              _title: 'Cronometro'
            }
          }
        },
        actions: {
          'stopwatch.start': {},
          'stopwatch.pause': {},
          'stopwatch.reset': {}
        },
        state: {
          running: false
        }
      },
      'com.lametric.diy.devwidget': {
        package: 'com.lametric.diy.devwidget',
        vendor: 'LaMetric',
        version: '1.2.0',
        version_code: '12',
        title: 'My Data DIY',
        widgets: {
          'diy990011223344556677889900aabb': {
            index: 5,
            package: 'com.lametric.diy.devwidget',
            settings: {
              _title: 'My Data DIY (HTTP Poll)'
            }
          }
        },
        actions: {},
        state: {}
      }
    };

    this.notifications = [];
    this.nextNotificationId = 101;
  }

  getApiRoot() {
    return {
      api_version: '2.2.0',
      endpoints: {
        device_url: '/api/v2/device',
        notifications_url: '/api/v2/device/notifications',
        current_notification_url: '/api/v2/device/notifications/current',
        concrete_notification_url: '/api/v2/device/notifications/{id}',
        display_url: '/api/v2/device/display',
        audio_url: '/api/v2/device/audio',
        bluetooth_url: '/api/v2/device/bluetooth',
        wifi_url: '/api/v2/device/wifi',
        apps_list_url: '/api/v2/device/apps',
        concrete_app_url: '/api/v2/device/apps/{package}',
        switch_next_app_url: '/api/v2/device/apps/next',
        switch_prev_app_url: '/api/v2/device/apps/prev',
        activate_widget_url: '/api/v2/device/apps/{package}/widgets/{id}/activate',
        app_action_url: '/api/v2/device/apps/{package}/widgets/{id}/actions'
      }
    };
  }

  getDevice() {
    const appPackages = Object.keys(this.apps);
    const activePackage = appPackages[this.activeAppIndex] || 'com.lametric.clock';
    return {
      ...this.device,
      _demo_meta: {
        isDemo: true,
        activePackage,
        activeTitle: this.apps[activePackage]?.title || 'Clock'
      }
    };
  }

  getDisplay() {
    return { ...this.device.display };
  }

  updateDisplay(payload = {}) {
    if (payload.brightness !== undefined) {
      const b = Math.max(0, Math.min(100, Number(payload.brightness)));
      if (!Number.isNaN(b)) this.device.display.brightness = b;
    }
    if (payload.brightness_mode === 'auto' || payload.brightness_mode === 'manual') {
      this.device.display.brightness_mode = payload.brightness_mode;
    }
    return {
      success: {
        data: { ...this.device.display },
        path: '/api/v2/device/display'
      }
    };
  }

  getAudio() {
    return { ...this.device.audio };
  }

  updateAudio(payload = {}) {
    if (payload.volume !== undefined) {
      const v = Math.max(0, Math.min(100, Number(payload.volume)));
      if (!Number.isNaN(v)) this.device.audio.volume = v;
    }
    return {
      success: {
        data: { ...this.device.audio },
        path: '/api/v2/device/audio'
      }
    };
  }

  getBluetooth() {
    return { ...this.device.bluetooth };
  }

  updateBluetooth(payload = {}) {
    if (typeof payload.active === 'boolean') {
      this.device.bluetooth.active = payload.active;
    }
    if (typeof payload.name === 'string' && payload.name.trim()) {
      this.device.bluetooth.name = payload.name.trim().slice(0, 32);
    }
    return {
      success: {
        data: { ...this.device.bluetooth },
        path: '/api/v2/device/bluetooth'
      }
    };
  }

  getWifi() {
    return { ...this.device.wifi };
  }

  getNotifications() {
    return [...this.notifications];
  }

  getCurrentNotification() {
    return this.notifications[0] || {};
  }

  createNotification(payload) {
    const id = String(this.nextNotificationId++);
    const created = {
      id,
      type: 'user',
      created: new Date().toISOString(),
      expiration_date: new Date(Date.now() + (Number(payload.lifeTime) || 120000)).toISOString(),
      priority: payload.priority || 'info',
      icon_type: payload.icon_type || 'none',
      lifeTime: Number(payload.lifeTime) || 120000,
      model: payload.model
    };
    this.notifications.unshift(created);
    if (this.notifications.length > 20) {
      this.notifications.length = 20;
    }
    return {
      success: {
        id,
        path: `/api/v2/device/notifications/${id}`
      }
    };
  }

  deleteNotification(id) {
    const idx = this.notifications.findIndex((n) => String(n.id) === String(id));
    if (idx === -1) {
      return { found: false };
    }
    this.notifications.splice(idx, 1);
    return { found: true, success: {} };
  }

  getApps() {
    return JSON.parse(JSON.stringify(this.apps));
  }

  getApp(packageName) {
    return this.apps[packageName] ? JSON.parse(JSON.stringify(this.apps[packageName])) : null;
  }

  switchNextApp() {
    const keys = Object.keys(this.apps);
    this.activeAppIndex = (this.activeAppIndex + 1) % keys.length;
    return {
      success: {
        activePackage: keys[this.activeAppIndex]
      }
    };
  }

  switchPrevApp() {
    const keys = Object.keys(this.apps);
    this.activeAppIndex = (this.activeAppIndex - 1 + keys.length) % keys.length;
    return {
      success: {
        activePackage: keys[this.activeAppIndex]
      }
    };
  }

  activateWidget(packageName, widgetId) {
    const keys = Object.keys(this.apps);
    const idx = keys.indexOf(packageName);
    if (idx === -1 || !this.apps[packageName].widgets[widgetId]) {
      return null;
    }
    this.activeAppIndex = idx;
    return {
      success: {
        package: packageName,
        widgetId
      }
    };
  }

  executeAppAction(packageName, widgetId, actionPayload) {
    const app = this.apps[packageName];
    if (!app || !app.widgets[widgetId]) {
      return null;
    }
    const actionId = actionPayload?.id;
    const params = actionPayload?.params || {};

    if (actionPayload?.activate) {
      const keys = Object.keys(this.apps);
      this.activeAppIndex = keys.indexOf(packageName);
    }

    if (packageName === 'com.lametric.radio') {
      if (actionId === 'radio.play') app.state.playing = true;
      if (actionId === 'radio.stop') app.state.playing = false;
      if (actionId === 'radio.next') app.state.stationIndex += 1;
      if (actionId === 'radio.prev') app.state.stationIndex = Math.max(1, app.state.stationIndex - 1);
    } else if (packageName === 'com.lametric.countdown') {
      if (actionId === 'countdown.configure') {
        app.state.duration = Number(params.duration) || 300;
        app.state.running = Boolean(params.start_now);
      } else if (actionId === 'countdown.start') {
        app.state.running = true;
      } else if (actionId === 'countdown.pause') {
        app.state.running = false;
      } else if (actionId === 'countdown.reset') {
        app.state.running = false;
      }
    } else if (packageName === 'com.lametric.stopwatch') {
      if (actionId === 'stopwatch.start') app.state.running = true;
      if (actionId === 'stopwatch.pause') app.state.running = false;
      if (actionId === 'stopwatch.reset') app.state.running = false;
    } else if (packageName === 'com.lametric.clock') {
      if (actionId === 'clock.alarm') {
        if (typeof params.enabled === 'boolean') app.state.alarm_enabled = params.enabled;
        if (params.time) app.state.alarm_time = params.time;
        if (typeof params.wake_with_radio === 'boolean') app.state.wake_with_radio = params.wake_with_radio;
      } else if (actionId === 'clock.clockface') {
        if (params.type) app.state.clockface_type = params.type;
      }
    } else if (packageName === 'com.lametric.weather') {
      app.state.last_action = 'weather.forecast';
    }

    return {
      success: {
        action: actionId,
        package: packageName,
        widget: widgetId,
        state: app.state
      }
    };
  }
}

module.exports = new DemoDeviceState();
