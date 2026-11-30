<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import { http } from "@/api/http";
import { getReMapConfig, updateReMapConfig } from "@/api/modules/real-estate";
import type { ApiResponse } from "@/types/http";
import { parseSalesCityNames } from "../../../../shared/real-estate/project-directory";

const props=defineProps<{section:string}>();
const busy=ref(false);
const error=ref("");
const loading=ref(true);
const privacy=reactive({daily:50,hourly:20});
const audio=reactive({enabled:false,asrConfigured:false});
const map=reactive({mapProvider:"",mapApiKey:""});
const salesCities = ref<string[]>([]);
const cityText = ref("");
const mapProviders=[["TIANDITU","天地图"],["AMAP","高德"],["BAIDU","百度"],["OSM","OpenStreetMap"]];
const isPrivacy=computed(()=>props.section==="privacy");
async function readSettings() {
  loading.value=true;
  error.value="";
  try {
    if(isPrivacy.value) {
      const {data}=await http.get<ApiResponse<typeof privacy>>("/real-estate/settings/phone-privacy");
      Object.assign(privacy,data.data);
    } else {
      const [recording, config, cities]=await Promise.all([http.get<ApiResponse<typeof audio>>("/real-estate/settings/recording"),getReMapConfig(),
        http.get<ApiResponse<string[]>>("/real-estate/map/sales-cities")]);
      Object.assign(audio,recording.data.data);
      Object.assign(map,config);
      salesCities.value = cities.data.data;
      cityText.value = salesCities.value.join("\n");
    }
  } catch(e:any) {error.value=e?.response?.data?.message || "未能读取租户配置";}
  finally {loading.value=false;}
}
async function save(kind:"privacy"|"audio"|"map"|"cities") {
  if(busy.value) return;
  busy.value=true;
  try {
    if(kind==="privacy") await http.put("/real-estate/settings/phone-privacy",null,{params:privacy});
    if(kind==="audio") await http.put("/real-estate/settings/recording",null,{params:{enabled:audio.enabled}});
    if(kind==="map") await updateReMapConfig({...map});
    if (kind === "cities") {
      const response = await http.put<ApiResponse<string[]>>("/real-estate/map/sales-cities", {
        previous: salesCities.value, cities: parseSalesCityNames(cityText.value)
      });
      salesCities.value = response.data.data;
      cityText.value = salesCities.value.join("\n");
      ElMessage.success("已保存在售城市");
      return;
    }
    ElMessage.success("已保存租户配置");await readSettings();
  } catch(e:any) {ElMessage.error(e?.response?.data?.message || "保存失败，请重试");}
  finally {busy.value=false;}
}
onMounted(readSettings);
</script>
<template>
  <div v-loading="loading" class="re-settings">
    <el-alert v-if="error" :title="error" type="error" :closable="false"><el-button link @click="readSettings">重新读取</el-button></el-alert>
    <template v-else-if="!loading">
      <el-form v-if="isPrivacy" label-position="top">
        <h3>顾问查看完整手机号的次数</h3>
        <el-form-item label="每人每小时上限"><el-input-number v-model="privacy.hourly" :min="1" :max="privacy.daily" :precision="0"/></el-form-item>
        <el-form-item label="每人每日上限"><el-input-number v-model="privacy.daily" :min="privacy.hourly" :precision="0"/></el-form-item>
        <el-button type="primary" :loading="busy" @click="save('privacy')">保存查看限额</el-button>
      </el-form>
      <template v-else>
        <el-form label-position="top">
          <h3>现场录音与转写</h3>
          <el-form-item label="本租户允许登记现场录音"><el-switch v-model="audio.enabled" active-text="开启" inactive-text="关闭"/></el-form-item>
          <p>语音转写服务{{audio.asrConfigured ? '已接入' : '待接入'}}，顾问可在带看记录查看参与人授权。</p>
          <el-button :loading="busy" @click="save('audio')">保存录音设置</el-button>
        </el-form>
        <el-form id="project-map" aria-label="租户地图引擎设置" label-position="top">
          <h3>项目地图</h3>
          <el-form-item label="地图服务商"><el-select v-model="map.mapProvider" style="width:190px"><el-option v-for="provider in mapProviders" :key="provider[0]" :value="provider[0]" :label="provider[1]"/></el-select></el-form-item>
          <el-form-item v-if="map.mapProvider!=='OSM'" label="地图应用密钥"><el-input v-model="map.mapApiKey" show-password autocomplete="off"/></el-form-item>
          <el-button :loading="busy" @click="save('map')">保存地图设置</el-button>
        </el-form>
        <el-form id="sales-cities" aria-label="在售城市设置" label-position="top" @submit.prevent="save('cities')">
          <h3>在售城市</h3>
          <el-form-item label="地图常用城市">
            <el-input v-model="cityText" type="textarea" :rows="4" placeholder="每行一个城市" :disabled="busy"/>
          </el-form-item>
          <p>每行一个城市。已有在售楼盘的城市会自动显示。</p>
          <el-button native-type="submit" :loading="busy">保存在售城市</el-button>
          <el-button link :disabled="busy" @click="readSettings">重新读取</el-button>
        </el-form>
      </template>
    </template>
  </div>
</template>
<style scoped>
.re-settings {
  display: flex;
  flex-wrap: wrap;
  gap: 32px;
  margin-bottom: 28px;
}
</style>
