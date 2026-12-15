// Ratcliff fork: alarm tools for Skylight Buddy devices.
//
// Upstream's docs/MOBILE_API_FINDINGS.md lists device alarms as "still gated"
// because the API answers `422 "Device must be a buddy device"` on a frame
// that is not a Buddy. This household has two Buddies, so the alarm routes
// work here. The paths come from joshuaswarren/pyskylight (MIT), which calls:
//
//   GET    /frames/{f}/devices/{d}/alarms
//   POST   /frames/{f}/devices/{d}/alarms          (flat body)
//   PATCH  /frames/{f}/devices/{d}/alarms/{a}      (flat body)
//   DELETE /frames/{f}/devices/{d}/alarms/{a}
//
// The alarm body is whatever the Skylight app's alarm form sends, and no one
// has published its field names. So create and update take the fields as a
// free-form object: read an alarm set in the app with skylight_list_alarms
// first and reuse its field names. Narrow this to typed fields once the shape
// is confirmed live.
//
// Fork-only file: no upstream file is edited (see FORK.md).
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import { apiPath, flattenJsonApi, frameScoped, idParam, textContent, type GetClient, type JsonApiDoc } from './tools/_shared.js';
import { CHANGE, LOOKUP } from './tools/hints.js';

type Id = string | number;
type Fields = Record<string, unknown>;

const deviceIdParam = idParam.describe('Buddy device id (from skylight_list_devices, role "buddy").');
const alarmIdParam = idParam.describe('Alarm id (from skylight_list_alarms).');
const fieldsParam = z
  .record(z.string(), z.unknown())
  .describe(
    'Alarm fields, sent as the request body. Field names are not documented: call skylight_list_alarms on an alarm set in the Skylight app and reuse its field names.',
  );

const alarmsPath = (f: string, d: Id) => apiPath`/frames/${f}/devices/${d}/alarms`;
const alarmPath = (f: string, d: Id, a: Id) => apiPath`/frames/${f}/devices/${d}/alarms/${a}`;

export function registerAlarmTools(server: McpServer, getClient: GetClient) {
  server.registerTool(
    'skylight_list_alarms',
    {
      description: 'List the alarms on a Skylight Buddy device. Only Buddy devices have alarms; other devices return a 422.',
      inputSchema: z.object({ deviceId: deviceIdParam, frameId: z.string().optional() }),
      annotations: { readOnlyHint: true, openWorldHint: true },
      _meta: LOOKUP,
    },
    frameScoped(getClient, async (c, f, { deviceId }: { deviceId: Id; frameId?: string }) =>
      textContent(flattenJsonApi(await c.request<JsonApiDoc>('GET', alarmsPath(f, deviceId))))),
  );

  server.registerTool(
    'skylight_create_alarm',
    {
      description: 'Create an alarm on a Skylight Buddy device. Read an existing alarm with skylight_list_alarms first to learn the field names.',
      inputSchema: z.object({ deviceId: deviceIdParam, fields: fieldsParam, frameId: z.string().optional() }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      _meta: CHANGE,
    },
    frameScoped(getClient, async (c, f, { deviceId, fields }: { deviceId: Id; fields: Fields; frameId?: string }) =>
      textContent(flattenJsonApi(await c.request<JsonApiDoc>('POST', alarmsPath(f, deviceId), { body: fields })))),
  );

  server.registerTool(
    'skylight_update_alarm',
    {
      description: 'Change an alarm on a Skylight Buddy device. Send only the fields to change.',
      inputSchema: z.object({ deviceId: deviceIdParam, alarmId: alarmIdParam, fields: fieldsParam, frameId: z.string().optional() }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      _meta: CHANGE,
    },
    frameScoped(getClient, async (c, f, { deviceId, alarmId, fields }: { deviceId: Id; alarmId: Id; fields: Fields; frameId?: string }) =>
      textContent(flattenJsonApi(await c.request<JsonApiDoc>('PATCH', alarmPath(f, deviceId, alarmId), { body: fields })))),
  );

  // Ungated by the repo's confirm rule: it removes exactly the one alarm named.
  server.registerTool(
    'skylight_delete_alarm',
    {
      description: 'Delete one alarm from a Skylight Buddy device.',
      inputSchema: z.object({ deviceId: deviceIdParam, alarmId: alarmIdParam, frameId: z.string().optional() }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
      _meta: CHANGE,
    },
    frameScoped(getClient, async (c, f, { deviceId, alarmId }: { deviceId: Id; alarmId: Id; frameId?: string }) => {
      await c.request('DELETE', alarmPath(f, deviceId, alarmId));
      return textContent({ deleted: String(alarmId) });
    }),
  );
}
