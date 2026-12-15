// Ratcliff fork: alarm tools for Buddy devices (src/fork-alarms.ts).
import { describe, expect, it } from 'vitest';
import { registerAlarmTools } from '../src/fork-alarms.js';
import { makeClient } from './tools/_setup.js';

function harness() {
  const tools: Record<string, (args: any) => Promise<any>> = {};
  const configs: Record<string, any> = {};
  const server = {
    registerTool: (name: string, cfg: any, cb: any) => {
      tools[name] = cb;
      configs[name] = cfg;
    },
  } as any;
  const { client, request, resolveFrameId } = makeClient();
  registerAlarmTools(server, async () => client);
  return { tools, configs, request, resolveFrameId };
}

const body = (out: any) => JSON.parse(out.content[0].text);

describe('alarm tools', () => {
  it('registers four tools with read and write annotations', () => {
    const { configs } = harness();
    expect(Object.keys(configs)).toEqual([
      'skylight_list_alarms',
      'skylight_create_alarm',
      'skylight_update_alarm',
      'skylight_delete_alarm',
    ]);
    expect(configs.skylight_list_alarms.annotations.readOnlyHint).toBe(true);
    expect(configs.skylight_create_alarm.annotations.destructiveHint).toBe(false);
    expect(configs.skylight_update_alarm.annotations.destructiveHint).toBe(false);
    expect(configs.skylight_delete_alarm.annotations.destructiveHint).toBe(true);
  });

  it('list_alarms reads the device alarms on the resolved frame', async () => {
    const { tools, request } = harness();
    request.mockResolvedValue({ data: [{ id: 'a1', type: 'alarm', attributes: { time: '06:50' } }] });
    const out = await tools.skylight_list_alarms({ deviceId: '6512285' });
    expect(request).toHaveBeenCalledWith('GET', '/frames/3435252/devices/6512285/alarms');
    expect(body(out)).toEqual([{ id: 'a1', type: 'alarm', time: '06:50' }]);
  });

  it('list_alarms uses an explicit frameId and skips resolveFrameId', async () => {
    const { tools, request, resolveFrameId } = harness();
    request.mockResolvedValue({ data: [] });
    await tools.skylight_list_alarms({ deviceId: 7, frameId: '99' });
    expect(request).toHaveBeenCalledWith('GET', '/frames/99/devices/7/alarms');
    expect(resolveFrameId).not.toHaveBeenCalled();
  });

  it('create_alarm posts the fields as a flat body', async () => {
    const { tools, request } = harness();
    request.mockResolvedValue({ data: { id: 'a2', type: 'alarm', attributes: { time: '06:50' } } });
    const fields = { time: '06:50', enabled: true };
    const out = await tools.skylight_create_alarm({ deviceId: '6512285', fields });
    expect(request).toHaveBeenCalledWith('POST', '/frames/3435252/devices/6512285/alarms', { body: fields });
    expect(body(out)).toEqual({ id: 'a2', type: 'alarm', time: '06:50' });
  });

  it('update_alarm patches only the fields given', async () => {
    const { tools, request } = harness();
    request.mockResolvedValue({ data: { id: 'a2', type: 'alarm', attributes: { time: '07:00' } } });
    await tools.skylight_update_alarm({ deviceId: '6512285', alarmId: 'a2', fields: { time: '07:00' } });
    expect(request).toHaveBeenCalledWith('PATCH', '/frames/3435252/devices/6512285/alarms/a2', { body: { time: '07:00' } });
  });

  it('delete_alarm deletes one alarm and reports its id', async () => {
    const { tools, request } = harness();
    request.mockResolvedValue(undefined);
    const out = await tools.skylight_delete_alarm({ deviceId: '6512285', alarmId: 42 });
    expect(request).toHaveBeenCalledWith('DELETE', '/frames/3435252/devices/6512285/alarms/42');
    expect(body(out)).toEqual({ deleted: '42' });
  });

  it('encodes ids as single path segments', async () => {
    const { tools } = harness();
    await expect(tools.skylight_delete_alarm({ deviceId: '..', alarmId: 'a1' })).rejects.toThrow();
  });
});
