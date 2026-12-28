import test from 'node:test'
import assert from 'node:assert/strict'
import {
  OFFLINE_LIMIT, draftAck, memberScope, offlineScope, offlineUntil,
  sameDraft, validOfflineTime, verifiedWorkspace
} from '../src/utils/workspace-policy.ts'

const user = { tenantId: '9007199254740993', tenantCode: 'team', userId: '9007199254740997', userPublicId: 'A' }
const current = { ...user, current: true, kind: 'TEAM', workspacePublicId: 'alpha', version: 'v3', role: '团队顾问' }
const home = { operator: false, workspaces: [current] }

test('校验目标身份和授权版本，拒绝多当前空间、相邻大整数、平台混用和过时切换', () => {
  assert.equal(verifiedWorkspace(home, user, current), current)
  for (const input of [
    [{ ...home, workspaces: [] }, user],
    [{ ...home, workspaces: [current, { ...current }] }, user],
    [{ ...home, operator: true }, user],
    [home, { ...user, tenantId: '9007199254740992' }],
    [home, { ...user, tenantCode: 'other' }],
    [home, user, { ...current, version: 'v2' }],
    [home, user, { ...current, workspacePublicId: 'beta' }]
  ]) assert.throws(() => verifiedWorkspace(...input), { code: 'WORKSPACE_VERSION_CHANGED' })
})

test('按服务端授权剩余时间、本机请求发起时间和最长八小时取最早截止点', () => {
  const start = 100_000
  const serverTime = '2026-12-27T01:00:00Z'
  assert.equal(OFFLINE_LIMIT, 8 * 3600_000)
  assert.equal(offlineUntil({ serverTime, offlineUntil: '2026-12-27T01:01:00Z' }, start), start + 60_000)
  assert.equal(offlineUntil({ serverTime, offlineUntil: '2026-12-28T01:00:00Z' }, start), start + OFFLINE_LIMIT)
  assert.ok(Number.isNaN(offlineUntil({ serverTime }, start)))
  assert.ok(Number.isNaN(offlineUntil({ serverTime, offlineUntil: 'invalid' }, start)))
})

test('到期、回拨时间、缺少上次校验时间、授权时限过长均拒绝离线读取', () => {
  assert.equal(validOfflineTime(100, 200, 150, 199), true)
  for (const sample of [[100, 200, 150, 200], [100, 200, 150, 149], [100, 200, 99, 160],
    [100, 200, NaN, 140], [100, OFFLINE_LIMIT + 101, 101, 101]]) {
    assert.equal(validOfflineTime(...sample), false)
  }
})

test('环境、空间、成员、授权版本和当前岗位均参与离线分区', () => {
  function key(env = 'local', w = current, u = user, role = '1') {
    return offlineScope(memberScope(env, w, u), w, role)
  }
  assert.equal(new Set([
    key(), key('other'), key('local', { ...current, workspacePublicId: 'beta' }),
    key('local', current, { ...user, userId: '9007199254740996' }),
    key('local', current, { ...user, userPublicId: 'B' }),
    key('local', { ...current, version: 'v4' }),
    key('local', { ...current, role: '团队负责人' }), key('local', current, user, '2')
  ]).size, 8)
})

test('同一次录入重试复用草稿，目标、版本、业务或内容变化均另存', () => {
  const draft = { draftType: 'FOLLOW_UP', targetId: '9007199254740997', clientVersion: 7, localPayloadJson: '{"result":"a"}' }
  assert.ok(sameDraft(draft, { ...draft, draftKey: 'id' }))
  for (const patch of [{ draftType: 'VISIT_FEEDBACK' }, { targetId: '9007199254740996' }, { clientVersion: 8 }, { localPayloadJson: '{}' }]) {
    assert.equal(sameDraft(draft, { ...draft, ...patch }), false)
  }
})

test('只接受服务端明确确认已入库或冲突已保留的回执', () => {
  for (const resolutionStatus of ['SYNCED', 'CONFLICT_PENDING', 'RESOLVED_LOCAL', 'DISCARDED_SERVER_KEPT']) {
    assert.equal(draftAck({ resolutionStatus }), true)
  }
  for (const value of [null, {}, { resolutionStatus: 'UNKNOWN' }, { success: true }]) assert.equal(draftAck(value), false)
})
