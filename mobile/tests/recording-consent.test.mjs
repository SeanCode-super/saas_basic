import test from 'node:test'
import assert from 'node:assert/strict'
import { canCapture, recordingParticipants } from '../src/components/real-estate/recording-consent.ts'

const row = {id: 8, opportunityId: 12, visitAppointmentId: 33, consentConfirmed: true, consentWithdrawn: false, transcriptionStatus: 'AWAITING_AUDIO'}
test('带看录音参与人去重并保留不同称谓', () => {
  assert.deepEqual(recordingParticipants(' 买方，顾问、买方,\n家人 '), ['买方', '顾问', '家人'])
})
test('空称谓、过长称谓和超出服务端人数限制不发起录音', () => {
  for (const raw of [' ,、，', '甲'.repeat(81), Array(81).fill('甲').join(',')]) assert.deepEqual(recordingParticipants(raw), [])
})
test('有效带看只有在授权后且待上传时能用麦克风', () => {
  assert.equal(canCapture(row, 8, 12, 33), true)
})
test('申请麦克风期间撤回授权、切换客户或新录音均停止', () => {
  for (const changes of [{consentWithdrawn: true}, {consentConfirmed: false}, {consentWithdrawn: undefined}, {visitAppointmentId: 2}, {opportunityId: 15}, {id: 9}]) {
    assert.equal(canCapture({...row, ...changes}, 8, 12, 33), false)
  }
})
test('服务端已接收、已完成、失去可见性时不重复采集', () => {
  for (const transcriptionStatus of ['QUEUED', 'CONFIRMED', 'CONSENT_WITHDRAWN', '']) {
    assert.equal(canCapture({...row, transcriptionStatus}, 8, 12, 33), false)
  }
  assert.equal(canCapture(undefined, 8, 12, 33), false)
})
