<script setup lang="ts">
import { ref } from "vue";
import { request } from "../../utils/request";

const props = defineProps<{ invitationId: number }>();
const emit = defineEmits<{ saved: [] }>();
const expanded = ref(false), declined = ref(false), reason = ref("");
const day = ref(""), time = ref(""), busy = ref(false), error = ref("");

async function submit() {
  if (busy.value) return;
  if (declined.value && !reason.value.trim()) { error.value = "请记录婉拒原因，原因未知可写“未说明”"; return; }
  if (declined.value && day.value && !time.value) { error.value = "请选择联系时间"; return; }
  busy.value = true;
  error.value = "";
  const status = declined.value ? "DECLINED" : "ACCEPTED";
  try {
    await request({ url: "/api/real-estate/invitations/" + props.invitationId + "/respond", method: "POST",
      header: { "Idempotency-Key": "invite-" + props.invitationId + "-" + status },
      data: { status, decisionReason: reason.value.trim(), nextContactAt: declined.value && day.value ? day.value + "T" + time.value + ":00" : undefined } });
    expanded.value = false;
    emit("saved");
  } catch (e: any) { error.value = e?.message || "客户回复未保存"; }
  finally { busy.value = false; }
}
</script>
<template>
  <button v-if="!expanded" @click="expanded=true">登记客户回复</button>
  <view v-else class="invite-reply">
    <radio-group @change="declined=$event.detail.value==='DECLINED'">
      <label><radio value="ACCEPTED" :checked="!declined"/>接受邀约</label>
      <label><radio value="DECLINED" :checked="declined"/>婉拒邀约</label>
    </radio-group>
    <text>{{declined?'婉拒原因':'客户怎么说（选填）'}}</text>
    <textarea v-model="reason" :maxlength="450" auto-height />
    <template v-if="declined">
      <picker mode="date" :value="day" @change="day=$event.detail.value"><view>{{day || '下次联系日期（选填）'}}</view></picker>
      <picker v-if="day" mode="time" :value="time" @change="time=$event.detail.value"><view>{{time || '选择联系时间'}}</view></picker>
      <button v-if="day" @click="day='';time=''">暂不约时间</button>
    </template>
    <text v-if="error" role="alert">{{error}}</text>
    <view class="reply-actions"><button :disabled="busy" @click="expanded=false">取消</button><button type="primary" :disabled="busy" @click="submit">保存回复</button></view>
  </view>
</template>
<style scoped>
.invite-reply{padding:12px 0;display:grid;gap:10px}.invite-reply label,.invite-reply picker{padding:10px 4px;display:inline-block}.invite-reply textarea{width:100%;min-height:48px;box-sizing:border-box;padding:9px;border:1px solid #bcc6d0;border-radius:6px}.reply-actions{display:flex;gap:8px}.reply-actions button{margin:0;min-height:44px}
</style>
